// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExamDetail, SaveAnswerRequest } from '../types/exam';
import type { Question, QuestionType } from '../types/question';
import {
  addUnrecorded, answerText, clearDeviceCopies, dropUnrecorded, holdAnswer, readKeptAnswers, readUnrecorded, releaseAnswer,
  storeKeptAnswers,
  unrecordedIn,
} from './examOutbox';

const pick = (question_id: number, ids: number[]): SaveAnswerRequest => ({
  question_id, selected_option_ids: ids, time_spent_seconds: 1, confidence_level: 'not_set',
  is_flagged: false, is_bookmarked: false, current_question_index: 0,
});
const question = (id: number, type: QuestionType = 'single_choice'): Question => ({
  id, question_type: type, text: `Q${id}`,
  options: [1, 2, 3].map((n) => ({
    id: id * 10 + n, option_text: `Item ${n}`, is_correct: n === 1, order_index: n - 1, match_target: `Target ${n}`,
  })),
} as unknown as Question);
const paper = (answers: { question_id: number; selected_option_ids: number[] }[], type: QuestionType = 'single_choice') => ({
  question_ids_order: [1, 2], questions: [question(1, type), question(2, type)], answers,
} as unknown as ExamDetail);

beforeEach(() => localStorage.clear());

describe('answers waiting to be sent', () => {
  const waiting = () => readKeptAnswers(7).map((a) => [a.question_id, a.selected_option_ids]);

  it("holds the newest pick for its own question, and leaves other questions' alone", () => {
    storeKeptAnswers(7, [pick(1, [11]), pick(2, [21])]);
    expect(holdAnswer(7, pick(1, [12]))).toBe(true);
    expect(waiting()).toEqual([[2, [21]], [1, [12]]]);
  });

  it('lets go of the pick that was saved, never of a newer one', () => {
    const older = pick(1, [11]);
    holdAnswer(7, older);
    holdAnswer(7, pick(1, [12]));
    releaseAnswer(7, older);
    expect(waiting()).toEqual([[1, [12]]]);
    releaseAnswer(7, pick(1, [12]));
    expect(waiting()).toEqual([]);
  });
});

describe('answers the server did not record', () => {
  it('keeps the latest pick for each question on this device, across visits', () => {
    expect(addUnrecorded(7, pick(1, [11]))).toBe(true);
    addUnrecorded(7, pick(2, [21]));
    // Refused after it, with no new pick made: an older answer put back.
    addUnrecorded(7, pick(1, [13]));
    expect(readUnrecorded(7).map((a) => a.selected_option_ids)).toEqual([[11], [21]]);
    dropUnrecorded(7, 1); // a new pick
    addUnrecorded(7, pick(1, [12]));
    expect(readUnrecorded(7).map((a) => [a.question_id, a.selected_option_ids])).toEqual([[2, [21]], [1, [12]]]);
    expect(readUnrecorded(8)).toEqual([]);
  });

  it('keeps no entry for a save that carried no answer', () => {
    addUnrecorded(7, pick(1, []));
    expect(readUnrecorded(7)).toEqual([]);
  });

  it('says so when the browser refuses storage', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    try {
      expect(addUnrecorded(7, pick(1, [11]))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('forgets a question once another answer to it is picked', () => {
    addUnrecorded(7, pick(1, [11]));
    addUnrecorded(7, pick(2, [21]));
    dropUnrecorded(7, 1);
    expect(readUnrecorded(7).map((a) => a.question_id)).toEqual([2]);
  });

  it('is told apart from answers still waiting to be sent', () => {
    storeKeptAnswers(7, [pick(2, [21])]);
    addUnrecorded(7, pick(1, [11]));
    expect(readKeptAnswers(7).map((a) => a.question_id)).toEqual([2]);
    clearDeviceCopies(7);
    expect([...readKeptAnswers(7), ...readUnrecorded(7)]).toEqual([]);
  });

  it('never calls an answer unrecorded when the server holds that same answer', () => {
    // Its save reached the server and only the reply was lost, or a late re-save of an answer already in.
    const all = [pick(1, [12, 11]), pick(2, [22])];
    const left = unrecordedIn(all, paper([
      { question_id: 1, selected_option_ids: [11, 12] }, { question_id: 2, selected_option_ids: [21] },
    ], 'multiple_choice'));
    expect(left.map((a) => a.question_id)).toEqual([2]);
  });

  it('counts the order as part of an ordering answer', () => {
    const left = unrecordedIn([pick(1, [12, 11, 13])], paper([{ question_id: 1, selected_option_ids: [11, 12, 13] }], 'ordering'));
    expect(left).toHaveLength(1);
  });

  it("leaves out a question that isn't in this paper, as after an id was used again", () => {
    expect(unrecordedIn([pick(9, [91])], paper([]))).toEqual([]);
  });

  it('writes each kind of answer as the learner gave it', () => {
    expect(answerText(question(1), [12])).toBe('Item 2');
    expect(answerText(question(1, 'multiple_choice'), [11, 13])).toBe('Item 1; Item 3');
    expect(answerText(question(1, 'ordering'), [13, 11, 12])).toBe('1. Item 3; 2. Item 1; 3. Item 2');
    expect(answerText(question(1, 'matching'), [12, 0, 11])).toBe('Item 1: Target 2; Item 3: Target 1');
  });
});
