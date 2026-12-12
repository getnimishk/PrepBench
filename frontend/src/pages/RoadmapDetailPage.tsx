// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useLocation, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Switch, Tab, Table,
  TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import {
  getRoadmap, getRoadmapSchedule, restoreRoadmap, setRoadmapPlanDates, updateRoadmapResource, updateTopicProgress,
} from '../services/api';
import type { Scope } from '../services/scope';
import {
  RoadmapDetail, RoadmapResource, RoadmapResourcePurpose, RoadmapSchedule, RoadmapTopic, RoadmapTopicStatus,
} from '../types/roadmap';
import { RoadmapOwnerNotice } from '../components/roadmap/RoadmapOwnerNotice';
import { usePreparation } from '../context/PreparationContext';
import { RoadmapTableView, type StatusFilter } from '../components/roadmap/RoadmapTableView';
import { nextRoadmapTopic } from '../services/roadmapNext';
import { RoadmapJourneyView } from '../components/roadmap/RoadmapJourneyView';
import { RoadmapGanttView } from '../components/roadmap/RoadmapGanttView';
import { formatPercentage } from '../components/roadmap/progressDisplay';
import { apiErrorMessage, loadFailed } from '../services/apiError';
import { LoadingState } from '../components/common/States';
import {
  Bar, BigFigure, Detail, Eyebrow, Grid, PageHead, Panel, PanelHead, Pill, Row, Section,
} from '../components/ui/primitives';
import { classifyResource } from '../utils/resourceClassification';
import { RoadmapCurriculumTools } from '../components/roadmap/RoadmapCurriculumTools';
import { MONO_STACK } from '../theme/tokens';
import { usePrepLink } from '../context/usePrepLink';

/** What a tab shows. 'resources' is the single-sheet view's one tab holding every reference table. */
type TabKind = 'syllabus' | 'tracker' | 'resource' | 'journey' | 'gantt' | 'resources';

interface TabSpec {
  /** Stable across reloads: 'sheet:<index>', 'resource:<id>' (not in the layout), 'view:journey', 'view:schedule', ... */
  key: string;
  label: string;
  kind: TabKind;
  resource?: RoadmapResource;
  /** Further sheets of the same kind whose rows were merged into this one. */
  alsoFrom?: string[];
}

/**
 * The page's tabs. One roadmap sheet or none: exactly the original views. More
 * than one: a tab per sheet in workbook order, then the app's own views (Phase
 * overview only when no tracker sheet already shows the journey, then Schedule).
 * Several syllabus (or tracker) sheets have already been merged into one set of
 * topics, so they share the first one's tab. Resources missing from the layout
 * follow the layout's tabs, in (order_index, id) order.
 */
function buildTabs(roadmap: RoadmapDetail): TabSpec[] {
  const { sheets, resources } = roadmap;
  if (sheets.length <= 1) {
    const single: TabSpec[] = [
      { key: 'view:table', label: 'Syllabus', kind: 'syllabus' },
      { key: 'view:journey', label: 'Phase overview', kind: 'journey' },
      { key: 'view:schedule', label: 'Schedule', kind: 'gantt' },
    ];
    if (resources.length > 0) {
      single.push({ key: 'view:resources', label: `Reference tables (${resources.length})`, kind: 'resources' });
    }
    return single;
  }

  const tabs: TabSpec[] = [];
  const byKind = new Map<'syllabus' | 'tracker', TabSpec>();
  sheets.forEach((sheet, index) => {
    if (sheet.kind === 'resource') {
      const resource = resources.find((r) => r.id === sheet.resource_id);
      if (resource) tabs.push({ key: `sheet:${index}`, label: sheet.name, kind: 'resource', resource });
      return;
    }
    const first = byKind.get(sheet.kind);
    if (first) {
      first.alsoFrom = [...(first.alsoFrom ?? []), sheet.name];
      return;
    }
    const tab: TabSpec = { key: `sheet:${index}`, label: sheet.name, kind: sheet.kind };
    byKind.set(sheet.kind, tab);
    tabs.push(tab);
  });
  // A resource the stored layout doesn't mention (an older roadmap, or a layout
  // that fell behind) still gets a tab, after the layout's own, so its link opens.
  const listed = new Set(sheets.flatMap((s) => (s.kind === 'resource' && s.resource_id != null ? [s.resource_id] : [])));
  resources
    .filter((r) => !listed.has(r.id))
    .sort((a, b) => a.order_index - b.order_index || a.id - b.id)
    .forEach((resource) => tabs.push({ key: `resource:${resource.id}`, label: resource.title, kind: 'resource', resource }));
  if (!byKind.has('tracker')) tabs.push({ key: 'view:journey', label: 'Phase overview', kind: 'journey' });
  tabs.push({ key: 'view:schedule', label: 'Schedule', kind: 'gantt' });
  return tabs;
}

