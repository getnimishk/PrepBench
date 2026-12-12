// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Link, TextField, Typography } from '@mui/material';
import {
  getContentPack, getEvidence, getRoadmap, getTopicDemonstrations, restoreRoadmapTopic, retireRoadmapTopic,
  updateTopicProgress,
} from '../services/api';
import { usePreparation } from '../context/PreparationContext';
import { apiErrorMessage, loadFailed } from '../services/apiError';
import { roadmapOwner } from '../services/scope';
import { evidenceForTopic, topicLinks } from '../services/curriculumLinks';
import { guideChapterPath } from '../services/topicContext';
import { ASSESSED_BY_LABEL, LEVEL, shortDate as evidenceDate, titleOf } from '../services/portfolio';
import type { ContentPackDetail } from '../types/contentPack';
import type { EvidenceItem } from '../types/portfolio';
import type {
  RoadmapDetail, RoadmapTopic, RoadmapTopicStatus, TopicDemonstration,
} from '../types/roadmap';
import { nextRoadmapTopic } from '../services/roadmapNext';
import { RoadmapOwnerNotice } from '../components/roadmap/RoadmapOwnerNotice';
import { LoadingState } from '../components/common/States';
import {
  Actions, Bar, Detail, Eyebrow, Good, Grid, Metric, MetricRow, Note, PageHead, Panel, Pill, Row, Section, Sub,
} from '../components/ui/primitives';
import { usePrepLink } from '../context/usePrepLink';

/**
 * One roadmap topic: what to learn, the bar for having learnt it, and the
 * evidence so far.
 *
 * There is no "Mark complete" button, and that is the point of the page. The
 * prototype drew one; plan section 11 rules it out -- completion is earned by
 * demonstrating the topic against its success criterion, which is the one
 * primary action here. The status row offers only the states that claim
 * nothing: not started, in progress, and skipped for material you already know.
 */

const STATUS_LABEL: Record<RoadmapTopicStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
  skipped: 'Skipped',
};

