// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { ExamAnswer, ExamDetail, SaveAnswerRequest } from '../types/exam';
import type { Question } from '../types/question';
import { clearLocalDraft, clearLocalDrafts, readLocalDraft, writeLocalDraft } from './localDrafts';
import { isStructured, storedOrder } from './questionFormats';

/**
 * Answers picked while the server could not take them, kept until it can.
 *
 * One entry per question, because only an answer as it finally stands is worth
 * sending: picking B after A replaces A. Entries stay in the order they were
 * last changed, and the list is copied to this device so a closed tab does not
 * lose them. It is never the record of the paper -- the server is -- so an
 * answer here is "saved on this device", and the runner says exactly that.
 */

const key = (sessionId: number) => `exam:${sessionId}`;

/** Add one question's answer, replacing any earlier one for that question. */
export function withAnswer(kept: SaveAnswerRequest[], answer: SaveAnswerRequest): SaveAnswerRequest[] {
  return [...kept.filter((k) => k.question_id !== answer.question_id), answer];
}

/** Copy the list to this device. False when the browser refuses storage. */
export function storeKeptAnswers(sessionId: number, kept: SaveAnswerRequest[]): boolean {
  if (kept.length === 0) {
    clearLocalDraft(key(sessionId));
    return true;
  }
  return writeLocalDraft(key(sessionId), kept);
}

const readList = (draftKey: string): SaveAnswerRequest[] => {
  const draft = readLocalDraft<SaveAnswerRequest[]>(draftKey);
  if (!Array.isArray(draft?.value)) return [];
  return draft.value.filter((a) => typeof a?.question_id === 'number' && Array.isArray(a.selected_option_ids));
};

export const readKeptAnswers = (sessionId: number): SaveAnswerRequest[] => readList(key(sessionId));

/** The very same save, as it reads after a trip through storage. */
export const isSameSave = (a: SaveAnswerRequest, b: SaveAnswerRequest) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Put one pick on this device, in place of any earlier one for its question: written before it is
 * sent, so a page that goes while the save is on its way loses nothing, and brings back no older
 * pick. Only its own question is touched, because another tab on the same paper may have added
 * others. False when the browser refuses storage.
 */
export const holdAnswer = (sessionId: number, answer: SaveAnswerRequest): boolean =>
  storeKeptAnswers(sessionId, withAnswer(readKeptAnswers(sessionId), answer));

/** The server has this pick (or refused it): take it off the list, unless a newer one has replaced it. */
export function releaseAnswer(sessionId: number, answer: SaveAnswerRequest): void {
  const all = readKeptAnswers(sessionId);
  const left = all.filter((a) => !isSameSave(a, answer));
  if (left.length !== all.length) storeKeptAnswers(sessionId, left);
}

export function clearKeptAnswers(sessionId: number): void {
  clearLocalDraft(key(sessionId));
}

/**
 * Answers the server refused, or was never asked about before the paper was submitted.
 *
 * They are not waiting to be sent, so they are kept apart from the list above, and they are
 * never in the score: the time limit is the server's. But a pick is the learner's work, so it
 * stays on this device, named, until a later answer to its question is on the server or the
 * learner removes it. What is stored is only what was refused; whether the server holds the
 * same answer after all (its reply was lost, or it was a re-save) is read from the paper
 * itself, by `unrecordedIn`.
 */
const unrecordedKey = (sessionId: number) => `exam:${sessionId}:unrecorded`;

export const readUnrecorded = (sessionId: number): SaveAnswerRequest[] => readList(unrecordedKey(sessionId));

/** Keep a refused answer. False when the browser refuses storage. A save with no pick in it holds nothing to keep. */
export function addUnrecorded(sessionId: number, answer: SaveAnswerRequest): boolean {
  if (answer.selected_option_ids.length === 0) return true;
  return writeLocalDraft(unrecordedKey(sessionId), withAnswer(readUnrecorded(sessionId), answer));
}

/** A later answer to this question is on the server, so the refused one no longer matters. */
export function dropUnrecorded(sessionId: number, questionId: number): void {
  const all = readUnrecorded(sessionId);
  const left = all.filter((a) => a.question_id !== questionId);
  if (left.length === all.length) return;
  if (left.length === 0) clearLocalDraft(unrecordedKey(sessionId));
  else writeLocalDraft(unrecordedKey(sessionId), left);
}

export const clearUnrecorded = (sessionId: number): void => clearLocalDraft(unrecordedKey(sessionId));

/** Everything this device holds for a paper: for one the learner discarded, whose id can be used again. */
export function clearDeviceCopies(sessionId: number): void {
  clearKeptAnswers(sessionId);
  clearUnrecorded(sessionId);
}

/** The application was reset: exam ids start again, and an old answer must not join a new paper. */
export const clearAllExamCopies = (): void => clearLocalDrafts('exam:');

/** The refused answers that really are missing from this paper, as the server holds it, in question order. */
export function unrecordedIn(
  refused: SaveAnswerRequest[],
  paper: Pick<ExamDetail, 'question_ids_order' | 'questions'> & { answers: Pick<ExamAnswer, 'question_id' | 'selected_option_ids'>[] },
): SaveAnswerRequest[] {
  const position = new Map(paper.question_ids_order.map((id, i) => [id, i]));
  const questions = new Map(paper.questions.map((q) => [q.id, q]));
  const held = new Map(paper.answers.map((a) => [a.question_id, a.selected_option_ids ?? []]));
  return refused
    .filter((a) => {
      const q = questions.get(a.question_id);
      if (!q || !position.has(a.question_id)) return false;
      // Order is part of an ordering or matching answer, and says nothing in a choice.
      const same = (ids: number[]) => (isStructured(q) ? ids : [...ids].sort((x, y) => x - y)).join();
      return same(a.selected_option_ids) !== same(held.get(a.question_id) ?? []);
    })
    .sort((a, b) => position.get(a.question_id)! - position.get(b.question_id)!);
}

/** An answer in words, as the learner gave it. */
export function answerText(question: Question, ids: number[]): string {
  const options = storedOrder(question);
  const byId = new Map(options.map((o) => [o.id, o]));
  if (question.question_type === 'matching') {
    return options
      .map((o, i) => (ids[i] ? `${o.option_text}: ${byId.get(ids[i])?.match_target ?? ''}` : null))
      .filter(Boolean).join('; ');
  }
  const texts = ids.map((id) => byId.get(id)?.option_text).filter(Boolean);
  return (question.question_type === 'ordering' ? texts.map((t, i) => `${i + 1}. ${t}`) : texts).join('; ');
}

export const answersWord = (n: number) => `${n} ${n === 1 ? 'answer' : 'answers'}`;

/** How many of these carry an answer, rather than only a position or a flag. */
export const countAnswers = (list: SaveAnswerRequest[]) => list.filter((k) => k.selected_option_ids.length > 0).length;

/**
 * What the kept list holds, in the learner's terms. A save goes out on every
 * move between questions, so most entries can carry only a position or a flag;
 * those are sent too, but "3 answers" for one question answered would be false.
 */
export function describeKept(kept: SaveAnswerRequest[]): string {
  const answers = countAnswers(kept);
  return answers > 0 ? answersWord(answers) : 'your latest changes';
}
