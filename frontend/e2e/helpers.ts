// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { expect, type APIRequestContext, type Page, type Request } from '@playwright/test';

/**
 * Shared set-up for the browser tests.
 *
 * Data is created through the API rather than by clicking, for two reasons.
 * It is fast, so each test can build exactly the state it needs instead of
 * sharing fixtures. And it keeps each test about one thing: the isolation test
 * should fail because isolation broke, not because the Add Preparation form
 * moved a button.
 *
 * Every request goes through the dev server's /api proxy to the E2E backend,
 * which runs against its own throwaway database -- see playwright.config.ts.
 */

export const tag = () => Math.random().toString(36).slice(2, 8);

export interface CreatedPreparation {
  id: number;
  name: string;
  certification: string;
}

export async function createCertification(
  request: APIRequestContext,
  stem: string,
): Promise<CreatedPreparation> {
  const t = tag();
  const name = `${stem} ${t}`;
  const certification = `${stem} Certification ${t}`;
  const response = await request.post('/api/v1/subjects', {
    data: {
      name,
      kind: 'certification',
      certification,
      pass_mark: 85,
      exam_question_count: 3,
      exam_minutes: 30,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  const body = await response.json();
  return { id: body.id, name, certification };
}

export interface SheetRoadmap {
  roadmapId: number;
  /** A reference sheet (listed in the Study Library) and a plan sheet (Roadmaps only). */
  referenceId: number;
  planId: number;
  referenceName: string;
  planName: string;
  title: string;
}

/**
 * A three-sheet roadmap -- a syllabus, a reference sheet and a plan sheet --
 * imported the way the modal does, in a preparation.
 */
export async function createSheetRoadmap(
  request: APIRequestContext,
  prepId: number,
  stem: string,
): Promise<SheetRoadmap> {
  const t = tag();
  const title = `${stem} sheets ${t}`;
  const referenceName = `${stem} reference ${t}`;
  const planName = `${stem} work plan ${t}`;
  const confirm = await request.post('/api/v1/roadmaps/import/confirm', {
    data: {
      title,
      // Imported in the preparation: associated with it and started there (Domains, phase B).
      subject_id: prepId,
      topics: [{ title: `${stem} topic`, phase_name: 'Phase 1', estimated_hours: 2 }],
      resources: [
        { title: referenceName, columns: ['Term', 'Meaning'], rows: [['Alpha', 'First letter']], purpose: 'reference' },
        { title: planName, columns: ['Item', 'Est. hours'], rows: [['Write it up', '3']], purpose: 'plan' },
      ],
      sheets: [
        { name: `${stem} syllabus`, kind: 'syllabus' },
        { name: referenceName, kind: 'resource' },
        { name: planName, kind: 'resource' },
      ],
    },
  });
  expect(confirm.status(), await confirm.text()).toBe(201);
  const roadmapId = (await confirm.json()).roadmap_id as number;
  // As the preparation: its plan sheet is its own, and no other preparation (or none) sees it.
  const detail = await (await request.get(`/api/v1/roadmaps/${roadmapId}`, { params: { subject_id: prepId } })).json();
  const idOf = (name: string) => detail.resources.find((r: { title: string }) => r.title === name).id as number;
  return { roadmapId, referenceId: idOf(referenceName), planId: idOf(planName), referenceName, planName, title };
}

export interface CreatedSkill {
  id: number;
  name: string;
}

/** A Skill preparation with a built-in content pack attached, at its latest version. */
export async function createSkillWithPack(
  request: APIRequestContext,
  stem: string,
  packId: string,
): Promise<CreatedSkill> {
  const name = `${stem} ${tag()}`;
  const created = await request.post('/api/v1/subjects', { data: { name, kind: 'skill' } });
  expect(created.status(), await created.text()).toBe(201);
  const body = await created.json();

  const attached = await request.post(`/api/v1/subjects/${body.id}/content-packs`, { data: { pack_id: packId } });
  expect(attached.status(), await attached.text()).toBe(201);

  return { id: body.id, name };
}

export interface CreatedDomain {
  id: number;
  name: string;
}

/** A Domain through the API, holding the preparations given, with `packId` pinned when given. */
export async function createDomain(
  request: APIRequestContext,
  stem: string,
  subjectIds: number[] = [],
  packId?: string,
): Promise<CreatedDomain> {
  const name = `${stem} ${tag()}`;
  const created = await request.post('/api/v1/learning-domains', { data: { name } });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = await created.json();
  for (const subjectId of subjectIds) {
    const joined = await request.put(`/api/v1/subjects/${subjectId}/learning-domain`, { data: { learning_domain_id: id } });
    expect(joined.status(), await joined.text()).toBe(200);
  }
  if (packId) {
    const pinned = await request.post(`/api/v1/learning-domains/${id}/content-packs`, { data: { pack_id: packId } });
    expect(pinned.status(), await pinned.text()).toBe(201);
  }
  return { id, name };
}

/**
 * A deleted Domain kept as a tombstone: it is given history of its own (a chapter
 * marked read in it) before the delete, so the delete keeps it read-only.
 */
export async function createTombstonedDomain(request: APIRequestContext, stem: string): Promise<CreatedDomain> {
  const domain = await createDomain(request, stem, [], 'kafka');
  const pack = await (await request.get('/api/v1/content-packs/kafka')).json();
  const marked = await request.put('/api/v1/chapter-reads', {
    data: { learning_domain_id: domain.id, pack_id: 'kafka', pack_version: pack.version, chapter_id: pack.chapters[0].id },
  });
  expect(marked.status(), await marked.text()).toBe(200);
  const deleted = await request.delete(`/api/v1/learning-domains/${domain.id}`);
  expect(deleted.status(), await deleted.text()).toBe(200);
  expect((await deleted.json()).outcome).toBe('tombstoned');
  return domain;
}

export interface SeededDomain extends CreatedDomain {
  roadmapId: number;
  topicId: number;
}

/**
 * A Domain with something on every screen a Domain has (Domains spec §7): a skill in it,
 * the ADF guide pinned, a roadmap made (so started) in it with a topic, a scenario check
 * answered in it and a Say-it answer saved in it -- all the Domain's own rows.
 */
export async function seedDomainContext(request: APIRequestContext, stem: string): Promise<SeededDomain> {
  const skill = await request.post('/api/v1/subjects', { data: { name: `${stem} Skill ${tag()}`, kind: 'skill' } });
  expect(skill.status(), await skill.text()).toBe(201);
  const domain = await createDomain(request, stem, [(await skill.json()).id], 'adf');
  const made = await request.post('/api/v1/roadmaps', { data: { title: `${stem} plan ${tag()}`, learning_domain_id: domain.id } });
  expect(made.status(), await made.text()).toBe(201);
  const roadmapId = (await made.json()).id as number;
  const phase = await (await request.post(`/api/v1/roadmaps/${roadmapId}/phases`, { data: { name: `${stem} phase` } })).json();
  const topic = await (await request.post(`/api/v1/roadmaps/${roadmapId}/topics`, {
    data: { phase_id: phase.id, title: `${stem} topic`, estimated_hours: 2, success_criteria: 'Explain it.' },
  })).json();
  const pack = await (await request.get('/api/v1/content-packs/adf')).json();
  const started = await request.post('/api/v1/learning/attempts', {
    data: {
      attempt_uid: `d${domain.id}:adf@${pack.version}:1:c0`, challenge_id: 'adf/1/check/0', concept_id: 'adf/incremental',
      scenario_fingerprint: `pack_version=${pack.version}`, mode: 'guided', hint_count: 0, learning_domain_id: domain.id,
    },
  });
  expect(started.status(), await started.text()).toBe(201);
  const saved = await request.put('/api/v1/interview-questions/by-source', {
    data: {
      source_ref: `adf@${pack.version}/scenario/1/lens/po`, learning_domain_id: domain.id, round_type: 'technical',
      question_text: `How would you explain an incremental load? (${stem})`, category: 'Azure Data Factory',
      prepared_answer: 'A watermark that moves only after the copy succeeds.', key_talking_points: ['watermark'],
    },
  });
  expect(saved.status(), await saved.text()).toBeLessThan(300);
  return { ...domain, roadmapId, topicId: topic.id as number };
}

/** The screens a Domain has, with its own content (see seedDomainContext). */
export const DOMAIN_ROUTES = (d: SeededDomain) => [
  '/', '/say-it', '/workspace', '/evidence', '/roadmaps', `/roadmaps/${d.roadmapId}`,
  `/roadmaps/${d.roadmapId}/topics/${d.topicId}`, '/learn', '/learn/guides/adf', '/scenarios', '/scenarios/adf/1', '/lab/adf',
];

/**
 * A role (a job the learner is preparing for) through the API, with one
 * requirement linked to `skillId` when given -- a link a learner confirmed.
 */
export async function createRole(
  request: APIRequestContext,
  stem: string,
  skillId?: number,
): Promise<{ id: number; name: string }> {
  const name = `${stem} ${tag()}`;
  const created = await request.post('/api/v1/roles', {
    data: {
      name,
      job_description: 'SAMPLE JOB DESCRIPTION (fictional)\nMandatory skills\n- Data reconciliation for migrations\n- Power BI',
      lens: 'po',
      requirements: [
        { text: 'Data reconciliation and validation for migrations', kind: 'mandatory', subject_id: skillId ?? null },
        { text: 'Power BI', kind: 'preferred' },
      ],
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return { id: (await created.json()).id, name };
}

/** One question owned by `prep`, with text unique enough to find on screen. */
export async function createQuestion(
  request: APIRequestContext,
  prep: CreatedPreparation,
  text: string,
  domain = 'E2E Domain',
): Promise<number> {
  const response = await request.post('/api/v1/questions', {
    data: {
      text,
      question_type: 'single_choice',
      difficulty: 'medium',
      domain,
      topic: 'E2E Topic',
      certification: prep.certification,
      explanation: 'Created by the browser test suite.',
      options: [
        { option_text: 'Right', is_correct: true, order_index: 0 },
        { option_text: 'Wrong', is_correct: false, order_index: 1 },
      ],
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  const body = await response.json();
  // The server attributes a question to a preparation by exact certification
  // match. Asserting it here means a broken attribution fails in set-up with a
  // clear message, instead of later as a mysteriously empty question bank.
  expect(body.subject_id, 'question was not attributed to its preparation').toBe(prep.id);
  return body.id;
}

/**
 * Pick where you work in the header -- a Domain or a standalone preparation -- the way a person
 * would. The pick opens its Home (navigation design §5.2), so this checks the landing too.
 *
 * It returns once Home has its data. A roadmap or a count arriving moves what is below it, and a
 * click already on its way to a button there lands on nothing: the test then waits for a page that
 * was never asked for.
 */
export async function pickContext(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: /^Working in:/ }).click();
  await page.getByRole('menuitem', { name: new RegExp(escapeRegExp(name)) }).click();
  await expect(page.getByRole('button', { name: `Working in: ${name}. Change where you work` }))
    .toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await waitForApiIdle(page);
}

/**
 * Pick where you work in the header (which opens its Home, as for a person), then open `path`.
 * The destination is the test's own; nothing is carried over from the page before. Like
 * `pickContext`, it returns once the page has its data.
 */
export async function openIn(page: Page, name: string, path: string): Promise<void> {
  await pickContext(page, name);
  await page.goto(path);
  await waitForApiIdle(page);
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * "The screen has its data", without networkidle.
 *
 * networkidle waits for 500 ms with no connection of any kind open -- a fixed
 * half second on every screen, and it counts things that are not the screen's
 * data (fonts from Google, say). What a check needs is narrower: everything the
 * screen asked the app itself for has arrived -- its API calls, its bundled
 * images (a study guide's `guide:` figures), and its code, since each screen and
 * tab loads its own JavaScript chunk on demand and shows a spinner until it has.
 * Tracking only the API missed those chunks: axe once audited a Practice tab
 * still showing its loading spinner. So every same-origin request is tracked,
 * third-party ones are not, with a 100 ms quiet window so a request one response
 * sets off is not missed.
 *
 * API calls are counted inside the page, where the app makes them: every fetch
 * and XMLHttpRequest to the app's own origin, from the moment it starts until it
 * settles -- which an XHR's loadend and a fetch's promise always do, whether it
 * succeeded, failed or was cancelled. They were first counted from Playwright's
 * request events instead, and a screen that cancels its calls when you move on
 * (Home does, on the way to a scenario) left requests for which Playwright
 * reported neither an end nor a failure: in flight forever, and a test failing
 * on a page that had long finished loading. Code chunks, styles and images are
 * not cancelled that way, and are still counted from Playwright's events.
 *
 * The tracker has to be on the page before it navigates. Attached at the moment
 * of waiting, it would not see a request the page made while loading -- it would
 * count nothing in flight and report idle while the data is still coming, which
 * is a check passing on a half-loaded screen. Hence two calls: trackApi(page) up
 * front, waitForApiIdle(page) at each point that needs the data.
 */
const QUIET_MS = 100;

interface ResourceTracker {
  pending: Set<Request>;
  lastActivity: number;
}

const trackers = new WeakMap<Page, ResourceTracker>();

const RESOURCE_TYPES = new Set(['script', 'stylesheet', 'image', 'font']);

function isOwnResource(request: Request): boolean {
  // The app's own code, styles and images -- not a third party's, and not a
  // data: URL, which makes no request to wait for.
  if (!RESOURCE_TYPES.has(request.resourceType())) return false;
  const url = new URL(request.url());
  return url.hostname === '127.0.0.1' || url.hostname === 'localhost';
}

interface InPageCount { count: number; msSinceLast: number; urls: string[] }

/** Runs in the page, before any of its own scripts: counts its same-origin fetch and XHR calls. */
function countApiCalls(): void {
  type State = { count: number; last: number; pending: Map<number, string>; next: number };
  const w = window as unknown as { __pbApiCalls?: State };
  if (w.__pbApiCalls) return;
  const state: State = { count: 0, last: performance.now(), pending: new Map(), next: 0 };
  w.__pbApiCalls = state;

  const own = (url: string) => {
    try { return new URL(url, location.href).origin === location.origin; } catch { return false; }
  };
  const begin = (url: string) => {
    const id = state.next;
    state.next += 1;
    state.pending.set(id, url);
    state.count += 1;
    state.last = performance.now();
    return id;
  };
  const end = (id: number) => {
    if (!state.pending.delete(id)) return;
    state.count -= 1;
    state.last = performance.now();
  };

  const fetch = window.fetch;
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!own(url)) return fetch.call(this, input, init);
    const id = begin(url);
    return fetch.call(this, input, init).finally(() => end(id));
  };

  const open = XMLHttpRequest.prototype.open;
  const send = XMLHttpRequest.prototype.send;
  const urls = new WeakMap<XMLHttpRequest, string>();
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    urls.set(this, String(args[1]));
    return (open as (...a: unknown[]) => void).apply(this, args);
  };
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const url = urls.get(this) ?? '';
    if (own(url)) {
      const id = begin(url);
      // loadend follows load, error, abort and timeout alike.
      this.addEventListener('loadend', () => end(id), { once: true });
    }
    return send.call(this, body);
  };
}

async function inPageCount(page: Page): Promise<InPageCount> {
  try {
    return await page.evaluate(() => {
      const s = (window as unknown as { __pbApiCalls?: { count: number; last: number; pending: Map<number, string> } }).__pbApiCalls;
      if (!s) return { count: 0, msSinceLast: Number.POSITIVE_INFINITY, urls: [] };
      return { count: s.count, msSinceLast: performance.now() - s.last, urls: [...s.pending.values()] };
    });
  } catch {
    // Mid-navigation: the old document is gone and the new one not yet ready. Not idle.
    return { count: 1, msSinceLast: 0, urls: ['(page navigating)'] };
  }
}

/** Start tracking `page`'s own requests. Call before its first goto; calling again is harmless. */
export async function trackApi(page: Page): Promise<void> {
  if (trackers.has(page)) return;
  const tracker: ResourceTracker = { pending: new Set(), lastActivity: Date.now() };
  trackers.set(page, tracker);
  const settle = (request: Request) => {
    if (tracker.pending.delete(request)) tracker.lastActivity = Date.now();
  };
  page.on('request', (request) => {
    if (!isOwnResource(request)) return;
    tracker.pending.add(request);
    tracker.lastActivity = Date.now();
  });
  page.on('requestfinished', settle);
  page.on('requestfailed', settle);
  await page.addInitScript(countApiCalls);
}

// What the app shows while something is loading: an indeterminate spinner or
// bar (MUI's determinate ones are value bars -- a score, a progress count -- and
// stay), or a diagram still drawing (aria-busy while mermaid renders, which is
// computation, not a request). Not inside a [data-specimen]: the Interface
// states page shows a loading state as a sample, spinning forever by design.
const LOADING = ':is(.MuiCircularProgress-indeterminate, .MuiLinearProgress-indeterminate, [aria-busy="true"]):not([data-specimen] *)';

/**
 * Wait until none of `page`'s same-origin requests is in flight, none has
 * started or ended for 100 ms, and nothing on the page says it is still loading
 * -- all three at once. The last is not redundant: a screen can wait on a timer
 * before it asks for anything (Practice's Custom tab waits 250 ms after each
 * change before it fetches its preview), and with nothing in flight during that
 * gap the first two alone called it ready while it still showed "Checking your
 * bank…". Fails naming what was still pending, rather than returning early.
 */
export async function waitForApiIdle(page: Page, timeoutMs = 15_000): Promise<void> {
  const tracker = trackers.get(page);
  if (!tracker) throw new Error('waitForApiIdle: call trackApi(page) before the page navigates, or requests made while it loads go unseen.');
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const calls = await inPageCount(page);
    const quiet = calls.count === 0 && calls.msSinceLast >= QUIET_MS
      && tracker.pending.size === 0 && Date.now() - tracker.lastActivity >= QUIET_MS;
    const loading = quiet ? await page.locator(LOADING).count() : 0;
    if (quiet && loading === 0) return;
    if (Date.now() > deadline) {
      const pending = [...calls.urls, ...[...tracker.pending].map((r) => `${r.method()} ${r.url()}`)];
      throw new Error(`waitForApiIdle: not idle after ${timeoutMs} ms; still in flight: ${pending.join(', ') || '(none)'}`
        + (loading ? `; ${loading} loading indicator(s) still on the page` : ''));
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/**
 * Wait until a change made in place -- a new viewport size, a theme switch -- has
 * finished drawing: two animation frames, so React has re-rendered for the new
 * media query or theme and the browser has laid that out, then until no CSS
 * transition is still running. A theme switch fades backgrounds but not text, so
 * measuring mid-fade would check contrast on colours no learner sees at rest.
 * Only transitions: a spinner's animation never ends and is not being waited on.
 */
export async function waitForTransitionsToSettle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  await expect.poll(() => page.evaluate(() => document.getAnimations()
    .filter((a) => 'transitionProperty' in a && a.playState === 'running').length), { message: 'a CSS transition is still running' })
    .toBe(0);
}

/**
 * A completed mock for `prep`, with every answer wrong.
 *
 * Built through the same endpoints the exam runner uses -- create, answer,
 * finish -- rather than by writing rows, so the misses it produces are exactly
 * the ones a learner would have: in the review queue, counted by the daily goal.
 */
export async function completedMockWithMisses(
  request: APIRequestContext,
  prep: CreatedPreparation,
  questionCount: number,
  domain = 'E2E Domain',
): Promise<void> {
  for (let i = 0; i < questionCount; i += 1) {
    await createQuestion(request, prep, `Mock question ${i} ${tag()}`, domain);
  }

  const created = await request.post('/api/v1/exams', {
    data: { subject_id: prep.id, session_kind: 'mock', total_questions: questionCount },
  });
  expect(created.status(), await created.text()).toBe(201);
  const sessionId = (await created.json()).id;

  const detail = await (await request.get(`/api/v1/exams/${sessionId}`)).json();
  for (const question of detail.questions as { id: number; options: { id: number; is_correct?: boolean }[] }[]) {
    // Deliberately wrong. The detail endpoint may not reveal correctness before
    // the paper is finished, so pick an option that is not the correct one when
    // it is known and otherwise the last one; the seeded questions put the
    // correct option first.
    const wrong = question.options.find((o) => o.is_correct === false) ?? question.options[question.options.length - 1];
    const answered = await request.post(`/api/v1/exams/${sessionId}/answer`, {
      data: { question_id: question.id, selected_option_ids: [wrong.id] },
    });
    expect(answered.status(), await answered.text()).toBe(200);
  }

  const finished = await request.post(`/api/v1/exams/${sessionId}/finish`);
  expect(finished.status(), await finished.text()).toBe(200);
}

/** A certification with `count` questions of its own, so its mock and drills can be assembled. */
export async function certificationWithBank(
  request: APIRequestContext,
  stem: string,
  count = 3,
): Promise<CreatedPreparation> {
  const prep = await createCertification(request, stem);
  for (let i = 0; i < count; i += 1) await createQuestion(request, prep, `${stem} question ${i} ${tag()}`);
  return prep;
}

/** Puts a roadmap topic of `prepId` in progress through the enrolment's progress route. */
export async function startTopic(request: APIRequestContext, prepId: number, roadmapId: number, topicId: number): Promise<void> {
  const listed = await (await request.get('/api/v1/roadmaps', { params: { subject_id: prepId } })).json();
  const enrolment = (listed as { id: number; enrolment_id: number }[]).find((r) => r.id === roadmapId)!.enrolment_id;
  const patched = await request.patch(`/api/v1/roadmaps/${roadmapId}/enrolments/${enrolment}/topics/${topicId}`, {
    params: { subject_id: prepId }, data: { status: 'in_progress' },
  });
  expect(patched.status(), await patched.text()).toBe(200);
}

/** The first topic of a roadmap, as `prepId` sees it. */
export async function firstTopic(request: APIRequestContext, prepId: number, roadmapId: number): Promise<{ id: number; title: string }> {
  const detail = await (await request.get(`/api/v1/roadmaps/${roadmapId}`, { params: { subject_id: prepId } })).json();
  return detail.phases[0].topics[0];
}

/**
 * One ADF lab run's Predict stage, completed and graded correct, as the lab writes it:
 * demonstrated evidence for its owner (a preparation, or a Domain with `{ domain: true }`).
 */
export async function demonstratedLabRow(request: APIRequestContext, ownerId: number, opts: { domain?: boolean } = {}): Promise<void> {
  const ctx = opts.domain ? `d${ownerId}` : `${ownerId}`;
  const scope: Record<string, number> = opts.domain ? { learning_domain_id: ownerId } : { subject_id: ownerId };
  const uid = `ab:${ctx}:watermark:r1:predict`;
  const opened = await request.post('/api/v1/learning/attempts', {
    data: { attempt_uid: uid, challenge_id: 'adf.lab.watermark.predict', concept_id: 'adf.lab.watermark',
      scenario_fingerprint: 'adf-lab=watermark;run=1;model=semiconductor-v1', mode: 'guided', hint_count: 0, ...scope },
  });
  expect(opened.status(), await opened.text()).toBe(201);
  const path = `/api/v1/learning/attempts/${encodeURIComponent(uid)}`;
  expect((await request.patch(path, { params: scope, data: { prediction: 'missing' } })).status()).toBe(200);
  const done = await request.patch(path, {
    params: scope,
    data: { manipulation: { retries: { from: 0, to: 1 } }, observed: { source: 'simulation' }, completed: true, correct: true },
  });
  expect(done.status(), await done.text()).toBe(200);
}

export interface SeededDomainHome extends CreatedDomain {
  skill: CreatedSkill;
  associate: CreatedPreparation;
  professional: CreatedPreparation;
  roadmapId: number;
  topic: { id: number; title: string };
}

/**
 * A Domain Home with every section in it (Domain navigation Phase 3): a skill with its own
 * guide, two certifications with questions, the Domain's own guide, a certification's topic
 * in progress (Pick up here), demonstrated evidence (Proven), a recorded sitting and a
 * finished drill (Recent). Everything through the API.
 */
export async function seedDomainHome(request: APIRequestContext, stem: string): Promise<SeededDomainHome> {
  const skill = await createSkillWithPack(request, `${stem} Platform`, 'databricks');
  const associate = await certificationWithBank(request, `${stem} Associate`);
  const professional = await certificationWithBank(request, `${stem} Professional`);
  const domain = await createDomain(request, stem, [skill.id, associate.id, professional.id], 'databricks');
  const { roadmapId } = await createSheetRoadmap(request, associate.id, stem);
  const topic = await firstTopic(request, associate.id, roadmapId);
  await startTopic(request, associate.id, roadmapId, topic.id);
  await demonstratedLabRow(request, skill.id);
  const sat = await request.post(`/api/v1/subjects/${associate.id}/sittings`, { data: { sat_on: '2026-03-02', result: 'failed' } });
  expect(sat.status(), await sat.text()).toBe(201);
  const drill = await request.post('/api/v1/exams', { data: { subject_id: professional.id, session_kind: 'drill', total_questions: 3 } });
  expect(drill.status(), await drill.text()).toBe(201);
  const finished = await request.post(`/api/v1/exams/${(await drill.json()).id}/finish`);
  expect(finished.status(), await finished.text()).toBe(200);
  return { ...domain, skill, associate, professional, roadmapId, topic };
}
