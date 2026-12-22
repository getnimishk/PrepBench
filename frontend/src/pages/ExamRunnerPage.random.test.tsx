// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/**
 * Random sittings of a timed paper against a server that fails in every way it can, checked after
 * every step. Overlapping saves, reloads and submits lost answers in orders nobody thought to write
 * down, so the orders are drawn here. Seeds are fixed: a failure names its seed and prints its steps.
 *
 * EXAM_RANDOM_SEEDS=from-to runs others, e.g. EXAM_RANDOM_SEEDS=1000-1400.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ExamDetail, SaveAnswerRequest } from '../types/exam';
import { connection } from '../services/connection';
import { clearAllExamCopies, readKeptAnswers, readUnrecorded } from '../services/examOutbox';
import { ExamRunnerPage } from './ExamRunnerPage';

const QUESTIONS = 3;
const SID = 7;
const MINUTE = 60_000;

vi.mock('../components/exam/QuestionView', () => ({
  QuestionView: ({ question, selectedOptionIds, onSelectOption }: {
    question: { id: number }; selectedOptionIds: number[]; onSelectOption: (ids: number[]) => void;
  }) => (
    <input aria-label="pick" data-question={question.id} data-shows={selectedOptionIds.join()} onChange={(e) => onSelectOption(JSON.parse(e.target.value) as number[])} />
  ),
}));
vi.mock('../components/exam/ExplanationDrawer', () => ({ ExplanationDrawer: () => null }));
vi.mock('../context/PreparationContext', () => ({ usePreparation: () => ({ provided: false }) }));

const api = vi.hoisted(() => ({
  read: (() => Promise.resolve()) as () => Promise<unknown>,
  save: (() => Promise.resolve()) as (req: unknown) => Promise<unknown>,
  finish: (() => Promise.resolve()) as () => Promise<unknown>,
}));
vi.mock('../services/api', () => ({
  getExamDetails: () => api.read(),
  saveExamAnswer: (_: number, req: unknown) => api.save(req),
  finishExam: () => api.finish(),
  getSettings: () => Promise.resolve({ timer_sound_enabled: false }),
}));

type Mode = 'ok' | 'refusing' | 'slow' | 'gone' | 'broken' | 'slowly broken' | 'reply lost';
const MODES: Mode[] = ['ok', 'refusing', 'slow', 'gone', 'broken', 'slowly broken', 'reply lost'];
/** Overlaps need replies that take longer than the learner does. */
const SLOW_MODES: Mode[] = ['ok', 'slow', 'slow', 'slowly broken', 'slowly broken', 'reply lost'];

