// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { ExamAnswer, ExamDetail, SaveAnswerRequest } from '../types/exam';
import type { Question } from '../types/question';
import { clearLocalDraft, clearLocalDrafts, readLocalDraft, writeLocalDraft } from './localDrafts';
import { isStructured, storedOrder } from './questionFormats';

/**
 * An exam's answers on their way to the server, kept on this device until it has them.
 *
 * One entry per question, because only an answer as it finally stands is worth
 * sending: picking B after A replaces A. An entry is written the moment its option is
 * picked, before anything is sent, and leaves only when the server has given its verdict.
 *
 * So the entry here is always the newest pick, and that is the one rule every sender keeps:
 * what goes out is the question's entry as it stands when its turn comes (`inTurn`), never a
 * copy taken earlier. A pick whose entry has gone was sent, or replaced, by another send or
 * another tab, and must not come back.
 *
 * Entries stay in the order they were last changed. This is never the record of the paper --
 * the server is -- so an answer here is "saved on this device", and the runner says exactly that.
 */

const key = (sessionId: number) => `exam:${sessionId}`;

/** Add one question's answer, replacing any earlier one for that question. */
export function withAnswer(kept: SaveAnswerRequest[], answer: SaveAnswerRequest): SaveAnswerRequest[] {
  return [...kept.filter((k) => k.question_id !== answer.question_id), answer];
}

/** Entries this browser refused to store, by list and question: this tab has their only copy. */
const inThisTab = new Map<string, Map<number, SaveAnswerRequest>>();

const readStored = (draftKey: string): SaveAnswerRequest[] => {
  const draft = readLocalDraft<SaveAnswerRequest[]>(draftKey);
  if (!Array.isArray(draft?.value)) return [];
  return draft.value.filter((a) => typeof a?.question_id === 'number' && Array.isArray(a.selected_option_ids));
};

const readList = (draftKey: string): SaveAnswerRequest[] => {
  const here = inThisTab.get(draftKey);
  const stored = readStored(draftKey);
  return here ? [...stored.filter((a) => !here.has(a.question_id)), ...here.values()] : stored;
};

/** Replace what is stored. When the browser refuses, this tab holds the list instead, and nothing stale stays stored. */
function store(draftKey: string, list: SaveAnswerRequest[]): boolean {
  if (list.length > 0 && writeLocalDraft(draftKey, list)) return true;
  clearLocalDraft(draftKey);
  if (list.length === 0) return true;
  const here = inThisTab.get(draftKey) ?? new Map<number, SaveAnswerRequest>();
  list.forEach((a) => here.set(a.question_id, a));
  inThisTab.set(draftKey, here);
  return false;
}

/** Take entries off a list, wherever it holds them. */
function drop(draftKey: string, goes: (a: SaveAnswerRequest) => boolean): void {
  const here = inThisTab.get(draftKey);
  here?.forEach((a, id) => { if (goes(a)) here.delete(id); });
  if (here?.size === 0) inThisTab.delete(draftKey);
  const stored = readStored(draftKey);
  const left = stored.filter((a) => !goes(a));
  if (left.length !== stored.length) store(draftKey, left);
}

/** Put one question's answer on a list, in place of its earlier one. False when the browser refuses to store it. */
function put(draftKey: string, answer: SaveAnswerRequest): boolean {
  if (writeLocalDraft(draftKey, withAnswer(readStored(draftKey), answer))) {
    const here = inThisTab.get(draftKey);
    here?.delete(answer.question_id);
    if (here?.size === 0) inThisTab.delete(draftKey);
    return true;
  }
  // The older one must not be what a reload finds.
  drop(draftKey, (a) => a.question_id === answer.question_id);
  inThisTab.set(draftKey, new Map(inThisTab.get(draftKey)).set(answer.question_id, answer));
  return false;
}

export const storeKeptAnswers = (sessionId: number, kept: SaveAnswerRequest[]): boolean => store(key(sessionId), kept);