const GRADE_LABEL: Record<string, string> = {
  yes: 'Yes, unprompted',
  partial: 'Partially',
  not_yet: 'Not yet',
};

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export const RoadmapTopicPage: React.FC = () => {
  const prepLink = usePrepLink();
  const { roadmapId, topicId } = useParams<{ roadmapId: string; topicId: string }>();
  const rid = Number(roadmapId);
  const tid = Number(topicId);
  const navigate = useNavigate();
  // The topic as the picked preparation sees it: its status, notes and demonstrations
  // are that preparation's enrolment (Domains, phase B).
  const { scope, active } = usePreparation();

  const [roadmap, setRoadmap] = useState<RoadmapDetail | null>(null);
  const [history, setHistory] = useState<TopicDemonstration[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  const [busyStatus, setBusyStatus] = useState(false);
  const [busyRetire, setBusyRetire] = useState(false);
  // The roadmap's linked pack at the version its preparation pins, for the topic's scenarios.
  const [pack, setPack] = useState<ContentPackDetail | null>(null);
  // The roadmap's own preparation's Evidence; null until read, 'failed' when it could not be.
  const [evidence, setEvidence] = useState<EvidenceItem[] | null | 'failed'>(null);

  const load = useCallback(async () => {
    try {
      const detail = await getRoadmap(rid, scope);
      // No enrolment here: nothing demonstrated here either.
      const demos = detail.enrolment_id != null
        ? await getTopicDemonstrations(rid, detail.enrolment_id, tid, scope)
        : [];
      setRoadmap(detail);
      setHistory(demos);
      setLoadError(null);
    } catch (err) {
      setLoadError(loadFailed('Could not load this topic', err));
    }
  }, [rid, tid, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  // Flattened in order, so previous/next follow the syllabus across phases.
  const ordered = useMemo(
    () => (roadmap ? roadmap.phases.flatMap((ph) => ph.topics.map((t) => ({ topic: t, phase: ph }))) : []),
    [roadmap],
  );
  const index = ordered.findIndex((x) => x.topic.id === tid);
  const current = index >= 0 ? ordered[index] : null;
  const topic: RoadmapTopic | null = current?.topic ?? null;

  const packId = roadmap?.linked_pack_id ?? null;
  const packVersion = roadmap?.linked_pack_version ?? undefined;
  useEffect(() => {
    let live = true;
    setPack(null);
    if (packId) {
      getContentPack(packId, packVersion).then((p) => { if (live) setPack(p); }).catch(() => { if (live) setPack(null); });
    }
    return () => { live = false; };
  }, [packId, packVersion]);

  // Evidence is read for the picked preparation, and only when the roadmap is its own
  // (associated with it) -- never another's, and none with no preparation. Read-only: it
  // never changes the topic's status.
  const links = useMemo(() => topicLinks(topic?.mapped_chapters, pack), [topic?.mapped_chapters, pack]);
  const ownerId = roadmap ? roadmapOwner(scope, roadmap) : undefined;
  // Progress is written only to the picked preparation's active enrolment.
  const enrolmentId = roadmap?.status_here === 'active' ? roadmap.enrolment_id ?? null : null;
  const linkedPack = links.packId;
  useEffect(() => {
    let live = true;
    setEvidence(null);
    if (ownerId != null && linkedPack) {
      getEvidence(ownerId).then((r) => { if (live) setEvidence(r.items); }).catch(() => { if (live) setEvidence('failed'); });
    }
    return () => { live = false; };
  }, [ownerId, linkedPack]);

  const topicEvidence = useMemo(
    () => (Array.isArray(evidence) ? evidenceForTopic(evidence, links) : []),
    [evidence, links],
  );

  useEffect(() => {
    if (topic) setNotes(topic.evidence_notes ?? '');
    // Re-seed only when the topic itself changes, not on every refetch, so an
    // unsaved note is not overwritten by a status change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic?.id]);

  const setStatus = async (status: RoadmapTopicStatus) => {
    if (!topic || enrolmentId == null) return;
    setBusyStatus(true);
    setActionError(null);
    try {
      await updateTopicProgress(rid, enrolmentId, topic.id, { status }, scope);
      await load();
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Could not change the status. Nothing was changed.'));
    } finally {
      setBusyStatus(false);
    }
  };

  // Retiring takes the topic out of progress, schedules and "next topic" for every
  // preparation using the roadmap, and keeps everything it holds (Domains spec §6.6).
  const setRetired = async (retire: boolean) => {
    setBusyRetire(true);
    setActionError(null);
    try {
      await (retire ? retireRoadmapTopic : restoreRoadmapTopic)(rid, tid, scope);
      await load();
    } catch (err) {
      setActionError(apiErrorMessage(err, retire ? 'Could not retire this topic.' : 'Could not restore this topic.'));
    } finally {
      setBusyRetire(false);
    }
  };

  const saveNotes = async () => {
    if (!topic || enrolmentId == null) return;
    setSavingNotes(true);
    setNotesSaved(false);
    setActionError(null);
    try {
      await updateTopicProgress(rid, enrolmentId, topic.id, { evidence_notes: notes.trim() || null }, scope);
      await load();
      setNotesSaved(true);
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Could not save your notes. Nothing was saved.'));
    } finally {
      setSavingNotes(false);
    }
  };

  if (loadError) {
    return <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load()}>Retry</Button>}>{loadError}</Alert>;
  }
  if (!roadmap) {
    return <LoadingState label="Loading this topic…" />;
  }
  const retired = !topic ? roadmap.retired_topics?.find((t) => t.id === tid) ?? null : null;
  if (retired) {
    return (
      <Box>
        <PageHead eyebrow={`Retired topic · ${roadmap.title}`} title={retired.title} />
        {actionError && <Alert severity="error" sx={{ mb: 2 }}>{actionError}</Alert>}
        <Panel component="section" aria-labelledby="retired-topic">
          <Eyebrow component="h2" id="retired-topic">Retired</Eyebrow>
          <Note>
            This topic is out of progress, schedules and the next-topic suggestion for every preparation using
            this roadmap. Its progress, demonstrations and guide sections are kept; restoring it brings them back.
          </Note>
          <Actions>
            <Button variant="contained" onClick={() => void setRetired(false)} disabled={busyRetire}>
              {busyRetire ? 'Restoring…' : 'Restore topic'}
            </Button>
            <Button variant="outlined" component={RouterLink} to={prepLink(`/roadmaps/${rid}`)}>Back to the roadmap</Button>
          </Actions>
        </Panel>
      </Box>
    );
  }
  if (!topic || !current) {
    return (
      <Alert severity="warning">
        That topic is not part of {roadmap.title}.{' '}
        <Link component={RouterLink} to={prepLink(`/roadmaps/${rid}`)}>Back to the roadmap</Link>
      </Alert>
    );
  }

  const previous = index > 0 ? ordered[index - 1].topic : null;
  const next = index < ordered.length - 1 ? ordered[index + 1].topic : null;
  // Where the hero sends a finished topic: the roadmap's own next topic, so this
  // page and the roadmap's "Resume learning" never disagree.
  const afterThis = nextRoadmapTopic(roadmap.phases)?.topic ?? null;
  const latest = history[0] ?? null;
  const recheckDue = latest ? new Date(latest.next_recheck_at).getTime() <= Date.now() : false;
  const completed = topic.status === 'completed';
  // Completed with no demonstration behind it: set in an imported file, or by
  // the "mark complete" that existed before demonstrations were recorded. Shown
  // the same as an earned completion, it would claim evidence that is not there.
  const unevidenced = completed && history.length === 0;
  // The graded practice linked to this topic (scenario checks, lab stages), finished. It
  // changes what the page recommends, never the topic's status: only a demonstration does.
  const practised = topicEvidence.filter((i) => i.level !== 'activity' && (i.kind === 'scenario_check' || i.kind === 'lab_stage'));
  const misses = practised.filter((i) => i.correct === false);
  const rightCount = practised.filter((i) => i.correct === true).length;

  const started = topic.started_at ? shortDate(topic.started_at) : null;

  return (
    <Box>
      <Box
        component="nav"
        aria-label="Breadcrumb"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          mb: '8px',
          fontSize: (t) => t.typography.pxToRem(12),
          color: 'text.secondary',
          flexWrap: 'wrap',
        }}
      >
        <Link
          component={RouterLink}
          to={prepLink('/roadmaps')}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: '24px',
            color: 'inherit',
            textDecoration: 'none',
            '&:hover': { textDecoration: 'underline', color: 'text.primary' },
          }}
        >
          Roadmaps
        </Link>
        <Box component="span" aria-hidden sx={{ opacity: 0.5 }}>›</Box>
        <Link
          component={RouterLink}
          to={prepLink(`/roadmaps/${rid}`)}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: '24px',
            color: 'inherit',
            textDecoration: 'none',
            '&:hover': { textDecoration: 'underline', color: 'text.primary' },
          }}
        >
          {roadmap.title}
        </Link>
        <Box component="span" aria-hidden sx={{ opacity: 0.5 }}>›</Box>
        <Box component="span">{current.phase.name}</Box>
      </Box>

      <PageHead
        eyebrow={`Mastery Definition · ${current.phase.name}`}
        title={topic.title}
        sub="The topic defines what mastery means. Learning builds the model; unprompted demonstration proves you have achieved it."
        actions={(
          <>
            <Button variant="outlined" onClick={() => navigate(prepLink(`/roadmaps/${rid}`))}>← Back to syllabus</Button>
            <Button variant="outlined" component={RouterLink} to={prepLink('/learn')}>Study Library →</Button>
            {previous && (
              <Button variant="outlined" onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${previous.id}`))}>
                ← {previous.title.slice(0, 28)}
              </Button>
            )}
            {next && (
              <Button variant="outlined" onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${next.id}`))}>
                {next.title.slice(0, 28)} →
              </Button>
            )}
          </>
        )}
      />
      <Actions sx={{ mt: '-4px', mb: '6px' }}>
        <Pill tone={completed ? 'success' : topic.status === 'in_progress' ? 'accent' : 'neutral'}>{STATUS_LABEL[topic.status]}</Pill>
        <Detail component="span">
          Topic {index + 1} of {ordered.length} · {roadmap.title}
          {topic.estimated_hours != null && ` · ${topic.estimated_hours}h estimated`}
        </Detail>
      </Actions>

      <RoadmapOwnerNotice roadmap={roadmap} onChanged={() => void load()} />

      {actionError && <Alert severity="error" sx={{ mt: 2 }}>{actionError}</Alert>}

      <Section>
        <Panel component="section" aria-labelledby="recommended-next-step">
          <Eyebrow component="h2" id="recommended-next-step">Recommended next step</Eyebrow>
          {completed && !unevidenced ? (
            recheckDue ? (
              <>
                <Typography variant="h6" component="h3" sx={{ mt: '4px' }}>Refresh your mastery</Typography>
                <Sub sx={{ mt: '4px', mb: '12px' }}>Your recheck is due. Explain the concept again without looking it up before moving on.</Sub>
                <Button variant="contained" color="ink" onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${topic.id}/demonstrate`))} disabled={!topic.success_criteria}>Recheck mastery</Button>
              </>
            ) : afterThis ? (
              <>
                <Typography variant="h6" component="h3" sx={{ mt: '4px' }}>Continue to the next topic</Typography>
                <Sub sx={{ mt: '4px', mb: '12px' }}>You have demonstrated this topic. Continue with the next topic still to do on this roadmap.</Sub>
                <Button variant="contained" color="ink" onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${afterThis.id}`))}>Next: {afterThis.title}</Button>
              </>
            ) : (
              <>
                <Typography variant="h6" component="h3" sx={{ mt: '4px' }}>Roadmap topics complete</Typography>
                <Sub sx={{ mt: '4px', mb: '12px' }}>Every topic on this roadmap is completed or skipped. Review your evidence or revisit any topic whose recheck is due.</Sub>
                <Button variant="outlined" onClick={() => navigate(prepLink(`/roadmaps/${rid}`))}>Return to roadmap</Button>
              </>
            )
          ) : unevidenced ? (
            <>
              <Typography variant="h6" component="h3" sx={{ mt: '4px' }}>Confirm mastery before moving on</Typography>
              <Sub sx={{ mt: '4px', mb: '12px' }}>
                This topic is marked complete, but PrepBench has no demonstration recorded for it. Explain the success criterion now to establish evidence, or return to the roadmap and correct the status.
              </Sub>
              <Actions>
                <Button variant="contained" color="ink" onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${topic.id}/demonstrate`))} disabled={!topic.success_criteria}>Demonstrate mastery</Button>
                <Button variant="outlined" onClick={() => navigate(prepLink(`/roadmaps/${rid}`))}>Review roadmap</Button>
              </Actions>
            </>
          ) : practised.length > 0 ? (
            <>
              <Typography variant="h6" component="h3" sx={{ mt: '4px' }}>
                {misses.length > 0 ? 'Review what you missed, then demonstrate' : 'Demonstrate what you have practised'}
              </Typography>
              <Sub sx={{ mt: '4px', mb: misses.length > 0 ? '8px' : '12px' }}>
                You have finished {practised.length} practice {practised.length === 1 ? 'check' : 'checks'} linked to this
                topic{rightCount + misses.length > 0 ? `: ${rightCount} right${misses.length > 0 ? `, ${misses.length} not` : ''}` : ''}.
                Practice does not complete the topic; explaining the success criterion unprompted does.
              </Sub>
              {misses.length > 0 && (
                <Box component="ul" aria-label="Practice you missed" sx={{ m: '0 0 12px', pl: '20px' }}>
                  {misses.map((m) => (
                    <Box component="li" key={m.id} sx={{ py: '2px' }}>
                      <Link component={RouterLink} to={prepLink(m.href)}>{titleOf(m)}{m.demonstrates ? ` · ${m.demonstrates}` : ''}</Link>
                    </Box>
                  ))}
                </Box>
              )}
              <Actions>
                <Button variant="contained" color="ink" onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${topic.id}/demonstrate`))} disabled={!topic.success_criteria}>Demonstrate mastery</Button>
                {links.chapters.length > 0 && (
                  <Button variant="outlined" component={RouterLink} to={prepLink(guideChapterPath(links.packId!, links.chapters[0].id, { roadmapId: rid, topicId: topic.id }))}>
                    {misses.length > 0 ? 'Re-read the chapter' : 'Read the chapter again'}
                  </Button>
                )}
              </Actions>
            </>
          ) : links.chapters.length > 0 ? (
            <>
              <Typography variant="h6" component="h3" sx={{ mt: '4px' }}>{topic.status === 'in_progress' ? 'Continue learning this topic' : 'Start by learning the concept'}</Typography>
              <Sub sx={{ mt: '4px', mb: '12px' }}>Begin with the mapped Study Guide chapter, then use the linked practice and demonstrate the success criterion.</Sub>
              <Button variant="contained" color="ink" component={RouterLink} to={prepLink(guideChapterPath(links.packId!, links.chapters[0].id, { roadmapId: rid, topicId: topic.id }))}>Start learning</Button>
            </>
          ) : links.scenarios.length > 0 || links.experiments.length > 0 ? (
            <>
              <Typography variant="h6" component="h3" sx={{ mt: '4px' }}>Practise this topic</Typography>
              <Sub sx={{ mt: '4px', mb: '12px' }}>There is no mapped Study Guide chapter here yet. Start with the available practice material, then demonstrate the success criterion.</Sub>
              {links.scenarios.length > 0
                ? <Button variant="contained" color="ink" component={RouterLink} to={prepLink(`/scenarios/${links.packId}/${links.scenarios[0].id}`)}>Start practice</Button>
                : <Button variant="contained" color="ink" component={RouterLink} to={prepLink(links.experiments[0].href)}>Open lab</Button>}
            </>
          ) : (
            <>
              <Typography variant="h6" component="h3" sx={{ mt: '4px' }}>Define your learning path</Typography>
              <Sub sx={{ mt: '4px', mb: '12px' }}>No mapped chapter, scenario or lab is available for this topic yet. You can still use the success criterion to guide your study and demonstrate what you know.</Sub>
              <Button variant="contained" color="ink" onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${topic.id}/demonstrate`))} disabled={!topic.success_criteria}>Demonstrate mastery</Button>
            </>
          )}
        </Panel>
      </Section>

      <Section>
        <Grid columns={2} sx={{ alignItems: 'start' }}>
          <Panel component="section" aria-labelledby="topic-objective">
            <Eyebrow>Learning objective</Eyebrow>
            <Typography variant="h5" component="h2" id="topic-objective" sx={{ fontSize: (t) => t.typography.pxToRem(19), mt: '2px' }}>
              {topic.learning_objective || 'No objective recorded for this topic.'}
            </Typography>

            <Section>
              <Eyebrow>Success criterion</Eyebrow>
              {completed
                ? <Good sx={{ mt: '8px' }}>{topic.success_criteria || 'No success criterion recorded.'}</Good>
                : <Note sx={{ mt: '8px' }}>{topic.success_criteria || 'No success criterion recorded.'}</Note>}
              <Sub sx={{ mt: '12px', mb: 0 }}>
                This is the bar for completing the topic. Time spent is not the measure — meeting the
                criterion unprompted is.
              </Sub>
            </Section>

            {links.chapters.length > 0 ? (
              <Box component="section" aria-labelledby="topic-curriculum" sx={{ mt: '16px', pt: '14px', borderTop: '1px solid', borderColor: 'divider' }}>
                <Eyebrow component="h3" id="topic-curriculum">Study guide{links.chapters.length > 1 ? ' chapters' : ''}</Eyebrow>
                <Box component="ul" sx={{ listStyle: 'none', p: 0, m: '4px 0 0' }}>
                  {links.chapters.map((c) => (
                    <Box component="li" key={c.id} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', py: '4px' }}>
                      <Link component={RouterLink} to={prepLink(guideChapterPath(links.packId!, c.id, { roadmapId: rid, topicId: topic.id }))} sx={{ fontWeight: 600 }}>
                        Ch {c.number} · {c.title}
                      </Link>
                      {c.coverage && <Pill tone={c.coverage.toLowerCase() === 'full' ? 'success' : 'warning'}>{c.coverage} Coverage</Pill>}
                    </Box>
                  ))}
                </Box>
                {links.scenarios.length > 0 && (
                  <>
                    <Eyebrow component="h3" sx={{ mt: '12px' }}>Practise</Eyebrow>
                    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: '4px 0 0' }}>
                      {links.scenarios.map((sc) => (
                        <Box component="li" key={sc.id} sx={{ py: '4px' }}>
                          <Link component={RouterLink} to={prepLink(`/scenarios/${links.packId}/${sc.id}`)}>
                            Scenario {sc.number} · {sc.title}
                          </Link>
                        </Box>
                      ))}
                    </Box>
                  </>
                )}
                {links.experiments.length > 0 && (
                  <>
                    <Eyebrow component="h3" sx={{ mt: '12px' }}>Explore in lab</Eyebrow>
                    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: '4px 0 0' }}>
                      {links.experiments.map((e) => (
                        <Box component="li" key={e.slug} sx={{ py: '4px' }}>
                          <Link component={RouterLink} to={prepLink(e.href)}>{e.title}</Link>
                        </Box>
                      ))}
                    </Box>
                  </>
                )}
                <Actions sx={{ mt: '12px' }}>
                  <Button variant="outlined" component={RouterLink} to={prepLink(guideChapterPath(links.packId!, links.chapters[0].id, { roadmapId: rid, topicId: topic.id }))}>
                    Read Study Guide
                  </Button>
                  <Button variant="outlined" onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${topic.id}/guide`))}>
                    Notes & AI draft
                  </Button>
                  <Button
                    variant="outlined"
                    color="ink"
                    onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${topic.id}/demonstrate`))}
                    disabled={!topic.success_criteria}
                  >
                    Demonstrate mastery
                  </Button>
                </Actions>
              </Box>
            ) : (
              <Actions sx={{ mt: '16px' }}>
                <Button variant="outlined" onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${topic.id}/guide`))}>
                  Study guide
                </Button>
                <Button
                  variant="outlined"
                  color="ink"
                  onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${topic.id}/demonstrate`))}
                  disabled={!topic.success_criteria}
                >
                  Demonstrate mastery
                </Button>
              </Actions>
            )}
          </Panel>

          <Panel soft component="section" aria-labelledby="topic-status">
            <Eyebrow>Status</Eyebrow>
            <Typography variant="h5" component="h2" id="topic-status">{STATUS_LABEL[topic.status]}</Typography>

            {/* Only the states that claim nothing. Completion lives on the
                Demonstrate button, because it has to be earned. */}
            {!completed && (
              <Actions sx={{ mt: '12px' }}>
                {(['not_started', 'in_progress', 'skipped'] as RoadmapTopicStatus[]).map((s) => (
                  <Button
                    key={s}
                    variant={topic.status === s ? 'contained' : 'outlined'}
                    color={topic.status === s ? 'ink' : 'primary'}
                    aria-pressed={topic.status === s}
                    disabled={enrolmentId == null || busyStatus || topic.status === s}
                    onClick={() => { if (topic.status !== s) void setStatus(s); }}
                  >
                    {STATUS_LABEL[s]}
                  </Button>
                ))}
              </Actions>
            )}

            <MetricRow sx={{ mt: '16px' }}>
              <Metric value={`${topic.progress_percentage}%`} label="progress" />
              <Metric value={topic.estimated_hours != null ? `${topic.estimated_hours}h` : '—'} label="estimated" />
              <Metric value={started ?? '—'} label="started" />
            </MetricRow>
            <Bar value={topic.progress_percentage} label={`${topic.progress_percentage}% progress`} sx={{ mt: '12px' }} />

            {unevidenced && (
              <Note sx={{ mt: '14px' }}>
                Marked complete without a demonstration, in an imported file or before PrepBench recorded them.
                Nothing here shows the criterion was met — demonstrate it to add that evidence.
              </Note>
            )}
            {latest && (recheckDue
              ? <Note sx={{ mt: '14px' }}>Due for a recheck — demonstrate it again to keep it.</Note>
              : <Good sx={{ mt: '14px' }}>Next recheck {shortDate(latest.next_recheck_at)}.</Good>)}

            <Section>
              <Eyebrow id="topic-notes-label" sx={{ mb: '6px' }}>Evidence notes</Eyebrow>
              <TextField
                multiline
                minRows={4}
                fullWidth
                value={notes}
                onChange={(e) => { setNotes(e.target.value); setNotesSaved(false); }}
                placeholder="What proves you met the criterion? A working example, a link to something you built…"
                slotProps={{ htmlInput: { 'aria-labelledby': 'topic-notes-label' } }}
              />
              <Actions sx={{ mt: '10px' }}>
                <Button
                  variant="outlined"
                  onClick={() => void saveNotes()}
                  disabled={enrolmentId == null || savingNotes || notes === (topic.evidence_notes ?? '')}
                >
                  {savingNotes ? 'Saving…' : 'Save evidence'}
                </Button>
                <Button
                  variant="contained"
                  onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${topic.id}/demonstrate`))}
                  disabled={!topic.success_criteria}
                >
                  {completed && !unevidenced ? 'Demonstrate again' : 'Demonstrate'}
                </Button>
                {notesSaved && <Detail component="span" sx={{ color: 'success.main' }}>Saved</Detail>}
              </Actions>
              {!topic.success_criteria && (
                <Detail sx={{ mt: '8px' }}>
                  Add a success criterion to this topic before it can be demonstrated — there is nothing to meet
                  without one.
                </Detail>
              )}
            </Section>
          </Panel>
        </Grid>
      </Section>

      <Section>
        <Panel component="section" aria-labelledby="topic-demonstrations">
          <Eyebrow component="h2" id="topic-demonstrations">Demonstrations</Eyebrow>
          {history.length === 0 ? (
            <Sub sx={{ mb: 0, mt: '8px' }}>
              None yet. A demonstration is the explanation you can give without looking anything up, graded against
              the criterion above.
            </Sub>
          ) : (
            history.map((d) => (
              <Box key={d.id} sx={{ py: '14px', borderBottom: '1px solid', borderColor: 'divider', '&:last-child': { borderBottom: 0 } }}>
                <Actions>
                  <Pill tone={d.self_grade === 'yes' ? 'success' : d.self_grade === 'partial' ? 'warning' : 'neutral'}>
                    {GRADE_LABEL[d.self_grade] ?? d.self_grade}
                  </Pill>
                  <Detail component="span">
                    {shortDate(d.created_at)} · next recheck in {d.interval_days} day{d.interval_days === 1 ? '' : 's'}
                  </Detail>
                </Actions>
                <Typography variant="body1" sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>{d.response_text}</Typography>
              </Box>
            ))
          )}
        </Panel>
      </Section>

      {links.packId && (
        <Section>
          <Panel component="section" aria-labelledby="topic-evidence">
            <Eyebrow component="h2" id="topic-evidence">Evidence for this topic</Eyebrow>
            <Sub sx={{ mt: '6px', mb: '6px' }}>
              Your work in the scenarios and lab experiments linked above, as the Evidence page records it. It does not
              change this topic&apos;s status — only a demonstration completes a topic.
            </Sub>
            {ownerId == null ? (
              <Detail>This roadmap is not linked to the {active?.kind === 'domain' ? 'Domain' : 'preparation'} you picked, so no scenario or lab work here belongs to it.</Detail>
            ) : evidence === 'failed' ? (
              <Alert severity="warning">Evidence could not be read. Nothing is shown rather than a guess.</Alert>
            ) : evidence === null ? (
              <Detail>Reading your evidence…</Detail>
            ) : topicEvidence.length === 0 ? (
              <Detail>
                {links.scenarios.length + links.experiments.length === 0
                  ? 'No scenario or lab experiment is linked to this topic yet.'
                  : 'Nothing yet — work through a linked scenario or experiment and it will appear here.'}
              </Detail>
            ) : (
              topicEvidence.map((item) => {
                const title = titleOf(item);
                const when = evidenceDate(item.at);
                return (
                  <Row
                    key={item.id}
                    title={<Link component={RouterLink} to={prepLink(item.href)}>{title}{item.demonstrates ? ` · ${item.demonstrates}` : ''}</Link>}
                    detail={[item.basis, ASSESSED_BY_LABEL[item.assessed_by], when].filter(Boolean).join(' · ')}
                    middle={<Pill tone={LEVEL[item.level].tone}>{LEVEL[item.level].label}</Pill>}
                  />
                );
              })
            )}
          </Panel>
        </Section>
      )}

      <Section>
        <Panel component="section" aria-labelledby="topic-siblings">
          <Eyebrow component="h2" id="topic-siblings">Others in {current.phase.name}</Eyebrow>
          {current.phase.topics.map((sibling) => (
            <Row
              key={sibling.id}
              title={sibling.title}
              detail={sibling.learning_objective
                ? (sibling.learning_objective.length > 90 ? `${sibling.learning_objective.slice(0, 90)}…` : sibling.learning_objective)
                : undefined}
              middle={(
                <Pill tone={sibling.status === 'completed' ? 'success' : sibling.status === 'in_progress' ? 'accent' : 'neutral'}>
                  {STATUS_LABEL[sibling.status]}
                </Pill>
              )}
              action={sibling.id === topic.id
                ? <Detail component="span">viewing</Detail>
                : (
                  <Button
                    variant="outlined"
                    onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${sibling.id}`))}
                    aria-label={`Open ${sibling.title}`}
                  >
                    Open
                  </Button>
                )}
            />
          ))}
        </Panel>
      </Section>

      <Section>
        <Panel component="section" aria-labelledby="topic-retire">
          <Eyebrow component="h2" id="topic-retire">No longer part of this plan?</Eyebrow>
          <Row
            title="Retire this topic"
            detail={`Takes it out of progress, schedules and the next-topic suggestion${
              (roadmap.used_by?.length ?? 0) >= 2 ? ` for ${roadmap.used_by!.join(', ')}` : ''
            }. Everything it holds is kept, and you can restore it from the roadmap.`}
            action={(
              <Button variant="outlined" onClick={() => void setRetired(true)} disabled={busyRetire}>
                {busyRetire ? 'Retiring…' : 'Retire topic'}
              </Button>
            )}
          />
        </Panel>
      </Section>
    </Box>
  );
};