/** A small, repeatable source of numbers from 0 to 1. */
const numbers = (seed: number) => {
  let a = seed + 0x6d2b79f5;
  return () => {
    a = Math.trunc(a + 0x6d2b79f5);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const gone = { isAxiosError: true, request: {} };
const broken = { response: { status: 500, data: {} } };
const refusal = { response: { status: 400, data: { detail: 'Too late.' } } };

async function sitting(seed: number) {
  const random = numbers(seed);
  const upTo = (n: number) => Math.floor(random() * n);
  const steps: string[] = [];
  // Recorded, not thrown: thrown inside the server, the page would take it for a failed request.
  let wrong: string | null = null;
  const fail = (what: string) => { wrong ??= `seed ${seed}: ${what}\n${steps.join('\n')}`; };
  const counts = { picks: 0, saves: 0, returns: 0 };

  const start = Date.now();
  const limit = 20 + upTo(40);
  const deadline = start + limit * 1000;
  const ask = random() < 0.25;
  const modes = random() < 0.6 ? SLOW_MODES : MODES;
  const hurried = random() < 0.6;

  // --- the learner: every pick is an option not picked before, so what the server gets can be told apart
  const picks = new Map<number, number[][]>();
  const latest = (q: number) => picks.get(q)?.at(-1);
  /** Which of the picks made so far this is, at best; -1 for a question never touched. */
  const age = (q: number, ids: number[]) => (picks.get(q) ?? []).map((p) => p.join()).lastIndexOf(ids.join());

  // --- the server
  let mode: Mode = modes[upTo(modes.length)];
  let visit = 0;
  const holds = new Map<number, number[]>();
  const heldAge = new Map<number, number>();
  let completed = false;
  let finishSentAt = Infinity;
  const excused = new Set<string>(); // refused, or failed too late to count
  const refusedInTime = new Set<number>(); // for these questions the page may go back to an older pick
  const answers = () => [...holds].map(([question_id, selected_option_ids]) => ({
    question_id, selected_option_ids, is_flagged: false, is_bookmarked: false, confidence_level: 'not_set',
  })) as unknown as ExamDetail['answers'];
  const paper = (): ExamDetail => ({
    id: SID, title: 'Paper', exam_mode: 'timed', session_kind: 'mock', status: completed ? 'completed' : 'in_progress',
    seconds_remaining: null, time_up: Date.now() >= deadline, time_allowed_seconds: limit,
    total_questions: QUESTIONS, answered_questions: holds.size, correct_count: 0, passing_percentage: 70, time_spent_seconds: 0,
    current_question_index: 0, question_ids_order: [1, 2, 3], start_time: new Date(start).toISOString(), answers: answers(),
    questions: [1, 2, 3].map((id) => ({ id, text: `Q${id}`, question_type: 'multiple_choice', options: [] })),
  } as unknown as ExamDetail);

  /** One request: `take` runs when the server handles it. A reloaded page never hears back. */
  const request = <T,>(what: string, take: () => T, failed?: (sentAt: number) => void) => {
    const mine = visit;
    const how = mode;
    const sentAt = Date.now();
    const wait = how === 'ok' || how === 'refusing' ? upTo(60) : how === 'broken' || how === 'gone' ? upTo(300) : upTo(5_000);
    const log = (did: string) => steps.push(`${Date.now() - start}:   ${what}, sent at ${sentAt - start}: ${did}`);
    return new Promise<T>((resolve, reject) => {
      setTimeout(() => {
        if (mine !== visit) return;
        const answer = (state: 'online' | 'unreachable', settle: () => void) => { connection.report(state); settle(); };
        if (how === 'gone') { log('no answer'); answer('unreachable', () => reject(gone)); return; }
        if (how === 'broken' || how === 'slowly broken') {
          log('error');
          failed?.(sentAt);
          answer('online', () => reject(broken));
          return;
        }
        let taken: T;
        try { taken = take(); } catch (err) { log('refused'); answer('online', () => reject(err)); return; }
        log(how === 'reply lost' ? 'done, reply lost' : 'done');
        if (how === 'reply lost') answer('unreachable', () => reject(gone));
        else answer('online', () => resolve(taken));
      }, wait);
    });
  };
  api.read = () => request('read', paper);
  api.save = (raw) => {
    const req = raw as SaveAnswerRequest;
    const { question_id: q, selected_option_ids: ids } = req;
    const sentAge = age(q, ids);
    const refusing = mode === 'refusing';
    return request(`save ${q} = [${ids}]`, () => {
      if (refusing) refusedInTime.add(q);
      if (refusing || completed || Date.now() > deadline + 30_000) { excused.add(`${q}:${ids.join()}`); throw refusal; }
      if (sentAge < (heldAge.get(q) ?? -1)) fail(`question ${q}: [${ids}] was saved over the newer [${holds.get(q)}]`);
      heldAge.set(q, sentAge);
      holds.set(q, ids);
      counts.saves += 1;
      return { answered_questions: holds.size };
    }, (sentAt) => { if (sentAt >= deadline + 35_000) excused.add(`${q}:${ids.join()}`); });
  };
  api.finish = () => {
    const waiting = readKeptAnswers(SID);
    if (waiting.length > 0) fail(`submitted with [${waiting.map((a) => a.question_id)}] still waiting to be sent`);
    finishSentAt = Math.min(finishSentAt, Date.now());
    const madeBefore = [...picks].map(([q, list]) => ({ q, ids: list.at(-1)!, at: list.length - 1 }));
    return request('submit', () => {
      if (!completed) {
        completed = true;
        madeBefore.forEach(({ q, ids, at }) => {
          const has = holds.get(q)?.join() === ids.join() || (heldAge.get(q) ?? -1) > at;
          if (ids.length > 0 && !has && !excused.has(`${q}:${ids.join()}`)) {
            fail(`question ${q}: the paper closed without [${ids}], which the server could still have taken`);
          }
        });
      }
      return paper();
    });
  };

  // --- the page
  let page: ReturnType<typeof render> | null = null;
  const open = () => {
    page = render(
      <MemoryRouter initialEntries={[`/exam/${SID}${ask ? '?timeUp=ask' : ''}`]}>
        <Routes>
          <Route path="/exam/:sessionId" element={<ExamRunnerPage />} />
          <Route path="*" element={<div>elsewhere</div>} />
        </Routes>
      </MemoryRouter>,
    );
  };
  const wait = async (ms: number) => {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    if (wrong) throw new Error(wrong);
  };
  const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === name && !b.disabled);
  const press = (name: string) => {
    const b = button(name);
    if (b) { steps.push(`${Date.now() - start}: ${name}`); fireEvent.click(b); }
  };
  const box = () => document.querySelector<HTMLInputElement>('input[aria-label="pick"]');

  const check = () => picks.forEach((_, q) => {
    const ids = latest(q)!;
    if (ids.length === 0) return;
    const at = [holds.get(q), ...[...readKeptAnswers(SID), ...readUnrecorded(SID)].filter((a) => a.question_id === q)
      .map((a) => a.selected_option_ids)];
    if (!at.some((held) => held?.join() === ids.join())) fail(`question ${q}: [${ids}] is nowhere`);
  });
  const checkScreen = () => {
    const input = box();
    const q = Number(input?.dataset.question);
    // Once the server has refused a pick, a paper opened again shows the server's copy.
    if (!input || !picks.has(q) || refusedInTime.has(q) || excused.has(`${q}:${latest(q)!.join()}`)) return;
    if (input.dataset.shows !== latest(q)!.join()) fail(`question ${q}: the screen shows [${input.dataset.shows}], not [${latest(q)}]`);
  };
  // The connection banner asks after the server while it is away.
  const banner = setInterval(() => { if (mode !== 'gone' && connection.get() === 'unreachable') connection.report('online'); }, 3_000);

  let option = 0;
  const pick = (clear: boolean) => {
    const input = box();
    if (!input || document.querySelector('[role="dialog"]')) return;
    const q = Number(input.dataset.question);
    const list = picks.get(q) ?? [];
    option += 1;
    // Now and then back to the pick before, as a learner unsure of two.
    const ids = clear ? [] : list.length > 1 && random() < 0.3 ? list.at(-2)! : [q * 1000 + option];
    picks.set(q, [...list, ids]);
    counts.picks += 1;
    steps.push(`${Date.now() - start}: question ${q} = [${ids}]`);
    fireEvent.change(input, { target: { value: JSON.stringify(ids) } });
    input.value = '';
  };
  const leave = async (reload: boolean) => {
    counts.returns += 1;
    steps.push(`${Date.now() - start}: ${reload ? 'reload' : 'leave and come back'}`);
    const stored = Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)
      .map((k) => [k, localStorage.getItem(k)!]));
    if (reload) visit += 1; // Nothing on its way is heard of again,
    const save = api.save;
    if (reload) api.save = () => new Promise(() => {}); // and a page that is gone sends nothing.
    page?.unmount();
    if (reload) {
      for (let i = 0; i < 10; i += 1) await Promise.resolve(); // Its last send would start just after.
      api.save = save;
      clearAllExamCopies();
      Object.entries(stored).forEach(([k, v]) => localStorage.setItem(k, v));
    }
    open();
  };

  try {
    connection.report('online');
    open();
    await wait(1_000);
    for (let i = 0; i < 60 && !completed; i += 1) {
      const n = random();
      if (n < 0.34) pick(false);
      else if (n < 0.38) pick(true);
      else if (n < 0.48) press('Next');
      else if (n < 0.54) press('Back');
      else if (n < 0.57) press(button('Flag') ? 'Flag' : 'Flagged');
      else if (n < 0.62) press('Finish');
      else if (n < 0.68) press(random() < 0.6 ? 'Yes, submit' : 'Keep going');
      else if (n < 0.72) press('Submit saved answers');
      else if (n < 0.82) await leave(random() < 0.4);
      else if (n < 0.86) press('Retry');
      else if (n < 0.94) {
        mode = modes[upTo(modes.length)];
        steps.push(`${Date.now() - start}: the server is ${mode}`);
      }
      check();
      await wait((hurried ? [0, 20, 200, 520, 600, 1_000] : [0, 200, 480, 520, 1_500, 4_000])[upTo(6)]);
      check();
      checkScreen();
    }
    // Everything works again and the page is left open: the paper goes in by itself, except where it asks.
    mode = 'ok';
    steps.push(`${Date.now() - start}: the server is ok, for good`);
    for (let i = 0; i < 12 && !completed; i += 1) {
      await wait(MINUTE / 6);
      check();
      press('Retry');
      press('Submit saved answers');
    }
    await wait(10_000);
    if (!completed) fail('the paper was never submitted');
    check();
    await wait(0);
  } finally {
    clearInterval(banner);
    cleanup();
  }
  return { ...counts, late: finishSentAt >= deadline ? 1 : 0, early: finishSentAt < deadline ? 1 : 0, without: excused.size > 0 ? 1 : 0 };
}