export const readKeptAnswers = (sessionId: number): SaveAnswerRequest[] => readList(key(sessionId));

/** The newest pick for one question that the server has given no verdict on. */
export const heldAnswer = (sessionId: number, questionId: number): SaveAnswerRequest | undefined =>
  readKeptAnswers(sessionId).find((a) => a.question_id === questionId);

/** Some of the answers waiting are in this tab only: the browser would not store them. */
export const keptInTabOnly = (sessionId: number): boolean => inThisTab.has(key(sessionId));

/** The very same save, as it reads after a trip through storage. */
export const isSameSave = (a: SaveAnswerRequest, b: SaveAnswerRequest) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Put one pick on this device, in place of any earlier one for its question. Only its own question
 * is touched, because another tab on the same paper may have added others. False when the browser
 * refuses storage: then this tab holds it, and every read here still finds it.
 */
export const holdAnswer = (sessionId: number, answer: SaveAnswerRequest): boolean => put(key(sessionId), answer);

/** The server has given its verdict on this pick: take it off the list, unless a newer one has replaced it. */
export const releaseAnswer = (sessionId: number, answer: SaveAnswerRequest): void =>
  drop(key(sessionId), (a) => isSameSave(a, answer));

const turns = new Map<number, Promise<unknown>>();

/**
 * Saves of one paper go out one after another, whichever visit to it asked: a page that was left with
 * a slow save on its way shares the queue with the page opened after it, so neither can overtake the other.
 */
export function inTurn<T>(sessionId: number, send: () => Promise<T>): Promise<T> {
  const run = (turns.get(sessionId) ?? Promise.resolve()).then(send);
  turns.set(sessionId, run.catch(() => undefined));
  return run;
}

export function clearKeptAnswers(sessionId: number): void {
  drop(key(sessionId), () => true);
}

/**
 * Answers the server refused, or was never asked about before the paper was submitted.
 *
 * They are not waiting to be sent, so they are kept apart from the list above, and they are
 * never in the score: the time limit is the server's. But a pick is the learner's work, so it
 * stays on this device, named, until the learner picks another answer to its question or
 * removes it. What is stored is only what was refused; whether the server holds the
 * same answer after all (its reply was lost, or it was a re-save) is read from the paper
 * itself, by `unrecordedIn`.
 */
const unrecordedKey = (sessionId: number) => `exam:${sessionId}:unrecorded`;

export const readUnrecorded = (sessionId: number): SaveAnswerRequest[] => readList(unrecordedKey(sessionId));

/**
 * Keep a refused answer. False when the browser refuses storage. A save with no pick in it holds nothing to
 * keep. One already listed for the question is the newer pick, because making a pick takes the listed one off
 * (`dropUnrecorded`): what is refused after it is an older answer put back, or the question saved again.
 */
export function addUnrecorded(sessionId: number, answer: SaveAnswerRequest): boolean {
  if (answer.selected_option_ids.length === 0) return true;
  if (readUnrecorded(sessionId).some((a) => a.question_id === answer.question_id)) return true;
  return put(unrecordedKey(sessionId), answer);
}

/** The learner has picked another answer to this question, which the refused one gives way to. */
export const dropUnrecorded = (sessionId: number, questionId: number): void =>
  drop(unrecordedKey(sessionId), (a) => a.question_id === questionId);

export const clearUnrecorded = (sessionId: number): void => drop(unrecordedKey(sessionId), () => true);

/** Some of them are in this tab only: the browser would not store them. */
export const unrecordedInTabOnly = (sessionId: number): boolean => inThisTab.has(unrecordedKey(sessionId));

/** Everything this device holds for a paper: for one the learner discarded, whose id can be used again. */
export function clearDeviceCopies(sessionId: number): void {
  clearKeptAnswers(sessionId);
  clearUnrecorded(sessionId);
}

/** The application was reset: exam ids start again, and an old answer must not join a new paper. */
export function clearAllExamCopies(): void {
  clearLocalDrafts('exam:');
  inThisTab.clear();
  turns.clear();
}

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
