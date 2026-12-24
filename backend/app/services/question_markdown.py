# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""The three Markdown layouts a question file can use, read into questions. No database."""

import re
from typing import List

from app.models.question import QuestionDifficulty, QuestionType
from app.schemas.question import QuestionCreate, QuestionOptionCreate


def parse_questions_from_markdown(md_text: str) -> List[QuestionCreate]:
    if re.search(r'(?i)##\s+Answer\s+Key', md_text):
        return _parse_study_guide_markdown_objects(md_text)
    elif re.search(r'-\s+\[[ xX]\]', md_text):
        return _parse_structured_markdown_objects(md_text)
    else:
        return _parse_inline_question_markdown_objects(md_text)


def _parse_inline_question_markdown_objects(md_text: str) -> List[QuestionCreate]:
    questions: List[QuestionCreate] = []

    cert_title = "PSM I - Professional Scrum Master"
    title_match = re.search(r'(?m)^#\s+(.*)', md_text)
    if title_match:
        cert_title = title_match.group(1).strip()
        cert_title = re.sub(r'\s*[\-\u2014]\s*Part.*', '', cert_title).strip()

    blocks = re.split(r'(?m)^(?=##\s+Question\s+\d+)', md_text)

    for block in blocks:
        block = block.strip()
        if not block or not re.match(r'^##\s+Question\s+\d+', block, re.IGNORECASE):
            continue

        # Extract Topic
        topic = "General"
        topic_match = re.search(r'(?i)(?:\*\*Topic:\*\*|Topic:)\s*(.*)', block)
        if topic_match:
            topic = topic_match.group(1).strip()

        # Extract Question Type
        q_type = QuestionType.SINGLE_CHOICE
        type_match = re.search(r'(?i)(?:\*\*Type:\*\*|Type:)\s*(.*)', block)
        if type_match:
            t_raw = type_match.group(1).strip().lower()
            if "true" in t_raw or "false" in t_raw:
                q_type = QuestionType.TRUE_FALSE
            elif ("choose" in t_raw or "multiple" in t_raw or "select" in t_raw) and "single" not in t_raw:
                q_type = QuestionType.MULTIPLE_CHOICE
            else:
                q_type = QuestionType.SINGLE_CHOICE

        # Extract Difficulty
        difficulty = QuestionDifficulty.MEDIUM
        diff_match = re.search(r'(?i)(?:\*\*Difficulty:\*\*|Difficulty:)\s*(.*)', block)
        if diff_match:
            d_raw = diff_match.group(1).strip().lower()
            if "hard" in d_raw: difficulty = QuestionDifficulty.HARD
            elif "expert" in d_raw: difficulty = QuestionDifficulty.HARD
            elif "easy" in d_raw or "moderate" in d_raw: difficulty = QuestionDifficulty.EASY

        # Extract Correct Answer keys
        correct_keys = []
        ans_match = re.search(r'(?i)(?:\*\*Correct Answer:\*\*|###\s*Correct Answer)\s*([A-Za-z0-9,\s]+)', block)
        if ans_match:
            raw_keys = ans_match.group(1).strip()
            correct_keys = [k.strip().upper() for k in raw_keys.split(',')]

        # Extract Explanation
        explanation = ""
        expl_match = re.search(r'(?i)(?:\*\*Explanation:\*\*|###\s*Explanation)\s*(.*?)(?=\*\*Why the others are wrong:\*\*|###\s*Why the|###\s*Common Misconception|\n---\n|$)', block, re.DOTALL)
        if expl_match:
            explanation = expl_match.group(1).strip()

        wrong_match = re.search(r'(?i)(?:\*\*Why the others are wrong:\*\*|###\s*Why the Other Options Are Incorrect)\s*(.*?)(?=\n---\n|###\s*Common Misconception|$)', block, re.DOTALL)
        if wrong_match:
            wrong_text = wrong_match.group(1).strip()
            explanation += f"\n\n**Why the others are wrong:**\n{wrong_text}"

        lines = [l.strip() for l in block.split('\n') if l.strip()]
        stem_lines = []
        options = []
        in_stem = True
        in_options = False

        for line in lines:
            if line.startswith("## Question"):
                continue
            if line.lower().startswith("difficulty:") or line.lower().startswith("learning objective:") or line.lower().startswith("topic:") or line.lower().startswith("bloom level:") or line.lower().startswith("type:") or line.lower().startswith("estimated solve time:"):
                continue
            if line.lower().startswith("**topic:**") or line.lower().startswith("**type:**") or line.lower().startswith("**difficulty:**"):
                continue
            if line.startswith("Question") and len(line) <= 10:
                continue
            if line.startswith("### Options") or line.startswith("Options"):
                in_stem = False
                in_options = True
                continue
            if line.startswith("### Correct Answer") or line.startswith("**Correct Answer:**") or line.startswith("### Explanation") or line.startswith("**Explanation:**") or line.startswith("### Why") or line.startswith("Why the") or line.startswith("### Common") or line.startswith("### Key") or line.startswith("---"):
                in_stem = False
                in_options = False
                continue

            m_opt = re.match(r'^\s*([A-E])[\.\)]\s*(.*)', line)
            if m_opt and (in_options or in_stem):
                in_stem = False
                in_options = True
                opt_key = m_opt.group(1).upper()
                opt_val = m_opt.group(2).strip()
                options.append((opt_key, opt_val))
            elif in_stem and not line.startswith("#") and not line.startswith("-") and not line.startswith("**"):
                stem_lines.append(line)

        q_text = " ".join(stem_lines).strip()

        if q_type == QuestionType.TRUE_FALSE and not options:
            options = [("A", "True"), ("B", "False")]

        if q_text and options:
            parsed_options: List[QuestionOptionCreate] = []
            for idx, (opt_key, opt_val) in enumerate(options):
                is_corr = opt_key in correct_keys or opt_val.upper() in correct_keys
                if q_type == QuestionType.TRUE_FALSE:
                    if "TRUE" in correct_keys and opt_val.lower() == "true": is_corr = True
                    if "FALSE" in correct_keys and opt_val.lower() == "false": is_corr = True
                    if "A" in correct_keys and opt_key == "A": is_corr = True
                    if "B" in correct_keys and opt_key == "B": is_corr = True

                parsed_options.append(QuestionOptionCreate(
                    option_text=opt_val,
                    is_correct=is_corr,
                    order_index=idx
                ))

            questions.append(QuestionCreate(
                text=q_text,
                question_type=q_type,
                difficulty=difficulty,
                domain="Agile & Scrum" if "scrum" in cert_title.lower() or "psm" in cert_title.lower() else "General",
                topic=topic,
                certification=cert_title,
                explanation=explanation.strip() or None,
                options=parsed_options
            ))

    return questions


