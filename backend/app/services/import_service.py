# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

import json
import io
import re
import pandas as pd
from typing import Dict, List, Tuple
from sqlalchemy.orm import Session
from app.schemas.question import QuestionCreate, QuestionOptionCreate
from app.services.question_markdown import parse_questions_from_markdown
from app.services.question_service import QuestionService
from app.repositories.question_repository import QuestionRepository
from app.services.question_validator import DEFAULT_ACTIONS, QuestionValidator
from app.schemas.question_validation import (
    QuestionValidationReport, ValidatedQuestionItem, ValidationErrorItem,
)
from app.schemas.import_export import ImportResult
from app.models.question import QuestionType, QuestionDifficulty
from app.core.logging_config import logger
from sqlalchemy import insert
from datetime import datetime, UTC
from app.models.question import Question as QuestionModel
from app.models.option import QuestionOption

# Diagnostic toggle for the post-write option-count verification in
# import_validated_batch: False = log a warning only; True = treat a mismatch as
# a hard failure for that question / a loud exception for the aggregate check.
# Verified against both a deliberately-induced fault (correctly detected and
# logged in soft mode) and multiple clean real-server import runs (zero false
# positives) before flipping to hard-fail.
VERIFY_OPTION_COUNTS_HARD_FAIL = True

# Written and committed N questions at a time instead of holding the entire batch
# as one long transaction. Shrinks the blast radius of any single failure and
# narrows the diagnostic window (the per-chunk aggregate check below reports which
# ~N-sized window an issue occurred in, not just "somewhere in 500 questions").
#
# A chunk is written in two statements -- the questions, then their options -- and
# only if that fails is the chunk redone one question at a time, so a bad row is
# still reported as itself. Row by row, a 2,000-question import took 45 seconds on
# this machine: six statements and a savepoint each.
IMPORT_CHUNK_SIZE = 200

