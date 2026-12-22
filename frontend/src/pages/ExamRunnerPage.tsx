// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { Link as RouterLink, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box, Typography, Button, Alert, CircularProgress, Dialog, DialogTitle,
  DialogContent, DialogActions
} from '@mui/material';
import { QuestionView } from '../components/exam/QuestionView';
import { ExplanationDrawer } from '../components/exam/ExplanationDrawer';
import { ExamTimer } from '../components/exam/ExamTimer';
import { QuestionPalette } from '../components/exam/QuestionPalette';
import { TimeUpConfirm } from '../components/exam/TimeUpConfirm';
import { getExamDetails, getSettings, saveExamAnswer, finishExam } from '../services/api';
import { ExamDetail, ConfidenceLevel, SaveAnswerRequest } from '../types/exam';
import { Question } from '../types/question';
import { remainingSeconds, serverTimeMs } from '../services/examClock';
import { useShortcuts } from '../hooks/useShortcuts';
import { EXAM_SHORTCUTS } from '../services/shortcuts';
import { apiErrorMessage, isServerFailure, isUnreachable, loadFailed } from '../services/apiError';
import { connection } from '../services/connection';
import {
  addUnrecorded, answersWord, clearKeptAnswers, countAnswers, describeKept, dropUnrecorded, heldAnswer, holdAnswer, inTurn,
  isSameSave, keptInTabOnly, readKeptAnswers, readUnrecorded, releaseAnswer, unrecordedIn, unrecordedInTabOnly,
} from '../services/examOutbox';
import { UnrecordedAnswers, UnrecordedList } from '../components/exam/UnrecordedAnswers';
import { LoadingState, SaveStatus } from '../components/common/States';
import { Detail, PageHead, Panel } from '../components/ui/primitives';
import { isAnswered, isStructured } from '../services/questionFormats';
import { usePrepLink } from '../context/usePrepLink';

/** Has the learner given an answer the server will grade? For ordering and matching, a complete one. */
const hasAnswer = (q: Question, ids: number[]): boolean => (isStructured(q) ? isAnswered(q, ids) : ids.length > 0);

/** How long after an option is picked it is saved without navigating. Short
 *  enough that a reload a moment later keeps it, long enough that changing your
 *  mind between two options is one save rather than two. */
const AUTOSAVE_MS = 500;

/** Time is up and answers are still only here, but the app thinks the server is there: how soon to try again. */
const TIME_UP_RETRY_MS = 3000;

/**
 * A server that answers, but only with errors of its own, can't hold a paper open for ever: a try begun this
 * long after the deadline is the last, and the paper goes in without the answers it failed on. It is a time,
 * never a count of tries, because the server still takes answers for its 30 s of grace and a learner who
 * keeps clicking makes many tries in that. Five seconds past the grace, so nothing given up on could count.
 */
const GIVE_UP_AFTER_MS = 35_000;

/**
 * The time-up guard (D22, plan §7.3), for a paper opened from Domain Home with `?timeUp=ask`:
 * `ask` once the server (or the browser's clock) says its time ran out, so the page asks
 * before submitting and sends nothing it holds; `no` otherwise; `unknown` until loaded.
 */
type TimeUpGuard = 'unknown' | 'ask' | 'no';

/** A timed paper still open: the only kind the guard applies to. */
const guardable = (d: ExamDetail): boolean => d.exam_mode !== 'practice' && d.time_allowed_seconds != null
  && (d.status === 'in_progress' || d.status === 'paused');

/** Out of time by the server's word or the browser's clock, whichever says so first (R8). */
const outOfTime = (d: ExamDetail): boolean => d.time_up || remainingSeconds(d.start_time ?? undefined, d.time_allowed_seconds) === 0;

/** `kept`: on this device, to be sent again. `late`: time is up, and what follows has already been started. */
type SaveOutcome = 'saved' | 'kept' | 'late' | 'refused';

/** One question's save, by what came of it. `none`: nothing was waiting, because another send had settled it. */
type Sent = { verdict: 'none' }
  | { verdict: 'saved'; answer: SaveAnswerRequest }
  | { verdict: 'unreachable' | 'failed' | 'refused'; answer: SaveAnswerRequest; err: unknown };

interface SendResult {
  /** Still kept: the server did not answer, or failed. */
  unsent: number;
  /** Of those, the ones it answered with an error of its own. */
  failed: number;
  /** Answered, and refused -- not recorded, and no longer kept. */
  refused: number;
}