def _parse_study_guide_markdown_objects(md_text: str) -> List[QuestionCreate]:
    questions: List[QuestionCreate] = []

    parts = re.split(r'(?i)##\s+Answer\s+Key', md_text, maxsplit=1)
    q_part = parts[0]
    ans_part = parts[1] if len(parts) > 1 else ""

    cert_title = "General Prep"
    title_match = re.search(r'(?m)^#\s+(.*)', q_part)
    if title_match:
        cert_title = title_match.group(1).strip()

    answers_map = {}
    if ans_part:
        ans_matches = re.finditer(r'\*\*(\d+)\.\s*([A-Za-z0-9,\s]+)\*\*\s*[\u2014\-:]\s*(.*)', ans_part)
        for m in ans_matches:
            q_num = int(m.group(1))
            ans_str = m.group(2).strip()
            expl = m.group(3).strip()
            ans_keys = [k.strip().upper() for k in ans_str.split(',')]
            answers_map[q_num] = {
                "keys": ans_keys,
                "explanation": expl
            }

    q_blocks = re.split(r'(?=\*\*\d+\.\*\*)', q_part)

    for idx, block in enumerate(q_blocks):
        block = block.strip()
        m_head = re.match(r'\*\*(\d+)\.\*\*\s*(?:\((MC|MA|T/F)\))?\s*(.*)', block, re.DOTALL)
        if not m_head:
            continue

        q_num = int(m_head.group(1))
        q_type_code = m_head.group(2) or "MC"
        content = m_head.group(3).strip()

        lines = [l.strip() for l in content.split('\n') if l.strip()]
        q_text_lines = []
        options = []

        for line in lines:
            m_opt = re.match(r'^\s*([A-E])[\)\.]\s*(.*)', line)
            if m_opt:
                opt_key = m_opt.group(1).upper()
                opt_val = m_opt.group(2).strip()
                options.append((opt_key, opt_val))
            else:
                if not options:
                    q_text_lines.append(line)

        q_text = " ".join(q_text_lines).strip()
        if not q_text:
            continue

        if q_type_code == "T/F" or (not options and ("True" in block or "False" in block)):
            q_type = QuestionType.TRUE_FALSE
            if not options:
                options = [("TRUE", "True"), ("FALSE", "False")]
        elif q_type_code == "MA":
            q_type = QuestionType.MULTIPLE_CHOICE
        else:
            q_type = QuestionType.SINGLE_CHOICE

        ans_info = answers_map.get(q_num, {"keys": [], "explanation": ""})
        correct_keys = ans_info["keys"]

        parsed_options = []
        for o_idx, (opt_key, opt_val) in enumerate(options):
            is_corr = False
            if opt_key in correct_keys or opt_val.upper() in correct_keys:
                is_corr = True
            elif q_type == QuestionType.TRUE_FALSE:
                if "TRUE" in correct_keys and opt_key == "TRUE": is_corr = True
                if "FALSE" in correct_keys and opt_key == "FALSE": is_corr = True

            parsed_options.append(QuestionOptionCreate(
                option_text=opt_val,
                is_correct=is_corr,
                order_index=o_idx
            ))

        questions.append(QuestionCreate(
            text=q_text,
            question_type=q_type,
            difficulty=QuestionDifficulty.HARD if "hard" in cert_title.lower() else QuestionDifficulty.MEDIUM,
            domain="Agile & Scrum" if "scrum" in cert_title.lower() else "General",
            topic="Practice Exam",
            certification=cert_title,
            explanation=ans_info["explanation"] or None,
            options=parsed_options
        ))

    return questions