class ImportService:
    def __init__(self, db: Session):
        self.db = db
        self.question_service = QuestionService(db)
        self.question_repo = QuestionRepository(db)
        self.validator = QuestionValidator(db)

    def validate_file(self, filename: str, content_bytes: bytes, validate_content: bool = False) -> QuestionValidationReport:
        fname = filename.lower()
        questions: List[QuestionCreate] = []

        if fname.endswith(".json"):
            json_str = content_bytes.decode("utf-8")
            data = json.loads(json_str)
            if isinstance(data, dict) and "questions" in data:
                data = data["questions"]
            questions = self._normalize_json_items(data)

        elif fname.endswith(".md") or fname.endswith(".markdown"):
            md_str = content_bytes.decode("utf-8")
            questions = parse_questions_from_markdown(md_str)

        elif fname.endswith(".csv"):
            df = pd.read_csv(io.BytesIO(content_bytes))
            questions = self.parse_questions_from_dataframe(df)

        elif fname.endswith(".xlsx") or fname.endswith(".xls"):
            df = pd.read_excel(io.BytesIO(content_bytes))
            questions = self.parse_questions_from_dataframe(df)

        else:
            from fastapi import HTTPException, status
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file format '{filename}'. Supported formats: .json, .md, .markdown, .csv, .xlsx, .xls"
            )

        report = self.validator.validate_batch(questions, validate_content=validate_content)
        return self._with_row_outcomes(report)

    def _with_row_outcomes(self, report: QuestionValidationReport) -> QuestionValidationReport:
        """Fold what the row parser recorded into the validation report.

        Every parsed item gets its file row and any replaced-value warnings; every
        row that produced nothing gets an error item of its own, with no question,
        so it is counted and shown instead of vanishing. Formats without rows
        (JSON, Markdown) leave the report as it was.
        """
        source_rows = getattr(self, "_source_rows", None)
        if source_rows is None:
            return report

        for item, source_row in zip(report.items, source_rows):
            item.source_row = source_row
            extra = self._row_notes.get(source_row, [])
            if extra:
                item.issues.extend(extra)
                if item.status == "valid":
                    item.status = "warning"

        next_index = len(report.items) + 1
        for issue, source_row in zip(self._skipped_rows, self._skipped_row_numbers):
            report.items.append(ValidatedQuestionItem(
                index=next_index, source_row=source_row, question=None,
                status="error", issues=[issue],
            ))
            next_index += 1

        report.items.sort(key=lambda i: (i.source_row or 0, i.index))
        report.total_processed = len(report.items)
        report.valid_count = sum(1 for i in report.items if i.status == "valid")
        report.warning_count = sum(1 for i in report.items if i.status == "warning")
        report.error_count = sum(1 for i in report.items if i.status == "error")

        # Cleared so a second validate_file on the same service cannot inherit rows.
        self._source_rows = None
        return report

    def _check_aggregate_option_counts(self, ids_and_counts: List[Tuple[int, int]], QuestionOption) -> None:
        """Post-commit aggregate check for a just-committed chunk: catches corruption
        introduced during/after the commit itself, which a per-question check inside
        a savepoint can't see. Raising here (hard-fail mode) can't roll back an
        already-committed transaction — it exists to fail loudly, not to undo damage.
        """
        if not ids_and_counts:
            return
        ids = [qid for qid, _ in ids_and_counts]
        expected_total = sum(count for _, count in ids_and_counts)
        actual_total = self.question_repo.count_options_for_questions(ids)
        if actual_total != expected_total:
            msg = (
                f"Aggregate post-commit option count mismatch: expected "
                f"{expected_total} options across {len(ids)} newly-imported "
                f"questions in this chunk, found {actual_total}."
            )
            if VERIFY_OPTION_COUNTS_HARD_FAIL:
                raise RuntimeError(msg)
            logger.warning(msg)

    def import_validated_batch(self, questions: List[QuestionCreate], skip_errors: bool = True) -> ImportResult:
        """Write a validated batch, in chunks, and verify the options that landed.

        The fast path writes a whole chunk with two bulk statements. If anything in
        it fails -- a row the database refuses, an option count that does not match
        -- that chunk is rolled back and redone one question at a time, which is
        where a single bad row gets named and skipped. So the common case costs two
        statements per chunk, and a failure still costs the caller nothing in detail.
        """
        success = 0
        failed = 0
        errors: List[str] = []

        # Resolved once per distinct certification rather than once per row: an
        # import is usually hundreds of questions under one or two certification
        # names, and resolve_subject_id is a query.
        subject_for_certification: dict = {}

        def owner_of(q: QuestionCreate):
            if q.subject_id is not None:
                return q.subject_id
            # Which preparation owns this question. The same rule, and the same
            # function, as QuestionRepository.create -- exact certification match,
            # and nothing when two preparations claim the string. This path built
            # Question rows directly and so skipped that step; before preparations
            # scoped by foreign key it did not matter, because the fuzzy
            # certification match found imported questions anyway. Afterwards every
            # newly imported bank landed unowned and was invisible to its own
            # preparation.
            cert_key = (q.certification or "").strip()
            if cert_key not in subject_for_certification:
                subject_for_certification[cert_key] = self.question_repo.resolve_subject_id(cert_key)
            return subject_for_certification[cert_key]

        for start in range(0, len(questions), IMPORT_CHUNK_SIZE):
            chunk = questions[start:start + IMPORT_CHUNK_SIZE]
            try:
                written = self._write_chunk(chunk, owner_of)
                self.db.commit()
                self._check_aggregate_option_counts(written, QuestionOption)
                success += len(chunk)
            except Exception as chunk_error:
                self.db.rollback()
                logger.warning(
                    "Import chunk of %d starting at question %d failed (%s); "
                    "retrying it one question at a time.", len(chunk), start + 1, chunk_error,
                )
                for offset, q in enumerate(chunk):
                    try:
                        written = self._write_chunk([q], owner_of)
                        self.db.commit()
                        self._check_aggregate_option_counts(written, QuestionOption)
                        success += 1
                    except Exception as row_error:
                        self.db.rollback()
                        if not skip_errors:
                            raise
                        failed += 1
                        errors.append(f"Question {start + offset + 1}: {row_error}")

        return ImportResult(
            success_count=success,
            failed_count=failed,
            total_processed=success + failed,
            errors=errors
        )

    def _write_chunk(self, chunk: List[QuestionCreate], owner_of) -> List[Tuple[int, int]]:
        """Insert these questions and their options, and check the options landed.

        Returns (question id, expected option count) pairs. Nothing is committed
        here; the caller decides. The count is a real COUNT query rather than
        len(question.options), which only reflects SQLAlchemy's identity map --
        options have gone missing on this app twice, and in-memory state said
        they were there.
        """
        rows = [
            {
                "text": q.text,
                "question_type": q.question_type,
                "difficulty": q.difficulty,
                "domain": q.domain,
                "topic": q.topic,
                "subtopic": q.subtopic,
                "certification": q.certification,
                "subject_id": owner_of(q),
                "source": q.source,
                "tags": q.tags,
                "code_snippet": q.code_snippet,
                "case_study_text": q.case_study_text,
                "image_url": q.image_url,
                "explanation": q.explanation,
                "reference_url": q.reference_url,
                "is_reviewed": False,
                "created_at": datetime.now(UTC).replace(tzinfo=None),
                "updated_at": datetime.now(UTC).replace(tzinfo=None),
            }
            for q in chunk
        ]
        inserted = self.db.execute(insert(QuestionModel).returning(QuestionModel.id), rows)
        ids = [row[0] for row in inserted]
        if len(ids) != len(chunk):
            raise RuntimeError(
                f"Inserted {len(ids)} questions from a chunk of {len(chunk)}."
            )

        options = [
            {
                "question_id": question_id,
                "option_text": opt.option_text,
                "is_correct": opt.is_correct,
                "explanation_why_incorrect": opt.explanation_why_incorrect,
                "order_index": opt.order_index if opt.order_index is not None else opt_idx,
                "match_target": opt.match_target,
            }
            for question_id, q in zip(ids, chunk)
            for opt_idx, opt in enumerate(q.options or [])
        ]
        if options:
            self.db.execute(insert(QuestionOption), options)

        expected = [(question_id, len(q.options or [])) for question_id, q in zip(ids, chunk)]
        expected_total = sum(count for _, count in expected)
        if expected_total:
            self.db.flush()
            actual_total = self.question_repo.count_options_for_questions(ids)
            if actual_total != expected_total:
                raise RuntimeError(
                    f"Option count mismatch: expected {expected_total} options across "
                    f"{len(ids)} questions, found {actual_total} after flush."
                )
        return expected

    def parse_questions_from_dataframe(self, df: pd.DataFrame) -> List[QuestionCreate]:
        """Rows to questions, and a record of everything that was not a clean read.

        This used to fail quietly in four ways: a row with no text, a row with no
        options and a row that raised were all skipped with nothing in the report,
        and an unrecognised difficulty or type was replaced with medium or single
        choice without a word. A 100-row file with 20 bad rows reported "80 valid",
        and nobody importing it could tell 20 had vanished.

        Nothing is refused here that was accepted before -- the same questions come
        out. What changes is that validate_file can now say what happened to every
        row, with the row number a spreadsheet shows.

        Row numbers count the header as row 1, so the first data row is row 2.
        """
        questions: List[QuestionCreate] = []
        # Aligned with `questions`: the file row each parsed question came from.
        self._source_rows: List[int] = []
        # Warnings about a row that was still imported (e.g. a replaced value).
        self._row_notes: Dict[int, List[ValidationErrorItem]] = {}
        # Rows that produced no question at all.
        self._skipped_rows: List[ValidationErrorItem] = []
        self._skipped_row_numbers: List[int] = []

        df.columns = [str(c).strip().lower() for c in df.columns]

        def skip(source_row: int, message: str) -> None:
            self._skipped_rows.append(ValidationErrorItem(
                severity="error", field="row", error_category="structural",
                message=message, action=DEFAULT_ACTIONS["row"],
            ))
            self._skipped_row_numbers.append(source_row)

        for position, (idx, row) in enumerate(df.iterrows()):
            source_row = position + 2  # header is row 1
            try:
                text = str(row.get("text", "")).strip()
                if not text or text == "nan":
                    # A fully blank line is not a mistake worth reporting; a row
                    # with other cells filled but no question text is.
                    if any(pd.notna(v) and str(v).strip() for v in row.values):
                        skip(source_row, f"Row {source_row} has no question text, so it was not imported.")
                    continue

                q_type = str(row.get("question_type", "single_choice")).lower()
                difficulty = str(row.get("difficulty", "medium")).lower()
                domain = str(row.get("domain", "General"))
                topic = str(row.get("topic", "General"))
                certification = str(row.get("certification", "General Prep"))
                explanation = str(row.get("explanation", "")) if pd.notna(row.get("explanation")) else None

                options: List[QuestionOptionCreate] = []
                for i in range(1, 10):
                    opt_col = f"option_{i}"
                    if opt_col in row and pd.notna(row[opt_col]):
                        opt_str = str(row[opt_col]).strip()
                        is_corr_col = f"option_{i}_correct"
                        is_corr = False
                        if is_corr_col in row:
                            is_corr = str(row[is_corr_col]).lower() in ["true", "1", "yes"]
                        elif "correct_option" in row:
                            is_corr = (str(row["correct_option"]).strip() == str(i) or str(row["correct_option"]).strip() == opt_str)

                        options.append(QuestionOptionCreate(
                            option_text=opt_str,
                            is_correct=is_corr,
                            order_index=i-1
                        ))

                if not options:
                    skip(source_row, f"Row {source_row} has no answer choices (option_1, option_2, ...), so it was not imported.")
                    continue

                valid_types = {e.value for e in QuestionType}
                valid_diffs = {e.value for e in QuestionDifficulty}
                notes: List[ValidationErrorItem] = []

                # Still replaced, so the import proceeds with a usable value -- but
                # now said, with what was there and what it became.
                if q_type in valid_types:
                    resolved_type = QuestionType(q_type)
                else:
                    resolved_type = QuestionType.SINGLE_CHOICE
                    raw_type = row.get("question_type")
                    notes.append(ValidationErrorItem(
                        severity="warning", field="question_type", error_category="structural",
                        message=f"Question type {raw_type!r} is not recognised, so it will be imported as single choice.",
                        action="Use one of: " + ", ".join(sorted(valid_types)) + ".",
                    ))
                if difficulty in valid_diffs:
                    resolved_difficulty = QuestionDifficulty(difficulty)
                else:
                    resolved_difficulty = QuestionDifficulty.MEDIUM
                    raw_difficulty = row.get("difficulty")
                    notes.append(ValidationErrorItem(
                        severity="warning", field="difficulty", error_category="structural",
                        message=f"Difficulty {raw_difficulty!r} is not recognised, so it will be imported as medium.",
                        action=DEFAULT_ACTIONS["difficulty"],
                    ))

                questions.append(QuestionCreate(
                    text=text,
                    question_type=resolved_type,
                    difficulty=resolved_difficulty,
                    domain=domain,
                    topic=topic,
                    certification=certification,
                    explanation=explanation,
                    options=options
                ))
                self._source_rows.append(source_row)
                if notes:
                    self._row_notes[source_row] = notes
            except Exception as e:
                from app.core.logging_config import logger
                logger.warning(f"Skipping dataframe row {source_row} due to parsing error: {str(e)}")
                skip(source_row, f"Row {source_row} could not be read ({e}), so it was not imported.")
                continue

        return questions

    def _normalize_json_items(self, data: list) -> List[QuestionCreate]:
        question_fields = set(QuestionCreate.model_fields.keys()) if hasattr(QuestionCreate, "model_fields") else set(QuestionCreate.__fields__.keys())
        option_fields = set(QuestionOptionCreate.model_fields.keys()) if hasattr(QuestionOptionCreate, "model_fields") else set(QuestionOptionCreate.__fields__.keys())

        questions: List[QuestionCreate] = []
        for item in data:
            if not isinstance(item, dict):
                continue
            item_copy = {k: v for k, v in item.items() if k in question_fields}

            if isinstance(item.get("options"), list):
                normalized_options = []
                for idx, opt in enumerate(item["options"]):
                    if not isinstance(opt, dict):
                        normalized_options.append(opt)
                        continue
                    opt_copy = {k: v for k, v in opt.items() if k in option_fields}
                    if "is_correct" not in opt_copy and "isCorrect" in opt:
                        opt_copy["is_correct"] = opt["isCorrect"]
                    if "option_text" not in opt_copy:
                        opt_copy["option_text"] = opt.get("text") or opt.get("value") or opt.get("content") or ""
                    opt_copy.setdefault("order_index", idx)
                    normalized_options.append(opt_copy)

                # Ensure TRUE_FALSE questions always have both True and False options
                q_type_val = str(item_copy.get("question_type", "")).lower()
                if ("true_false" in q_type_val or "t/f" in q_type_val) and len(normalized_options) == 1:
                    opt0 = normalized_options[0]
                    # Use startswith rather than exact match so trailing punctuation/
                    # whitespace ("True.", "true ") doesn't silently defeat the fix.
                    text0 = str(opt0.get("option_text", "")).strip().lower()
                    is_corr0 = bool(opt0.get("is_correct", False))
                    if text0.startswith("true"):
                        normalized_options.append({
                            "option_text": "False",
                            "is_correct": not is_corr0,
                        })
                    elif text0.startswith("false"):
                        normalized_options.insert(0, {
                            "option_text": "True",
                            "is_correct": not is_corr0,
                        })
                    # If the single option is neither "true"- nor "false"-worded, we
                    # deliberately leave it as-is: validate_batch will surface a clear
                    # "must have at least 2 answer choices" error on this question rather
                    # than this function guessing at unrecognized wording.

                # Always derive order_index from final list position instead of trusting
                # values set earlier in the loop or hardcoded above — this is what
                # guarantees no two options in the same question ever share an index,
                # regardless of which code path (append/insert/source data) put them there.
                for i, opt in enumerate(normalized_options):
                    opt["order_index"] = i

                item_copy["options"] = normalized_options

            questions.append(QuestionCreate(**item_copy))
        return questions

    def import_from_json(self, json_data: str) -> ImportResult:
        data = json.loads(json_data)
        if isinstance(data, dict) and "questions" in data:
            data = data["questions"]
        questions = self._normalize_json_items(data)
        return self.import_validated_batch(questions)

    def import_from_markdown(self, md_text: str) -> ImportResult:
        questions = parse_questions_from_markdown(md_text)
        return self.import_validated_batch(questions)

    def import_from_csv(self, csv_bytes: bytes) -> ImportResult:
        df = pd.read_csv(io.BytesIO(csv_bytes))
        questions = self.parse_questions_from_dataframe(df)
        return self.import_validated_batch(questions)

    def import_from_excel(self, excel_bytes: bytes) -> ImportResult:
        df = pd.read_excel(io.BytesIO(excel_bytes))
        questions = self.parse_questions_from_dataframe(df)
        return self.import_validated_batch(questions)

    def refine_question_batch(self, questions: List[QuestionCreate]) -> List[QuestionCreate]:
        refined: List[QuestionCreate] = []
        for q in questions:
            cleaned_options = []
            if q.options:
                for opt in q.options:
                    text_clean = re.sub(r'^[A-Ea-e][\)\.]\s*', '', opt.option_text.strip())
                    opt_copy = opt.model_copy()
                    opt_copy.option_text = text_clean
                    cleaned_options.append(opt_copy)

            correct_count = sum(1 for o in cleaned_options if o.is_correct)
            new_type = q.question_type
            if correct_count > 1 and q.question_type == QuestionType.SINGLE_CHOICE:
                new_type = QuestionType.MULTIPLE_CHOICE
            elif correct_count == 1 and q.question_type == QuestionType.MULTIPLE_CHOICE:
                new_type = QuestionType.SINGLE_CHOICE

            q_copy = q.model_copy()
            q_copy.options = cleaned_options
            q_copy.question_type = new_type
            refined.append(q_copy)
        return refined

    def repair_markdown_content(self, md_text: str) -> str:
        """
        Auto-repairs markdown question banks:
        1. Corrects [Type: single_choice] vs [Type: multiple_choice] mismatches based on [x] count.
        2. Strips redundant option letter prefixes (A., B., C., D., E.).
        """
        question_blocks = re.split(r'(?=\n###\s+Question\s+\d+)', md_text)
        fixed_blocks = []

        for block in question_blocks:
            if not block.strip().startswith("### Question"):
                fixed_blocks.append(block)
                continue

            lines = block.splitlines()
            new_lines = []
            option_checked_count = 0
            option_lines_indices = []

            for idx, line in enumerate(lines):
                match = re.match(r'^\s*-\s*\[([ xX])\]\s*(.*)$', line)
                if match:
                    if match.group(1).lower() == 'x':
                        option_checked_count += 1
                    option_lines_indices.append(idx)

            correct_type = "multiple_choice" if option_checked_count > 1 else "single_choice"

            for idx, line in enumerate(lines):
                clean_line = line.strip("[]")
                if clean_line.startswith("Type:") or clean_line.startswith("- Type:"):
                    prefix = "[" if line.strip().startswith("[") else ""
                    suffix = "]" if line.strip().endswith("]") else ""
                    new_lines.append(f"{prefix}Type: {correct_type}{suffix}")
                    continue

                match_opt = re.match(r'^\s*-\s*\[([ xX])\]\s*(?:[A-E][\.\)]\s*)?(.*)$', line)
                if match_opt:
                    mark = match_opt.group(1)
                    text = match_opt.group(2).strip()
                    new_lines.append(f"- [{mark}] {text}")
                    continue

                new_lines.append(line)

            fixed_blocks.append("\n".join(new_lines))

        return "".join(fixed_blocks)