interface ResourceTableProps {
  resource: RoadmapResource;
  busy: boolean;
  onPurposeChange: (resource: RoadmapResource, purpose: RoadmapResourcePurpose) => void;
}

const ResourceTable: React.FC<ResourceTableProps> = ({ resource, busy, onPurposeChange }) => {
  const classification = classifyResource(resource.title, resource.purpose);
  const isReference = resource.purpose === 'reference';

  return (
    <Section>
      <Panel component="section" aria-labelledby={`resource-${resource.id}`}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px 16px', mb: '12px' }}>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <Eyebrow>{isReference ? 'Reference Material · Available in Study Library' : 'Planning Sheet · Roadmaps Only'}</Eyebrow>
              <Pill tone={classification.tone}>{classification.label}</Pill>
            </Box>
            <Typography variant="h5" component="h2" id={`resource-${resource.id}`} sx={{ mt: '4px' }}>
              {resource.title}
            </Typography>
            <Detail sx={{ mt: '4px' }}>
              {isReference
                ? 'Reference material for learning and conceptual review. Available directly in the Study Library.'
                : 'Planning sheet containing tracking fields, hours, or schedule information. Managed in Roadmaps.'}
            </Detail>
          </Box>
          {/* On for a reference sheet, off for a plan sheet; the Study Library lists the former. */}
          <FormControlLabel
            sx={{ mr: 0, '& .MuiFormControlLabel-label': { fontSize: (t) => t.typography.pxToRem(13) } }}
            control={(
              <Switch
                size="small"
                checked={isReference}
                disabled={busy}
                onChange={(e) => onPurposeChange(resource, e.target.checked ? 'reference' : 'plan')}
              />
            )}
            label="Show in Study Library"
          />
        </Box>
        {/* Scrolls sideways on a phone, so it must be reachable from the keyboard. */}
        <TableContainer sx={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label={`${resource.title} table`}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {resource.columns.map((column) => <TableCell key={column}>{column}</TableCell>)}
              </TableRow>
            </TableHead>
            <TableBody>
              {resource.rows.map((row, index) => (
                <TableRow key={index}>
                  {row.map((cell, cellIndex) => (
                    <TableCell
                      key={cellIndex}
                      sx={cellIndex > 0
                        ? { fontFamily: MONO_STACK, fontSize: (t) => t.typography.pxToRem(11), color: 'text.secondary' }
                        : { fontWeight: 700 }}
                    >
                      {cell}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Panel>
    </Section>
  );
};

const hours = (h: number) => (Number.isInteger(h) ? `${h}h` : `${h.toFixed(1)}h`);

/** The roadmap as one preparation sees it, and that preparation's schedule -- none
 *  when it has no enrolment here (nothing to schedule). */
async function readRoadmap(id: number, subjectId: Scope): Promise<[RoadmapDetail, RoadmapSchedule | null]> {
  const detail = await getRoadmap(id, subjectId);
  const schedule = detail.enrolment_id != null
    ? await getRoadmapSchedule(id, detail.enrolment_id, subjectId)
    : null;
  return [detail, schedule];
}

/**
 * One roadmap: the prototype's syllabus, with its phase overview, the schedule
 * and the reference tables as tabs of the same page.
 *
 * The four panels at the top are the prototype's -- progress, phases, effort,
 * weekly budget. They replaced a single line and bar that had in turn replaced
 * three KPI cards reading 0%, 0% and an em dash on an unstarted roadmap. What
 * made those cards wrong is kept out of these: a figure that cannot be computed
 * says why ("Not set", "Some topics have no estimate") rather than showing a
 * zero, and the progress is "marked done", the learner's own record, not a
 * measurement.
 */
export const RoadmapDetailPage: React.FC = () => {
  const prepLink = usePrepLink();
  const { roadmapId } = useParams<{ roadmapId: string }>();
  const id = roadmapId ? parseInt(roadmapId, 10) : 0;
  // The page shows the roadmap as the preparation picked in the header sees it: its
  // progress and schedule are that preparation's enrolment (Domains, phase B).
  const { scope } = usePreparation();

  const [roadmap, setRoadmap] = useState<RoadmapDetail | null>(null);
  const [schedule, setSchedule] = useState<RoadmapSchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  // A key, not a position: tabs come from the workbook and are rebuilt on every refresh.
  const [tabKey, setTabKey] = useState<string | null>(null);
  const [busyTopicId, setBusyTopicId] = useState<number | null>(null);
  const [phaseFilter, setPhaseFilter] = useState<'all' | number>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  // A set, not one id: with several tables on a page, a second switch changed while
  // the first is still saving must not clear the first one's "busy".
  const [busyResourceIds, setBusyResourceIds] = useState<ReadonlySet<number>>(new Set());

  // /roadmaps/:id?resource=<id> opens that sheet. An id that is not one of this
  // roadmap's falls back to the default tab, silently.
  const [searchParams] = useSearchParams();
  const linkedResourceId = Number(searchParams.get('resource')) || null;
  const scrolledTo = useRef<number | null>(null);

  const [notesTopic, setNotesTopic] = useState<RoadmapTopic | null>(null);
  const [notesDraft, setNotesDraft] = useState('');

  // "Plan saved." from the editor, shown once on arrival.
  const location = useLocation();
  const [notice, setNotice] = useState<string | null>(
    (location.state as { notice?: string } | null)?.notice ?? null,
  );

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [weeklyHours, setWeeklyHours] = useState('');

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setFetchError(null);
    readRoadmap(id, scope)
      .then(([detail, sched]) => {
        setRoadmap(detail);
        setSchedule(sched);
        setStartDate(detail.start_date || '');
        setWeeklyHours(detail.weekly_hours_budget ? String(detail.weekly_hours_budget) : '');
      })
      .catch((err) => {
        console.error(err);
        setFetchError(loadFailed('Could not load this roadmap', err));
      })
      .finally(() => setLoading(false));
  }, [id, scope]);

  useEffect(() => {
    load();
  }, [load]);

  // A new link starts from its own tab, not from wherever the last one left off.
  useEffect(() => {
    setTabKey(null);
    scrolledTo.current = null;
  }, [linkedResourceId]);

  // Single-sheet roadmaps keep every reference table on one tab, so the link
  // scrolls to its table. (A multi-sheet roadmap's tab is the target itself.)
  // Once per link: a status change refreshes the roadmap and must not re-scroll.
  useEffect(() => {
    if (loading || !roadmap || linkedResourceId === null || tabKey !== null) return;
    if (roadmap.sheets.length > 1 || scrolledTo.current === linkedResourceId) return;
    if (!roadmap.resources.some((r) => r.id === linkedResourceId)) return;
    scrolledTo.current = linkedResourceId;
    document.getElementById(`resource-${linkedResourceId}`)?.scrollIntoView?.({ block: 'start' });
  }, [loading, roadmap, linkedResourceId, tabKey]);

  const refreshQuietly = async () => {
    // Re-fetch without flipping the page back into its loading state -- a
    // status change shouldn't blank the table the user is working in.
    try {
      const [detail, sched] = await readRoadmap(id, scope);
      setRoadmap(detail);
      setSchedule(sched);
    } catch (err) {
      console.error(err);
    }
  };

  // Progress is written to the picked preparation's active enrolment, and only there.
  const enrolmentId = roadmap?.status_here === 'active' ? roadmap.enrolment_id ?? null : null;

  const handleStatusChange = async (topic: RoadmapTopic, status: RoadmapTopicStatus) => {
    if (enrolmentId == null) return;
    setBusyTopicId(topic.id);
    setActionError(null);
    try {
      await updateTopicProgress(id, enrolmentId, topic.id, { status }, scope);
      await refreshQuietly();
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Failed to update this topic.'));
    } finally {
      setBusyTopicId(null);
    }
  };

  const restore = async () => {
    setRestoring(true);
    setActionError(null);
    try {
      await restoreRoadmap(id, scope);
      load();
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Could not restore this roadmap.'));
    } finally {
      setRestoring(false);
    }
  };

  const handlePurposeChange = async (resource: RoadmapResource, purpose: RoadmapResourcePurpose) => {
    setBusyResourceIds((ids) => new Set(ids).add(resource.id));
    setActionError(null);
    try {
      const updated = await updateRoadmapResource(id, resource.id, purpose, scope);
      setRoadmap((current) => current && {
        ...current,
        resources: current.resources.map((r) => (r.id === updated.id ? { ...r, purpose: updated.purpose, enrolment_id: updated.enrolment_id } : r)),
      });
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Failed to change where this sheet is shown.'));
    } finally {
      setBusyResourceIds((ids) => {
        const next = new Set(ids);
        next.delete(resource.id);
        return next;
      });
    }
  };

  const handleSaveNotes = async () => {
    if (!notesTopic || enrolmentId == null) return;
    setActionError(null);
    try {
      await updateTopicProgress(id, enrolmentId, notesTopic.id, { evidence_notes: notesDraft || null }, scope);
      setNotesTopic(null);
      await refreshQuietly();
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Failed to save notes.'));
    }
  };

  const handleSaveSchedule = async () => {
    if (enrolmentId == null) return;
    setActionError(null);
    try {
      await setRoadmapPlanDates(id, enrolmentId, {
        start_date: startDate || null,
        weekly_hours_budget: weeklyHours ? Number(weeklyHours) : null,
      }, scope);
      setScheduleOpen(false);
      await refreshQuietly();
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Failed to update the schedule.'));
    }
  };

  if (!id) return <Alert severity="error">Invalid roadmap id.</Alert>;
  if (loading) return <LoadingState label="Loading this roadmap…" />;

  if (fetchError) {
    return (
      <Alert severity="error" action={<Button color="inherit" size="small" onClick={load}>Retry</Button>}>
        {fetchError}
      </Alert>
    );
  }

  if (!roadmap) return <Alert severity="error">Roadmap #{id} not found.</Alert>;

  const p = roadmap.progress;
  const pct = p.completion_percentage;
  const phaseCount = roadmap.phases.length;
  const phasesWithTopics = roadmap.phases.filter((ph) => ph.topics.length > 0).length;
  const totalHours = p.total_estimated_hours;
  const tabs = buildTabs(roadmap);
  const linkedTab = linkedResourceId === null ? undefined : (
    tabs.find((t) => t.kind === 'resource' && t.resource?.id === linkedResourceId)
    ?? (roadmap.resources.some((r) => r.id === linkedResourceId)
      ? tabs.find((t) => t.kind === 'resources') : undefined)
  );
  const activeTab = tabs.find((t) => t.key === tabKey) ?? linkedTab ?? tabs[0];
  const multiSheet = roadmap.sheets.length > 1;
  const journeyKey = tabs.find((t) => t.kind === 'tracker' || t.kind === 'journey')?.key ?? 'view:journey';
  const syllabusKey = tabs.find((t) => t.kind === 'syllabus')?.key;
  const perTopic = totalHours != null && p.total_topics > 0 ? totalHours / p.total_topics : null;
  // Resume an active topic first; otherwise choose the first topic not completed or skipped.
  const nextPick = nextRoadmapTopic(roadmap.phases);
  const nextTopic = nextPick?.topic ?? null;
  const hasTopics = roadmap.phases.some((ph) => ph.topics.length > 0);

  return (
    <Box>
      {actionError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setActionError(null)}>{actionError}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice(null)}>{notice}</Alert>}

      <PageHead
        eyebrow="Planning Workspace · Roadmap"
        title={roadmap.title}
        sub={`${roadmap.source_filename ?? 'Built here'} · every topic carries a learning objective and a success criterion, which is what marks it complete.`}
        actions={(
          <>
            <Button variant="outlined" component={RouterLink} to={prepLink('/roadmaps')}>← All roadmaps</Button>
            {roadmap.linked_pack_id && (
              <Button
                variant="outlined"
                component={RouterLink}
                to={prepLink(`/learn/guides/${roadmap.linked_pack_id}`)}
              >
                Study guide ({roadmap.linked_pack_title || 'Full Guide'})
              </Button>
            )}
            <Button variant="outlined" component={RouterLink} to={prepLink('/learn')}>Study Library →</Button>
            <Button variant="outlined" onClick={() => setTabKey(journeyKey)}>Phase overview</Button>
            <Button variant="outlined" component={RouterLink} to={prepLink(`/roadmaps/${id}/edit`)}>Edit plan</Button>
            {!multiSheet && roadmap.resources.length > 0 && (
              <Button variant="outlined" onClick={() => setTabKey('view:resources')}>
                Reference tables ({roadmap.resources.length})
              </Button>
            )}
          </>
        )}
      />

      {roadmap.retired_at && (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          action={(
            <Button color="inherit" size="small" onClick={() => void restore()} disabled={restoring}>
              {restoring ? 'Restoring…' : 'Restore'}
            </Button>
          )}
        >
          This roadmap is retired: hidden from your roadmaps and read-only. Everything on it is kept, and
          restoring it brings it back.
        </Alert>
      )}
      <RoadmapOwnerNotice roadmap={roadmap} onChanged={load} />

      <Section>
        <Panel component="section" aria-labelledby="roadmap-next-step">
          <Box sx={{ display: 'flex', alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
            <Box sx={{ minWidth: 0, flex: '1 1 320px' }}>
              <Eyebrow component="h2" id="roadmap-next-step">Your learning path</Eyebrow>
              {nextTopic ? (
                <>
                  <Typography variant="h5" component="h3" sx={{ mt: '4px' }}>{nextTopic.title}</Typography>
                  <Detail sx={{ mt: '4px' }}>
                    {nextPick?.phase.name ?? 'Next topic'}
                    {' · '}
                    {nextTopic.status === 'in_progress' ? 'Resume where you left off' : 'Recommended next topic'}
                    {nextTopic.estimated_hours != null ? ` · ${nextTopic.estimated_hours}h estimated` : ''}
                  </Detail>
                  {nextTopic.learning_objective && (
                    <Typography variant="body2" sx={{ mt: '8px', color: 'text.secondary' }}>
                      {nextTopic.learning_objective}
                    </Typography>
                  )}
                </>
              ) : !hasTopics ? (
                // Nothing to learn yet is not the same as everything learnt.
                <>
                  <Typography variant="h5" component="h3" sx={{ mt: '4px' }}>No topics yet</Typography>
                  <Detail sx={{ mt: '4px' }}>Add topics to this roadmap to get a recommended next step.</Detail>
                </>
              ) : (
                <>
                  <Typography variant="h5" component="h3" sx={{ mt: '4px' }}>Roadmap topics complete</Typography>
                  <Detail sx={{ mt: '4px' }}>Every topic is completed or skipped. Review your evidence, revisit anything due for a recheck, or update the plan.</Detail>
                </>
              )}
            </Box>
            {nextTopic ? (
              <Button
                variant="contained"
                color="ink"
                size="large"
                component={RouterLink}
                to={prepLink(`/roadmaps/${id}/topics/${nextTopic.id}`)}
                sx={{ flexShrink: 0, minHeight: 44 }}
              >
                {nextTopic.status === 'in_progress' ? 'Resume learning' : 'Start next topic'} →
              </Button>
            ) : (
              <Button variant="outlined" component={RouterLink} to={prepLink(`/roadmaps/${id}/edit`)} sx={{ minHeight: 44 }}>
                {hasTopics ? 'Review roadmap' : 'Add topics'}
              </Button>
            )}
          </Box>
        </Panel>
      </Section>

      <Section>
        <Grid columns={4}>
          <Panel>
            <Eyebrow>Progress</Eyebrow>
            <BigFigure size={26}>{p.completed_count} / {p.total_topics}</BigFigure>
            {/* An empty bar would read as "0% done"; with nothing to measure, none. */}
            {pct !== null && (
              <Bar
                value={pct}
                label={`${formatPercentage(pct)} of the topics marked done`}
                color={pct >= 100 ? 'success' : 'primary'}
                sx={{ mt: '9px' }}
              />
            )}
            <Detail sx={{ mt: '7px' }}>
              {pct !== null ? `${formatPercentage(pct)} marked done` : 'No topics to count'}
              {p.in_progress_count > 0 ? ` · ${p.in_progress_count} in progress` : ''}
            </Detail>
          </Panel>
          <Panel>
            <Eyebrow>Phases</Eyebrow>
            <BigFigure size={26}>{phaseCount}</BigFigure>
            <Detail>{phasesWithTopics === phaseCount ? 'every one with topics' : `${phasesWithTopics} with topics`}</Detail>
          </Panel>
          <Panel>
            <Eyebrow>Estimated effort</Eyebrow>
            <BigFigure size={26}>{totalHours != null ? hours(totalHours) : '—'}</BigFigure>
            <Detail>
              {perTopic != null
                ? `${perTopic.toFixed(1)}h per topic average`
                // Null means at least one topic has no estimate, so a total would
                // measure only part of the roadmap. Said, not omitted.
                : 'Some topics have no hours estimate'}
            </Detail>
          </Panel>
          <Panel>
            <Eyebrow>Weekly budget</Eyebrow>
            <BigFigure size={26}>{roadmap.weekly_hours_budget ? `${roadmap.weekly_hours_budget}h` : 'Not set'}</BigFigure>
            <Detail>
              {schedule?.projected_end_date
                ? `on track to finish ${schedule.projected_end_date}`
                : roadmap.weekly_hours_budget
                  ? 'add a start date to project a finish date'
                  : 'set one to project a finish date'}
            </Detail>
            {enrolmentId != null && (
              <Button variant="outlined" sx={{ mt: '9px' }} onClick={() => setScheduleOpen(true)}>
                {roadmap.weekly_hours_budget ? 'Change budget' : 'Set budget'}
              </Button>
            )}
          </Panel>
        </Grid>
      </Section>

      <Tabs
        value={activeTab.key}
        onChange={(_, value) => setTabKey(value)}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        aria-label="Roadmap views"
        sx={{ mt: '22px', borderBottom: 1, borderColor: 'divider' }}
      >
        {tabs.map((t) => <Tab key={t.key} label={t.label} value={t.key} />)}
      </Tabs>

      {activeTab.alsoFrom && activeTab.alsoFrom.length > 0 && (
        <Detail sx={{ mt: '12px' }}>Also includes topics from: {activeTab.alsoFrom.join(', ')}</Detail>
      )}

      {activeTab.kind === 'syllabus' && (
        <RoadmapTableView
          roadmapId={id}
          phases={roadmap.phases}
          onStatusChange={handleStatusChange}
          busyTopicId={busyTopicId}
          readOnly={enrolmentId == null}
          onOpenNotes={(topic) => {
            setNotesTopic(topic);
            setNotesDraft(topic.evidence_notes || '');
          }}
          phaseFilter={phaseFilter}
          onPhaseFilterChange={setPhaseFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
        />
      )}

      {(activeTab.kind === 'journey' || activeTab.kind === 'tracker') && (
        <RoadmapJourneyView
          roadmapId={id}
          phases={roadmap.phases}
          onOpenPhase={(phaseId) => {
            setPhaseFilter(phaseId);
            setStatusFilter('all');
            if (syllabusKey) setTabKey(syllabusKey);
          }}
        />
      )}

      {activeTab.kind === 'gantt' && schedule && (
        <RoadmapGanttView schedule={schedule} onConfigureSchedule={() => setScheduleOpen(true)} />
      )}
      {activeTab.kind === 'gantt' && !schedule && (
        <Section>
          <Detail>
            {scope == null
              ? 'A schedule belongs to a preparation. Pick one in the header to see its schedule for this roadmap.'
              : 'Not started here yet, so there is no schedule. Start it here to plan dates and a weekly budget.'}
          </Detail>
        </Section>
      )}

      {activeTab.kind === 'resource' && activeTab.resource && (
        <ResourceTable
          resource={activeTab.resource}
          busy={busyResourceIds.has(activeTab.resource.id)}
          onPurposeChange={handlePurposeChange}
        />
      )}

      {activeTab.kind === 'resources' && (
        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
          {roadmap.resources.map((resource) => (
            <ResourceTable
              key={resource.id}
              resource={resource}
              busy={busyResourceIds.has(resource.id)}
              onPurposeChange={handlePurposeChange}
            />
          ))}
        </Box>
      )}

      {(roadmap.retired_topics?.length ?? 0) > 0 && (
        <Section>
          <Panel component="section" aria-labelledby="retired-topics-title">
            <PanelHead title="Retired topics" titleId="retired-topics-title">
              <Detail>Out of progress and the schedule. Everything they hold is kept.</Detail>
            </PanelHead>
            {roadmap.retired_topics!.map((t) => (
              <Row
                key={t.id}
                title={t.title}
                action={(
                  <Button variant="outlined" size="small" component={RouterLink} to={prepLink(`/roadmaps/${id}/topics/${t.id}`)}
                    aria-label={`Open ${t.title} to restore it`}>
                    Open
                  </Button>
                )}
              />
            ))}
          </Panel>
        </Section>
      )}

      <Section>
        <RoadmapCurriculumTools roadmap={roadmap} subjectId={scope} onChanged={load} />
      </Section>

      <Dialog open={!!notesTopic} onClose={() => setNotesTopic(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Evidence & notes</DialogTitle>
        <DialogContent>
          <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
            {notesTopic?.title}
          </Typography>
          {notesTopic?.success_criteria && (
            <Alert severity="info" sx={{ mb: 2 }}>
              <strong>Success criteria:</strong> {notesTopic.success_criteria}
            </Alert>
          )}
          <TextField
            autoFocus fullWidth multiline minRows={4}
            label="What did you build or learn?"
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setNotesTopic(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveNotes}>Save</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={scheduleOpen} onClose={() => setScheduleOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Schedule settings</DialogTitle>
        <DialogContent>
          <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
            The timeline is projected from your estimated hours and how much you study each week —
            both are needed to draw it.
          </Typography>
          <TextField
            fullWidth type="date" label="Start date" sx={{ mb: 2 }}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            slotProps={{
              inputLabel: { shrink: true }
            }}
          />
          <TextField
            fullWidth type="number" label="Study hours per week"
            value={weeklyHours}
            onChange={(e) => setWeeklyHours(e.target.value)}
            slotProps={{
              htmlInput: { min: 1, step: 1 }
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setScheduleOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveSchedule}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