def _parse_structured_markdown_objects(md_text: str) -> List[QuestionCreate]:
    questions: List[QuestionCreate] = []

    blocks = re.split(r'(?m)^(?=##\s+|\n---+\n)', md_text)

    for idx, block in enumerate(blocks):
        block = block.strip()
        if not block or block.startswith("# ") and "## " not in block:
            continue

        lines = block.split('\n')
        question_text = ""
        q_type = QuestionType.SINGLE_CHOICE
        difficulty = QuestionDifficulty.MEDIUM
        domain = "General"
        topic = "General"
        certification = "General Prep"
        explanation = ""
        options: List[QuestionOptionCreate] = []

        in_explanation = False

        for line in lines:
            line_str = line.strip()
            if not line_str:
                continue

            clean_line = line_str.strip("[]")

            if line_str.startswith("## ") or line_str.startswith("### "):
                continue

            if clean_line.startswith("- Domain:") or clean_line.startswith("Domain:"):
                domain = clean_line.split(":", 1)[1].strip()
            elif clean_line.startswith("- Topic:") or clean_line.startswith("Topic:"):
                topic = clean_line.split(":", 1)[1].strip()
            elif clean_line.startswith("- Certification:") or clean_line.startswith("Certification:"):
                certification = clean_line.split(":", 1)[1].strip()
            elif clean_line.startswith("- Difficulty:") or clean_line.startswith("Difficulty:"):
                diff_val = clean_line.split(":", 1)[1].strip().lower()
                if diff_val in {e.value for e in QuestionDifficulty}:
                    difficulty = QuestionDifficulty(diff_val)
            elif clean_line.startswith("- Type:") or clean_line.startswith("- Question Type:") or clean_line.startswith("Type:"):
                type_val = clean_line.split(":", 1)[1].strip().lower().replace(" ", "_")
                if type_val in {e.value for e in QuestionType}:
                    q_type = QuestionType(type_val)
            elif line_str.startswith("### Explanation") or line_str.startswith("**Explanation:**") or line_str.startswith("Explanation:"):
                in_explanation = True
                if ":" in line_str and not line_str.startswith("###"):
                    explanation += line_str.split(":", 1)[1].strip() + "\n"
            elif in_explanation:
                explanation += line_str + "\n"
            elif line_str.startswith("- [x]") or line_str.startswith("- [X]"):
                opt_text = line_str[5:].strip()
                options.append(QuestionOptionCreate(option_text=opt_text, is_correct=True, order_index=len(options)))
            elif line_str.startswith("- [ ]"):
                opt_text = line_str[5:].strip()
                options.append(QuestionOptionCreate(option_text=opt_text, is_correct=False, order_index=len(options)))
            elif not question_text and not line_str.startswith("###") and not line_str.startswith("-") and not line_str.startswith("["):
                question_text = line_str

        if question_text and options:
            questions.append(QuestionCreate(
                text=question_text,
                question_type=q_type,
                difficulty=difficulty,
                domain=domain,
                topic=topic,
                certification=certification,
                explanation=explanation.strip() or None,
                options=options
            ))

    return questions