export const ExamRunnerPage: React.FC = () => {
  const prepLink = usePrepLink();
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  const sid = sessionId ? parseInt(sessionId, 10) : 0;
  const [searchParams] = useSearchParams();
  const askOnTimeUp = searchParams.get('timeUp') === 'ask';
  const [timeUpGuard, setTimeUpGuardState] = useState<TimeUpGuard>('unknown');
  const timeUpGuardRef = useRef<TimeUpGuard>('unknown');
  const setTimeUpGuard = useCallback((g: TimeUpGuard) => { timeUpGuardRef.current = g; setTimeUpGuardState(g); }, []);
  // What the guard's panel says: the server's count from its latest read, and the pick it just refused.
  const [savedOnServer, setSavedOnServer] = useState(0);
  const [refusedPick, setRefusedPick] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [examDetail, setExamDetail] = useState<ExamDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOptionIds, setSelectedOptionIds] = useState<number[]>([]);
  const [answeredMap, setAnsweredMap] = useState<Map<number, number[]>>(new Map());
  const [flaggedSet, setFlaggedSet] = useState<Set<number>>(new Set());
  const [bookmarkedSet, setBookmarkedSet] = useState<Set<number>>(new Set());
  const [confidenceMap, setConfidenceMap] = useState<Map<number, ConfidenceLevel>>(new Map());
  const [questionStartTime, setQuestionStartTime] = useState<number>(Date.now());
  const [showExplanation, setShowExplanation] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [timeUpDialog, setTimeUpDialog] = useState(false);
  // Submitted from the time-up panel: only what the server held went in (audit M11).
  const [submittedSaved, setSubmittedSaved] = useState(false);
  const [finishing, setFinishing] = useState(false);
  // The prototype keeps the palette folded away behind "Questions": the
  // question is what the screen is for.
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Settings' "Timer sound alert (under 5 min)". Fetched here because the
  // timer is its only consumer and a failed read must not stop an exam.
  const [timerSound, setTimerSound] = useState(false);

  // Every pick is on this device from the moment it is made until the server has given its verdict
  // (services/examOutbox), and the entry there is the newest pick for its question. These are the
  // questions whose entry has been waiting: one a save failed on, or left from an earlier visit.
  const waitingRef = useRef(new Set<number>());
  const [kept, setKept] = useState({ count: 0, answers: 0, what: '', onDevice: true });
  const [sendingKept, setSendingKept] = useState(false);
  const [allSent, setAllSent] = useState(false);
  const [notRecorded, setNotRecorded] = useState<string | null>(null);
  // Questions the learner left blank when the server would not take that. If it still has an earlier
  // answer, that one is scored, and the page says so.
  const clearedRef = useRef(new Set<number>());
  const [stillScored, setStillScored] = useState<number[]>([]);
  // What of those a just-submitted paper really lacks, by the server's own copy of it.
  const [unrecorded, setUnrecorded] = useState<SaveAnswerRequest[]>([]);
  // When this page learned the time was up, for a server that says so before the browser's clock does.
  const timeUpSinceRef = useRef<number | null>(null);
  // Picks still on screen that the server refused with time left, by question: worth one more try at a submit.
  const refusedHereRef = useRef(new Map<number, string>());
  // A pick a save failed on, replaced since by one not yet tried. If that is refused, this is the answer again.
  const olderRef = useRef(new Map<number, SaveAnswerRequest>());
  // Counts the times this paper was left. Work still under way for a visit that is over changes nothing more.
  const visitRef = useRef(0);
  // A pick the server refused as the learner went to submit: that stops the submit once, not for ever.
  const refusedAtSubmitRef = useRef<string | null>(null);
  const timeUpRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    getSettings()
      .then((s) => setTimerSound(!!s?.timer_sound_enabled))
      .catch(() => { /* no alert, and the clock still turns red */ });
  }, []);

  const currentQuestion: Question | undefined = examDetail?.questions[currentIdx];
  const isPracticeMode = examDetail?.exam_mode === 'practice';

  // Refs to prevent stale closures in timers and callbacks
  const currentQuestionRef = useRef<Question | undefined>(currentQuestion);
  const selectedOptionIdsRef = useRef<number[]>(selectedOptionIds);
  const confidenceMapRef = useRef<Map<number, ConfidenceLevel>>(confidenceMap);
  const flaggedSetRef = useRef<Set<number>>(flaggedSet);
  const bookmarkedSetRef = useRef<Set<number>>(bookmarkedSet);

  const questionStartTimeRef = useRef<number>(questionStartTime);
  const finishingRef = useRef<boolean>(false);
  // A picked option waiting to be saved. Navigation saves at once, so it
  // cancels this rather than saving the same answer twice.
  // ReturnType<typeof setTimeout>, not NodeJS.Timeout: this is browser code,
  // and the NodeJS namespace only resolved here because @types/node leaked in.
  const autosaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** That pick, already on this device. */
  const pickRef = useRef<SaveAnswerRequest | null>(null);
  const currentIdxRef = useRef<number>(0);
  const handleTimeUpRef = useRef<(() => void) | null>(null);

  useEffect(() => { currentQuestionRef.current = currentQuestion; }, [currentQuestion]);
  useEffect(() => { selectedOptionIdsRef.current = selectedOptionIds; }, [selectedOptionIds]);
  useEffect(() => { confidenceMapRef.current = confidenceMap; }, [confidenceMap]);
  useEffect(() => { flaggedSetRef.current = flaggedSet; }, [flaggedSet]);
  useEffect(() => { bookmarkedSetRef.current = bookmarkedSet; }, [bookmarkedSet]);
  useEffect(() => { questionStartTimeRef.current = questionStartTime; }, [questionStartTime]);
  useEffect(() => { currentIdxRef.current = currentIdx; }, [currentIdx]);

  /** Call at the start of something slow; the answer says whether the learner has left this paper since. */
  const watchVisit = useCallback(() => {
    const visit = visitRef.current;
    return () => visitRef.current !== visit;
  }, []);

  useEffect(() => {
    return () => {
      // A paper that was left never submits itself: the next visit does, or the learner.
      visitRef.current += 1;
      finishingRef.current = false;
      handleTimeUpRef.current = null;
      if (timeUpRetryRef.current) clearTimeout(timeUpRetryRef.current);
      if (!autosaveRef.current) return;
      clearTimeout(autosaveRef.current);
      autosaveRef.current = null;
      // Left within a moment of a pick: sent now. If that fails it stays on the device for the next visit.
      const questionId = pickRef.current?.question_id;
      if (questionId === undefined) return;
      inTurn(sid, async () => {
        const newest = heldAnswer(sid, questionId);
        if (!newest) return;
        await saveExamAnswer(sid, newest);
        releaseAnswer(sid, newest);
      }).catch(() => undefined);
    };
  }, [sid]);

  const cancelAutosave = () => {
    if (autosaveRef.current) {
      clearTimeout(autosaveRef.current);
      autosaveRef.current = null;
    }
  };

  const hold = useCallback((answer: SaveAnswerRequest) => {
    const id = answer.question_id;
    const before = heldAnswer(sid, id);
    if (before && waitingRef.current.has(id) && !olderRef.current.has(id)
      && before.selected_option_ids.join() !== answer.selected_option_ids.join()) olderRef.current.set(id, before);
    holdAnswer(sid, answer);
  }, [sid]);

  /** What is waiting to be sent, read afresh: another tab may have changed it. */
  const readWaiting = useCallback((): SaveAnswerRequest[] => {
    const waiting = readKeptAnswers(sid).filter((a) => waitingRef.current.has(a.question_id));
    waitingRef.current = new Set(waiting.map((a) => a.question_id));
    setKept({
      count: waiting.length, answers: countAnswers(waiting), what: describeKept(waiting), onDevice: !keptInTabOnly(sid),
    });
    return waiting;
  }, [sid]);

  /** The server refused this pick: it stays on this device, told apart from what is still to be sent. */
  const keepRefused = useCallback((answer: SaveAnswerRequest) => {
    // No longer the question's newest pick: a newer one waits, or is listed already.
    const newest = heldAnswer(sid, answer.question_id);
    if (!newest || !isSameSave(newest, answer)) return;
    // Stored as refused before it leaves the waiting list, so no moment holds it nowhere.
    addUnrecorded(sid, answer);
    releaseAnswer(sid, answer);
    if (answer.selected_option_ids.length === 0) clearedRef.current.add(answer.question_id);
    else clearedRef.current.delete(answer.question_id);
  }, [sid]);

  /** The page shows this as the question's answer: another tab may have changed it since. */
  const show = useCallback((questionId: number, ids: number[]) => {
    setAnsweredMap((prev) => {
      if ((prev.get(questionId) ?? []).join() === ids.join()) return prev;
      const next = new Map(prev);
      if (ids.length > 0) next.set(questionId, ids);
      else next.delete(questionId);
      return next;
    });
    if (currentQuestionRef.current?.id === questionId) {
      // A refused pick stays on screen, as the notice about it says.
      setSelectedOptionIds((prev) => ([ids.join(), refusedHereRef.current.get(questionId)].includes(prev.join()) ? prev : ids));
    }
  }, []);

  /** Send one question's entry as it now stands. Only ever called in turn (`inTurn`). */
  const sendHeld = useCallback(async (questionId: number): Promise<Sent> => {
    const answer = heldAnswer(sid, questionId);
    if (!answer) return { verdict: 'none' };
    try {
      const session = await saveExamAnswer(sid, answer) as { answered_questions?: number } | undefined;
      releaseAnswer(sid, answer);
      // Refused before and taken now: this very pick is in the score. A different one listed stays.
      const listed = readUnrecorded(sid).find((a) => a.question_id === questionId);
      if (listed?.selected_option_ids.join() === answer.selected_option_ids.join()) dropUnrecorded(sid, questionId);
      if (typeof session?.answered_questions === 'number') setSavedOnServer(session.answered_questions);
      olderRef.current.delete(questionId);
      if (refusedHereRef.current.get(questionId) === answer.selected_option_ids.join()) refusedHereRef.current.delete(questionId);
      clearedRef.current.delete(questionId);
      show(questionId, (heldAnswer(sid, questionId) ?? answer).selected_option_ids);
      readWaiting();
      return { verdict: 'saved', answer };
    } catch (err) {
      setAllSent(false);
      const unreachable = isUnreachable(err);
      // No answer at all, or the server's own failure: no verdict on the pick, so it goes on waiting.
      if (unreachable || isServerFailure(err)) {
        const now = heldAnswer(sid, questionId);
        // Gone meanwhile: another tab has saved a newer pick, and this one must not come back.
        if (now) waitingRef.current.add(questionId);
        if (now && !isSameSave(now, answer)) olderRef.current.set(questionId, answer);
        else olderRef.current.delete(questionId);
        readWaiting();
        return { verdict: unreachable ? 'unreachable' : 'failed', answer, err };
      }
      keepRefused(answer);
      readWaiting();
      return { verdict: 'refused', answer, err };
    }
  }, [sid, show, readWaiting, keepRefused]);

  /**
   * Send what is waiting. `submitting`: the paper is about to be submitted, so everything on this device
   * goes, from another tab or picked while this runs, and the time-up panel's hold on sending is over:
   * the learner chose it.
   */
  const sendKept = useCallback((submitting = false): Promise<SendResult> => inTurn(sid, async () => {
    const toSend = () => {
      if (submitting) readKeptAnswers(sid).forEach((a) => waitingRef.current.add(a.question_id));
      return readWaiting();
    };
    const first = toSend();
    // Once the server has called time on a marked paper, nothing held here is sent until the
    // learner submits it (§7.3).
    if (first.length === 0 || (timeUpGuardRef.current === 'ask' && !submitting)) {
      return { unsent: first.length, failed: 0, refused: 0 };
    }
    let sent = 0;
    let refused = 0;
    let refusedAnswers = 0;
    let reason = '';
    const tried = new Set<string>();
    const failing = new Set<string>();
    setSendingKept(true);
    for (;;) {
      const next = toSend().find((a) => !tried.has(JSON.stringify(a)));
      if (!next) break;
      tried.add(JSON.stringify(next));
      const result = await sendHeld(next.question_id);
      if (result.verdict === 'unreachable') break;
      if (result.verdict === 'failed') failing.add(JSON.stringify(result.answer));
      if (result.verdict === 'saved') sent += 1;
      if (result.verdict === 'refused') {
        refused += 1;
        olderRef.current.delete(next.question_id);
        if (result.answer.selected_option_ids.length > 0) refusedAnswers += 1;
        reason = apiErrorMessage(result.err, 'The server refused it.');
      }
    }
    setSendingKept(false);
    const left = toSend();
    if (sent > 0 && refused === 0 && left.length === 0) setAllSent(true);
    if (refusedAnswers > 0) {
      setNotRecorded(
        `${refusedAnswers === 1 ? 'One answer' : `${refusedAnswers} answers`} picked while the server could not be reached `
        + `${refusedAnswers === 1 ? 'was' : 'were'} not recorded. ${reason}`,
      );
    }
    return { unsent: left.length, failed: left.filter((a) => failing.has(JSON.stringify(a))).length, refused };
  }), [sid, readWaiting, sendHeld]);

  /** Nothing here can count any more: listed as not recorded, so the paper can go in, or because it has. */
  const giveUpOnKept = useCallback(() => {
    readKeptAnswers(sid).forEach(keepRefused);
    readWaiting();
  }, [sid, keepRefused, readWaiting]);

  /** The paper as the server has it, read again if a save from the last visit landed meanwhile. */
  const readPaper = useCallback(async (): Promise<ExamDetail> => {
    let detail: ExamDetail;
    let landed: boolean;
    let reads = 0;
    do {
      const before = readKeptAnswers(sid);
      detail = await getExamDetails(sid);
      const now = readKeptAnswers(sid);
      landed = before.some((a) => !now.some((b) => isSameSave(a, b)));
      reads += 1;
    } while (landed && reads < 3);
    return detail;
  }, [sid]);

  const fetchExam = useCallback(() => {
    if (isNaN(sid) || sid <= 0) return;
    setLoading(true);
    setFetchError(null);
    const left = watchVisit();
    readPaper()
      .then((detail) => {
        if (left()) return;
        setExamDetail(detail);
        // Decided per load: a refresh decides again.
        const ask = askOnTimeUp && guardable(detail) && outOfTime(detail);
        setTimeUpGuard(ask ? 'ask' : 'no');
        timeUpSinceRef.current = ask ? Date.now() : null;
        if (ask) setSavedOnServer(detail.answered_questions);
        const map = new Map<number, number[]>();
        const flags = new Set<number>();
        const bookmarks = new Set<number>();
        const conf = new Map<number, ConfidenceLevel>();

        detail.answers.forEach((a) => {
          if (a.selected_option_ids?.length > 0) map.set(a.question_id, a.selected_option_ids);
          if (a.is_flagged) flags.add(a.question_id);
          if (a.is_bookmarked) bookmarks.add(a.question_id);
          if (a.confidence_level) conf.set(a.question_id, a.confidence_level);
        });

        // Answers kept on this device from a visit the server could not reach
        // are newer than the server's copy, so they are shown, and sent.
        const keptAnswers = readKeptAnswers(sid);
        const pending = detail.status === 'completed' ? [] : keptAnswers;
        if (keptAnswers.length > 0 && pending.length === 0) {
          // Too late to send, not worthless: they move to the list this page shows. Cleared from
          // the waiting list only once they are stored there.
          const stored = keptAnswers.map((a) => addUnrecorded(sid, a)).every(Boolean);
          if (stored) clearKeptAnswers(sid);
          const missing = unrecordedIn(keptAnswers, detail).filter((a) => a.selected_option_ids.length > 0).length;
          if (missing > 0) setNotRecorded(
            `${answersWord(missing)} kept on this device could not be added: this paper had already been submitted.`,
          );
        }
        pending.forEach((a) => {
          if (a.selected_option_ids.length > 0) map.set(a.question_id, a.selected_option_ids);
          else map.delete(a.question_id);
          if (a.is_flagged) flags.add(a.question_id);
          else flags.delete(a.question_id);
          conf.set(a.question_id, a.confidence_level);
        });
        waitingRef.current = new Set(pending.map((a) => a.question_id));
        refusedHereRef.current.clear();
        olderRef.current.clear();
        clearedRef.current.clear();
        readWaiting();

        setAnsweredMap(map);
        setFlaggedSet(flags);
        setBookmarkedSet(bookmarks);
        setConfidenceMap(conf);
        // Resume where the learner was. The server keeps the position with each
        // save; a reload used to put everyone back on question one.
        const last = Math.max(0, detail.questions.length - 1);
        const position = pending[pending.length - 1]?.current_question_index ?? detail.current_question_index ?? 0;
        setCurrentIdx(Math.min(Math.max(position, 0), last));
        if (pending.length > 0 && !ask) void sendKept();
      })
      .catch((err) => {
        if (left()) return;
        console.error(err);
        // Answers already given are saved as they are picked, so a paper that
        // will not load has lost nothing.
        setFetchError(loadFailed('Could not load this paper', err));
      })
      .finally(() => { if (!left()) setLoading(false); });
  }, [sid, sendKept, askOnTimeUp, setTimeUpGuard, watchVisit, readPaper, readWaiting]);

  useEffect(() => {
    fetchExam();
  }, [fetchExam]);

  // Answers persist on navigation, so everything except the question currently
  // on screen is already saved. Closing the tab mid-exam would silently drop
  // that one, and there's no way to recover it -- so warn first. Suppressed
  // once the exam is being submitted, where leaving is the expected outcome.
  useEffect(() => {
    const examInProgress = examDetail?.status === 'in_progress';
    if (!examInProgress || finishing) return;

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Browsers ignore custom text now and show their own wording; assigning
      // returnValue is still what triggers the prompt at all.
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [examDetail?.status, finishing]);

  useEffect(() => {
    if (currentQuestion) {
      // A pick still on its way is newer than what the page last noted for the question.
      const ids = heldAnswer(sid, currentQuestion.id)?.selected_option_ids ?? answeredMap.get(currentQuestion.id) ?? [];
      setSelectedOptionIds(ids);
      setShowExplanation(isPracticeMode && ids.length > 0);
      setQuestionStartTime(Date.now());
    }
  }, [currentIdx, currentQuestion?.id]);


  const persistAnswer = useCallback(async (
    questionId: number,
    optIds: number[],
    overrideFlagged?: boolean,
    overrideBookmarked?: boolean,
    overrideConfidence?: ConfidenceLevel,
    position?: number,
  ): Promise<SaveOutcome> => {
    if (!examDetail || timeUpGuardRef.current === 'ask') return 'late';
    const left = watchVisit();
    // A pick waiting on the device is newer than what this page shows, if they differ: another tab's.
    const held = heldAnswer(sid, questionId);
    const newerIds = held && refusedHereRef.current.get(questionId) !== optIds.join() ? held.selected_option_ids : optIds;
    if (newerIds.join() !== optIds.join()) show(questionId, newerIds);
    const timeSpent = Math.round((Date.now() - questionStartTimeRef.current) / 1000);

    const isFlaggedVal = overrideFlagged !== undefined ? overrideFlagged : flaggedSetRef.current.has(questionId);
    const isBookmarkedVal = overrideBookmarked !== undefined ? overrideBookmarked : bookmarkedSetRef.current.has(questionId);
    const confVal = overrideConfidence !== undefined ? overrideConfidence : (confidenceMapRef.current.get(questionId) || 'not_set');

    // Snapshot only this question's previous entry (via functional update) so a
    // failed save can't clobber other answers that were saved concurrently.
    let previousEntry: number[] | undefined;
    setAnsweredMap((prev) => {
      previousEntry = prev.get(questionId);
      const updated = new Map(prev);
      if (newerIds.length > 0) {
        updated.set(questionId, newerIds);
      } else {
        updated.delete(questionId);
      }
      return updated;
    });

    const answer: SaveAnswerRequest = {
      question_id: questionId,
      selected_option_ids: newerIds,
      time_spent_seconds: timeSpent,
      confidence_level: confVal,
      is_flagged: isFlaggedVal,
      is_bookmarked: isBookmarkedVal,
      current_question_index: position ?? currentIdxRef.current,
    };

    hold(answer);
    const sent = await inTurn(sid, () => sendHeld(questionId));

    const refuse = (why: string): SaveOutcome => {
      // Refused, not lost in transit: kept on screen until the next save works,
      // because a notice that vanishes is one a learner mid-question misses.
      setSaveError(`That answer was not saved. ${why}`);
      return 'refused';
    };
    if (sent.verdict === 'none' || sent.verdict === 'saved') {
      const ids = (sent.verdict === 'saved' ? sent.answer : answer).selected_option_ids;
      if (sent.verdict === 'none' && ids.length > 0
        && readUnrecorded(sid).some((a) => a.question_id === questionId && a.selected_option_ids.join() === ids.join())) {
        return refuse('The server refused it.');
      }
      setSaveError(null);
      // The server answered, so whatever is kept can go too.
      if (readWaiting().length > 0) void sendKept();
      return 'saved';
    }

    const { err } = sent;
    console.error('Failed to save answer', err);
    const timeUp = remainingSeconds(examDetail.start_time ?? undefined, examDetail.time_allowed_seconds) === 0;
    // Kept rather than undone: the pick on screen is the learner's, and it is sent again once
    // the server can take it.
    if (sent.verdict !== 'refused') {
      if (timeUp) handleTimeUpRef.current?.();
      return 'kept';
    }
    const older = olderRef.current.get(questionId);
    olderRef.current.delete(questionId);
    // Left meanwhile: the next visit has its own answers, and nothing older joins them.
    if (left()) return 'refused';
    // A save refused because the clock has run out is not a network error.
    // The server enforces the limit; the paper is submitted with what was
    // saved in time, exactly as when the countdown reaches zero on screen.
    // Too late for this pick is too late for an older one, which is not put back.
    if (timeUp) {
      handleTimeUpRef.current?.();
      return 'late';
    }
    const refusedIds = sent.answer.selected_option_ids;
    refusedHereRef.current.set(questionId, refusedIds.join());
    const undo = () => {
      // An older pick that was waiting is the answer again, here and on the device.
      if (older && !heldAnswer(sid, questionId)) {
        waitingRef.current.add(questionId);
        holdAnswer(sid, older);
        readWaiting();
      }
      setAnsweredMap((prev) => {
        // Answered again since.
        if ((prev.get(questionId) ?? []).join() !== refusedIds.join()) return prev;
        const reverted = new Map(prev);
        if (previousEntry !== undefined) {
          reverted.set(questionId, previousEntry);
        } else {
          reverted.delete(questionId);
        }
        return reverted;
      });
    };
    // A marked paper with time left on the browser's clock: the server may have called time
    // (R8). Ask it; if it has, the guard applies from now on instead of submitting (§7.3).
    if (askOnTimeUp && guardable(examDetail)) {
      let fresh: ExamDetail;
      try {
        fresh = await getExamDetails(sid);
      } catch {
        if (left()) return 'refused';
        undo();
        return refuse("Couldn't check whether this paper's time ran out.");
      }
      if (left()) return 'refused';
      if (guardable(fresh) && outOfTime(fresh)) {
        // Picked while the server was being asked: about to be cancelled, so it is kept too.
        if (autosaveRef.current && pickRef.current) keepRefused(pickRef.current);
        cancelAutosave();
        readWaiting();
        setRefusedPick(refusedIds.length > 0);
        setSavedOnServer(fresh.answered_questions);
        timeUpSinceRef.current = Date.now();
        setTimeUpGuard('ask');
        return 'late';
      }
    }
    undo();
    return refuse(apiErrorMessage(err, 'The server refused it.'));
  }, [
    examDetail, sid, watchVisit, show, hold, sendHeld, readWaiting, sendKept, askOnTimeUp, setTimeUpGuard, keepRefused,
  ]);

  /**
   * Whether the answer on screen has to be saved by itself before a submit: a pick no save has tried yet, or
   * one the server refused. Everything else is on the server, or waiting on the device, which a submit sends;
   * and what another tab changed is newer than this screen.
   */
  const needsSaving = useCallback((questionId: number, optIds: number[]): boolean => {
    const ids = optIds.join();
    if (refusedHereRef.current.get(questionId) === ids) return true;
    return !waitingRef.current.has(questionId) && heldAnswer(sid, questionId)?.selected_option_ids.join() === ids;
  }, [sid]);

  const handleSelectOption = useCallback((optionIds: number[]) => {
    if (!currentQuestion) return;
    setSelectedOptionIds(optionIds);
    // Saved without waiting for navigation, so a reload or a closed tab a
    // moment later keeps the answer that was on screen.
    if (autosaveRef.current) clearTimeout(autosaveRef.current);
    const questionId = currentQuestion.id;
    // On this device at once: the save below waits a moment, and the page may not last that long.
    const pick: SaveAnswerRequest = {
      question_id: questionId,
      selected_option_ids: optionIds,
      time_spent_seconds: Math.round((Date.now() - questionStartTimeRef.current) / 1000),
      confidence_level: confidenceMapRef.current.get(questionId) || 'not_set',
      is_flagged: flaggedSetRef.current.has(questionId),
      is_bookmarked: bookmarkedSetRef.current.has(questionId),
      current_question_index: currentIdxRef.current,
    };
    pickRef.current = pick;
    refusedHereRef.current.delete(questionId);
    hold(pick);
    // A new answer takes the place of a refused one. Only a pick does: a question saved again, blank or as it was, doesn't.
    if (optionIds.length > 0) dropUnrecorded(sid, questionId);
    autosaveRef.current = setTimeout(() => {
      autosaveRef.current = null;
      // Gone already: another send took it, and has said what came of it.
      if (heldAnswer(sid, questionId)) persistAnswer(questionId, optionIds);
    }, AUTOSAVE_MS);
  }, [currentQuestion, persistAnswer, hold, sid]);

  /** Before saving what is on screen. A pick waiting to be saved for a question already left goes first, not away. */
  const settlePick = () => {
    const pick = autosaveRef.current ? pickRef.current : null;
    cancelAutosave();
    if (pick && pick.question_id !== currentQuestion?.id && heldAnswer(sid, pick.question_id)) void persistAnswer(pick.question_id, pick.selected_option_ids);
  };

  const goToIndex = async (targetIdx: number) => {
    settlePick();
    if (currentQuestion) {
      await persistAnswer(currentQuestion.id, selectedOptionIds, undefined, undefined, undefined, targetIdx);
    }
    setCurrentIdx(targetIdx);
  };

  const handleNext = async () => {
    if (!currentQuestion) return;
    settlePick();
    const staysForExplanation = isPracticeMode && hasAnswer(currentQuestion, selectedOptionIds);
    const lastIdx = (examDetail?.questions.length ?? 1) - 1;
    const destination = staysForExplanation ? currentIdx : Math.min(currentIdx + 1, lastIdx);
    await persistAnswer(currentQuestion.id, selectedOptionIds, undefined, undefined, undefined, destination);
    if (isPracticeMode && hasAnswer(currentQuestion, selectedOptionIds)) {
      setShowExplanation(true);
      return;
    }
    if (examDetail && currentIdx < examDetail.questions.length - 1) {
      setCurrentIdx((i) => i + 1);
    }
  };

  const handlePrev = () => {
    if (currentIdx > 0) goToIndex(currentIdx - 1);
  };

  const handleToggleFlag = () => {
    if (!currentQuestion) return;
    const nextState = !flaggedSet.has(currentQuestion.id);
    setFlaggedSet((prev) => {
      const next = new Set(prev);
      if (nextState) next.add(currentQuestion.id);
      else next.delete(currentQuestion.id);
      return next;
    });
    persistAnswer(currentQuestion.id, selectedOptionIds, nextState, undefined, undefined);
  };

  // There is no handleToggleBookmark any more -- the control is gone from
  // QuestionView. `bookmarkedSet` is still loaded from the saved answers and
  // still sent back on every save, so a historical bookmark survives being
  // re-saved rather than being quietly cleared by the removal of its button.

  // The keyboard, for everything the buttons do except finishing: → never
  // submits the paper, however it is pressed.
  useShortcuts([
    {
      shortcut: EXAM_SHORTCUTS.chooseAnswer,
      run: (key) => {
        if (!currentQuestion || (isPracticeMode && showExplanation)) return;
        // Ordering and matching are answered with their own controls, not a number key.
        if (isStructured(currentQuestion)) return;
        const option = currentQuestion.options[Number(key) - 1];
        if (!option || option.id === undefined) return;
        if (currentQuestion.question_type === 'multiple_choice') {
          handleSelectOption(selectedOptionIds.includes(option.id)
            ? selectedOptionIds.filter((id) => id !== option.id)
            : [...selectedOptionIds, option.id]);
        } else {
          handleSelectOption([option.id]);
        }
      },
    },
    { shortcut: EXAM_SHORTCUTS.previous, run: () => handlePrev() },
    {
      shortcut: EXAM_SHORTCUTS.next,
      run: () => {
        const last = (examDetail?.questions.length ?? 1) - 1;
        if (isPracticeMode && showExplanation) {
          if (currentIdx < last) {
            setShowExplanation(false);
            goToIndex(currentIdx + 1);
          }
          return;
        }
        if (currentIdx >= last) return;
        if (!hasAnswer(currentQuestion!, selectedOptionIds) && !isPracticeMode) return;
        handleNext();
      },
    },
    { shortcut: EXAM_SHORTCUTS.flag, run: () => handleToggleFlag() },
  ], !!examDetail);

  const handleChangeConfidence = (lvl: ConfidenceLevel) => {
    if (!currentQuestion) return;
    setConfidenceMap((prev) => new Map(prev).set(currentQuestion.id, lvl));
    persistAnswer(currentQuestion.id, selectedOptionIds, undefined, undefined, lvl);
  };

  const saveAndExit = async () => {
    settlePick();
    if (currentQuestion) {
      await persistAnswer(currentQuestion.id, selectedOptionIds);
    }
    navigate(prepLink('/practice'));
  };

  const nextAfterExplanation = () => {
    setShowExplanation(false);
    if (currentIdx < (examDetail?.questions.length ?? 1) - 1) goToIndex(currentIdx + 1);
  };

  /** Save what is on screen before submitting. False when the server refused it and the learner hasn't been told yet. */
  const readyToSubmit = async (): Promise<boolean> => {
    if (!currentQuestion || !needsSaving(currentQuestion.id, selectedOptionIds)) return true;
    if (await persistAnswer(currentQuestion.id, selectedOptionIds) !== 'refused') return true;
    const pick = `${currentQuestion.id}:${selectedOptionIds.join()}`;
    if (refusedAtSubmitRef.current === pick) return true;
    refusedAtSubmitRef.current = pick;
    setSaveError((said) => `${said} The paper was not submitted. Submit again to go on without this answer.`);
    return false;
  };

  const openFinishConfirm = async () => {
    settlePick();
    if (await readyToSubmit()) setConfirmFinish(true);
  };

  /** The paper is not submitted after all. */
  const stopFinishing = () => {
    finishingRef.current = false;
    setFinishing(false);
    // The clock reaching zero, and each retry after it, comes once and gives way to a submit under
    // way. If one came meanwhile it is owed: nothing else would submit the paper.
    if (examDetail && remainingSeconds(examDetail.start_time ?? undefined, examDetail.time_allowed_seconds) === 0) {
      handleTimeUpRef.current?.();
    }
  };

  const handleFinish = async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    const left = watchVisit();
    settlePick();
    setFinishing(true);
    try {
      const ready = await readyToSubmit();
      if (left()) return;
      if (!ready) {
        setConfirmFinish(false);
        stopFinishing();
        return;
      }
      // Not submitted without answers the learner believes are in the paper.
      // If that save is what found the time up, the time-up panel asks instead.
      const asking = timeUpGuardRef.current === 'ask';
      const { unsent, refused } = asking ? { unsent: 0, refused: 0 } : await sendKept(true);
      if (left()) return;
      if (asking || unsent > 0 || refused > 0) {
        setConfirmFinish(false);
        if (unsent > 0) {
          const what = describeKept(readKeptAnswers(sid));
          setSaveError(
            `${what.charAt(0).toUpperCase()}${what.slice(1)} ${what === answersWord(1) ? 'is' : 'are'} kept on this `
            + 'device but not on the server yet, so the paper was not submitted. Submit it again once the server answers.',
          );
        }
        stopFinishing();
        return;
      }
      await finishExam(sid);
      if (left()) return;
      setConfirmFinish(false);
      navigate(prepLink(`/exam-review/${sid}`));
    } catch (err) {
      if (left()) return;
      console.error(err);
      setSaveError('Failed to submit exam. Please try again.');
      // Re-arm only on failure. The user is still on the exam with unsaved
      // work and has to be able to retry, which needs both the re-entrancy
      // guard and `finishing` cleared.
      //
      // This used to sit in a `finally`, which also ran on success -- and on
      // success we are navigating away. Clearing `finishing` there re-runs
      // the unsaved-work effect, and if that state commit wins the race
      // against the unmount it re-attaches the beforeunload guard for an exam
      // that was just submitted, warning the user about work they already
      // saved. It lost that race often enough to fail the suite once the
      // machine was busy.
      stopFinishing();
    }
  };

  /** Submitted: say which refused picks the paper lacks, by the copy the server just returned. */
  const settleRefused = useCallback((submitted: ExamDetail) => {
    if (!examDetail) return;
    setNotRecorded(null);
    // Picked while it was being submitted.
    giveUpOnKept();
    const answers = submitted.answers ?? [];
    setUnrecorded(unrecordedIn(readUnrecorded(sid), { ...examDetail, answers }));
    setStillScored(examDetail.question_ids_order.flatMap((id, i) => (
      clearedRef.current.has(id) && answers.some((a) => a.question_id === id && a.selected_option_ids?.length > 0) ? [i + 1] : []
    )));
  }, [examDetail, sid, giveUpOnKept]);

  /** Was this moment past the last at which the server could still take an answer? */
  const pastGrace = useCallback((at: number): boolean => {
    const byClock = examDetail?.start_time && examDetail.time_allowed_seconds
      ? serverTimeMs(examDetail.start_time) + examDetail.time_allowed_seconds * 1000 : Infinity;
    return at - Math.min(byClock, timeUpSinceRef.current ?? Infinity) >= GIVE_UP_AFTER_MS;
  }, [examDetail]);

  const handleTimeUp = useCallback(async () => {
    if (finishingRef.current || timeUpGuardRef.current === 'ask') return;
    finishingRef.current = true;
    const left = watchVisit();
    cancelAutosave();
    if (timeUpRetryRef.current) clearTimeout(timeUpRetryRef.current);
    timeUpRetryRef.current = null;
    setFinishing(true);
    const startedAt = Date.now();
    try {
      const q = currentQuestionRef.current;
      const opts = selectedOptionIdsRef.current;
      if (q && needsSaving(q.id, opts)) {
        await persistAnswer(q.id, opts);
      }
      // What the server refuses for lateness is reported, not waited on. What it never answered
      // for is: submitted now, the paper would close without answers it might still have taken.
      const { unsent, failed } = await sendKept(true);
      if (left()) return;
      const gaveUp = failed > 0 && failed === unsent && pastGrace(startedAt);
      if (gaveUp) giveUpOnKept();
      if (unsent > 0 && !gaveUp) {
        finishingRef.current = false;
        setFinishing(false);
        const what = describeKept(readKeptAnswers(sid));
        const one = what === answersWord(1);
        setSaveError(
          `Time is up, but ${what} ${one ? 'is' : 'are'} still only on this device, so the paper hasn't been submitted. `
          + (failed > 0
            ? `The server answered with an error, and is tried again every few seconds. If it still can't save ${one ? 'it' : 'them'} `
              + `about 36 seconds after the time ran out, the paper goes in without ${one ? 'it' : 'them'}, and the results list what is missing.`
            : "It will be as soon as the server answers; answers that reach it too late don't count."),
        );
        // The server coming back starts this again (below). One that answers with errors never looked gone.
        if (connection.get() === 'online') {
          timeUpRetryRef.current = setTimeout(() => handleTimeUpRef.current?.(), TIME_UP_RETRY_MS);
        }
        return;
      }
      const submitted = await finishExam(sid);
      if (left()) return;
      settleRefused(submitted);
      setSaveError(null);
      setTimeUpDialog(true);
    } catch (err) {
      if (left()) return;
      console.error('Failed to auto-finish exam on time up', err);
      // Same rule as handleFinish -- and here it was never a race. The
      // time-up dialog keeps this component mounted, so clearing `finishing`
      // on the success path re-attached the beforeunload guard every single
      // time: the exam auto-submits when the clock runs out, and then closing
      // the tab warned about losing work the app had already saved.
      finishingRef.current = false;
      setFinishing(false);
      const retry = !isUnreachable(err) && isServerFailure(err);
      setSaveError(
        `Time is up, but the paper hasn't been submitted. ${apiErrorMessage(err, retry ? 'The server answered with an error.' : 'The server refused it.')}`
        + (retry ? ' It is tried again every few seconds.' : ''),
      );
      // A server that can't be reached starts this again when it is back; one that fails never looked gone.
      if (retry) timeUpRetryRef.current = setTimeout(() => handleTimeUpRef.current?.(), TIME_UP_RETRY_MS);
    }
  }, [persistAnswer, needsSaving, pastGrace, sendKept, sid, settleRefused, giveUpOnKept, watchVisit]);

  useEffect(() => { handleTimeUpRef.current = handleTimeUp; }, [handleTimeUp]);

  /**
   * The guard's one finish (§7.3). What this device holds is sent first, and the server decides
   * by its own limit whether it still counts; nothing is submitted while any of it is unanswered for.
   */
  const submitSavedAnswers = useCallback(async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    const left = watchVisit();
    cancelAutosave();
    setFinishing(true);
    setSubmitError(null);
    const startedAt = Date.now();
    try {
      const { unsent, failed } = await sendKept(true);
      if (left()) return;
      const gaveUp = failed > 0 && failed === unsent && pastGrace(startedAt);
      if (gaveUp) giveUpOnKept();
      if (unsent > 0 && !gaveUp) {
        finishingRef.current = false;
        setFinishing(false);
        const what = describeKept(readKeptAnswers(sid));
        setSubmitError(
          `The paper was not submitted: ${what} ${what === answersWord(1) ? 'is' : 'are'} still only on this device, `
          + (failed > 0 ? 'and the server failed to save it all. Submit it again.' : "and the server can't be reached. Submit it again once it answers."),
        );
        return;
      }
      const submitted = await finishExam(sid);
      if (left()) return;
      settleRefused(submitted);
      setRefusedPick(false);
      setSubmittedSaved(true);
      setTimeUpDialog(true);
    } catch (err) {
      if (left()) return;
      finishingRef.current = false;
      setFinishing(false);
      setSubmitError(`The paper was not submitted. ${apiErrorMessage(err, 'The server refused it.')}`);
    }
  }, [sid, sendKept, pastGrace, settleRefused, giveUpOnKept, watchVisit]);

  // The server is back: send what was kept -- or, if the time ran out while it
  // was away, submit the paper, which sends what was kept first.
  useEffect(() => {
    if (!examDetail || examDetail.status !== 'in_progress') return undefined;
    return connection.subscribe((state) => {
      // While the guard asks, the server being back changes nothing: no time-up, no send (§7.3).
      if (state !== 'online' || finishingRef.current || timeUpGuardRef.current === 'ask') return;
      if (remainingSeconds(examDetail.start_time ?? undefined, examDetail.time_allowed_seconds) === 0) {
        handleTimeUpRef.current?.();
      } else if (readWaiting().length > 0) {
        void sendKept();
      }
    });
  }, [examDetail, sendKept, readWaiting]);

  const paletteAnswers = useMemo(() => {
    if (!examDetail) return [];
    return examDetail.question_ids_order.map((qid) => ({
      question_id: qid,
      selected_option_ids: answeredMap.get(qid) || [],
      is_flagged: flaggedSet.has(qid),
    }));
  }, [examDetail, answeredMap, flaggedSet]);

  if (isNaN(sid) || sid <= 0) {
    return (
      <Box sx={{ maxWidth: 800, mx: 'auto', mt: 4 }}>
        <Alert severity="error">Invalid Exam Session ID.</Alert>
      </Box>
    );
  }

  if (loading) return <LoadingState label="Loading this paper…" />;

  if (fetchError) {
    return (
      <Box sx={{ maxWidth: 800, mx: 'auto', mt: 4 }}>
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={fetchExam}>Retry</Button>}>
          {fetchError}
        </Alert>
      </Box>
    );
  }

  if (!examDetail) return <Alert severity="error">Exam session not found.</Alert>;

  // A submitted paper is not sat again. Opened here -- from history, a bookmark,
  // the back button -- it used to draw the paper with a clock already at zero,
  // which "ran out" on arrival: the Time is Up dialog, and a save and a finish
  // sent for a paper the server had long since closed.
  if (examDetail.status === 'completed') {
    return (
      <Box>
        <PageHead
          eyebrow={examDetail.title}
          title="This paper has been submitted"
          sub="A submitted paper cannot be changed. Its score and every answer are in its review."
          actions={(
            <Button component={RouterLink} to={prepLink(`/exam-review/${sid}`)} variant="contained" color="ink">
              See the results
            </Button>
          )}
        />
        {notRecorded && <Alert severity="warning" sx={{ mb: '14px' }}>{notRecorded}</Alert>}
        <UnrecordedAnswers paper={examDetail} />
      </Box>
    );
  }

  const timeUpDialogView = (
    <Dialog open={timeUpDialog} onClose={() => navigate(prepLink(`/exam-review/${sid}`))} maxWidth="xs" fullWidth>
      <DialogTitle>Time is up</DialogTitle>
      <DialogContent>
        <Typography>
          {submittedSaved
            ? 'The paper was submitted with the answers saved on the server.'
            : 'Your time for this exam session has expired. The paper has been submitted with every answer saved in time.'}
        </Typography>
        {unrecorded.length > 0 && (
          <Box sx={{ mt: 1.5 }}>
            <UnrecordedList paper={examDetail} answers={unrecorded} onDevice={!unrecordedInTabOnly(sid)} />
          </Box>
        )}
        {stillScored.length > 0 && (
          <Detail sx={{ mt: 1.5 }}>
            {`You cleared ${stillScored.length === 1 ? 'question' : 'questions'} ${stillScored.join(', ')}, but the server couldn't save that, `
              + `so ${stillScored.length === 1 ? 'its earlier answer was' : 'their earlier answers were'} scored.`}
          </Detail>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="contained" color="ink" onClick={() => navigate(prepLink(`/exam-review/${sid}`))}>
          See the results
        </Button>
      </DialogActions>
    </Dialog>
  );

  // The guard asks (§7.3): no question, no countdown, nothing saved until the learner decides.
  if (timeUpGuard === 'ask') {
    return (
      <Box>
        <TimeUpConfirm
          title={examDetail.title}
          kind={examDetail.session_kind === 'mock' ? 'mock' : 'drill'}
          savedOnServer={savedOnServer}
          heldOnDevice={kept.answers}
          refusedPick={refusedPick}
          submitting={finishing}
          error={submitError}
          onSubmit={() => { void submitSavedAnswers(); }}
        />
        {timeUpDialogView}
      </Box>
    );
  }

  const totalQ = examDetail.questions.length;
  const questionById = new Map(examDetail.questions.map((q) => [q.id, q]));
  // Answered means complete: a matching question with an item not yet paired is still to do.
  const isDone = (qid: number) => {
    const q = questionById.get(qid);
    const ids = answeredMap.get(qid);
    return Boolean(q && ids && hasAnswer(q, ids));
  };
  const answeredCount = [...answeredMap.keys()].filter(isDone).length;
  const flaggedCount = flaggedSet.size;
  const isLast = currentIdx === totalQ - 1;
  const flagged = !!currentQuestion && flaggedSet.has(currentQuestion.id);
  const revealed = isPracticeMode && showExplanation;
  // A paper with no recorded start (an old or imported row) has no deadline on the
  // server (`session_clock`), so it gets no countdown here either.
  const timed = !isPracticeMode && examDetail.time_allowed_seconds != null && examDetail.start_time != null;
  const paletteId = `palette-${sid}`;

  // The prototype's runner: the question number is the page's title, and every
  // control is in the head. Practice checks each answer before moving on, so
  // its main button says which of the two it will do.
  const primary = isPracticeMode
    ? revealed
      ? isLast
        ? { label: 'Finish', onClick: openFinishConfirm }
        : { label: 'Next', onClick: nextAfterExplanation }
      : currentQuestion && hasAnswer(currentQuestion, selectedOptionIds)
        ? { label: 'Check answer', onClick: handleNext }
        : isLast
          ? { label: 'Finish', onClick: openFinishConfirm }
          : { label: 'Next', onClick: handleNext }
    : { label: 'Finish', onClick: openFinishConfirm };

  return (
    <Box>
      <PageHead
        eyebrow={examDetail.title}
        title={`Question ${currentIdx + 1} of ${totalQ}`}
        actions={(
          <>
            {timed && (
              <ExamTimer
                startTime={examDetail.start_time ?? undefined}
                timeAllowedSeconds={examDetail.time_allowed_seconds ?? undefined}
                onTimeUp={handleTimeUp}
                soundEnabled={timerSound}
              />
            )}
            {isPracticeMode && (
              <Button variant="outlined" onClick={saveAndExit}>Save &amp; exit</Button>
            )}
            <Button
              variant="outlined"
              aria-expanded={paletteOpen}
              aria-controls={paletteId}
              onClick={() => setPaletteOpen((open) => !open)}
            >
              {paletteOpen ? 'Hide questions' : 'Questions'}
            </Button>
            <Button
              variant={flagged ? 'contained' : 'outlined'}
              aria-pressed={flagged}
              onClick={handleToggleFlag}
              disabled={!currentQuestion}
            >
              {flagged ? 'Flagged' : 'Flag'}
            </Button>
            <Button variant="outlined" onClick={handlePrev} disabled={currentIdx === 0}>Back</Button>
            {!isPracticeMode && (
              <Button variant="outlined" onClick={handleNext} disabled={isLast || !currentQuestion}>Next</Button>
            )}
            <Button variant="contained" color="ink" onClick={primary.onClick} disabled={!currentQuestion}>
              {primary.label}
            </Button>
          </>
        )}
      >
        {isPracticeMode ? (
          // One segment a question, filled once it is answered.
          <Box
            role="img"
            aria-label={`${answeredCount} of ${totalQ} answered`}
            sx={{ display: 'flex', gap: '7px', flexWrap: 'wrap', mb: '6px' }}
          >
            {examDetail.question_ids_order.map((qid, i) => (
              <Box
                key={`${qid}-${i}`}
                sx={{
                  flex: '0 1 52px', minWidth: 8, height: 5, borderRadius: '8px',
                  bgcolor: isDone(qid) ? 'primary.main' : 'pb.track',
                }}
              />
            ))}
          </Box>
        ) : (
          <Detail>
            {answeredCount} answered · {flaggedCount} flagged · {totalQ - answeredCount} remaining
          </Detail>
        )}
        {/* Only once something was kept: every answer is otherwise saved as it
            is picked, and a "Saved" beside each one is noise. */}
        {(kept.count > 0 || allSent) && (
          <Box sx={{ mt: '8px' }}>
            <SaveStatus
              state={kept.count === 0 ? 'synced' : sendingKept ? 'pending_sync' : kept.onDevice ? 'saved_locally' : 'offline'}
              detail={kept.count === 0
                ? 'every answer is on the server'
                : sendingKept
                  ? `sending ${kept.what}`
                  : kept.onDevice
                    ? `${kept.what} not on the server yet`
                    : `${kept.what} held in this tab only, so closing it loses them`}
            />
          </Box>
        )}
      </PageHead>

      {saveError && <Alert severity="error" sx={{ mt: '10px' }}>{saveError}</Alert>}
      {notRecorded && <Alert severity="warning" sx={{ mt: '10px' }} onClose={() => setNotRecorded(null)}>{notRecorded}</Alert>}

      {paletteOpen && (
        <QuestionPalette
          id={paletteId}
          totalQuestions={totalQ}
          currentIndex={currentIdx}
          questionIdsOrder={examDetail.question_ids_order}
          answers={paletteAnswers}
          onSelectIndex={(idx) => goToIndex(idx)}
        />
      )}

      <Panel component="section" aria-label={`Question ${currentIdx + 1}`} sx={{ mt: '14px', maxWidth: 900 }}>
        {currentQuestion ? (
          <>
            <QuestionView
              question={currentQuestion}
              selectedOptionIds={selectedOptionIds}
              onSelectOption={handleSelectOption}
              confidenceLevel={confidenceMap.get(currentQuestion.id) || 'not_set'}
              onChangeConfidence={handleChangeConfidence}
              revealed={revealed}
            />
            {revealed && (
              <ExplanationDrawer question={currentQuestion} selectedOptionIds={selectedOptionIds} />
            )}
          </>
        ) : (
          <Alert severity="warning">No questions loaded.</Alert>
        )}
      </Panel>

      {/* Finish Confirm Dialog */}
      <Dialog open={confirmFinish} onClose={() => setConfirmFinish(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Submit this paper?</DialogTitle>
        <DialogContent>
          <Typography>
            You have answered {answeredCount} of {totalQ} questions.
            {answeredCount < totalQ && (
              <Box component="span" sx={{ color: 'pb.warning', fontWeight: 700 }}>
                {' '}({totalQ - answeredCount} unanswered)
              </Box>
            )} Are you sure you want to submit?
          </Typography>
          {flaggedSet.size > 0 && (
            <Typography variant="body2" sx={{ mt: 1.5, color: 'text.secondary' }}>
              {flaggedSet.size} flagged for another look. Flags are not answers: a flagged
              question you left blank scores zero.
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setConfirmFinish(false)}>Keep going</Button>
          <Button
            variant="contained"
            color="ink"
            onClick={handleFinish}
            disabled={finishing}
            startIcon={finishing ? <CircularProgress aria-hidden size={16} color="inherit" /> : undefined}
          >
            {finishing ? 'Submitting…' : 'Yes, submit'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Time Up Dialog */}
      {timeUpDialogView}
    </Box>
  );
};