describe('random sittings', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    clearAllExamCopies();
  });

  const [from, to] = (process.env.EXAM_RANDOM_SEEDS ?? '1-60').split('-').map(Number);
  const seeds = Array.from({ length: to - from + 1 }, (_, i) => from + i);

  it('no pick is lost, put back, or left out of a paper that could still take it', async () => {
    const failures: string[] = [];
    const drawn = { picks: 0, saves: 0, returns: 0, late: 0, early: 0, without: 0 };
    for (const seed of seeds) {
      clearAllExamCopies();
      localStorage.clear();
      vi.setSystemTime(new Date('2026-12-22T10:00:00Z'));
      try {
        const one = await sitting(seed);
        (Object.keys(drawn) as (keyof typeof drawn)[]).forEach((k) => { drawn[k] += one[k]; });
      } catch (err) {
        failures.push((err as Error).message);
      }
    }
    expect(failures.length, `${failures.length} of ${seeds.length} failed. The shortest:\n${
      [...failures].sort((a, b) => a.length - b.length)[0]}\n\n${failures.map((f) => f.split('\n')[0]).join('\n')}`).toBe(0);
    // Every kind of sitting was drawn: ended by the learner, by the clock, and with an answer the server never took.
    Object.values(drawn).forEach((n) => expect(n, JSON.stringify(drawn)).toBeGreaterThan(0));
  }, 600_000);
});
