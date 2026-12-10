// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Link, Typography } from '@mui/material';
import { getRoadmap, getScopedRoadmaps } from '../../services/api';
import { apiErrorMessage } from '../../services/apiError';
import { chooseRoadmap } from '../../services/roadmapChoice';
import { nextRoadmapTopic } from '../../services/roadmapNext';
import { KAFKA_LAB } from '../../services/kafkaLab/lab';
import { DATABRICKS_LAB } from '../../services/databricksLab/lab';
import { getSubjectCapabilities } from '../../services/capabilities';
import { isNavKeySupported, type NavKey } from '../common/navigation';
import type { ContextRef, Scope } from '../../services/scope';
import type { SubjectCapabilityProfile } from '../../types/capabilities';
import type { RoadmapDetail, RoadmapSummary } from '../../types/roadmap';
import type { LearningDomain, Subject } from '../../types/subject';
import { ErrorState, LoadingState } from '../common/States';
import { Actions, Bar, Detail, Grid, Note, PageHead, Panel, PanelHead, Pill, Section } from '../ui/primitives';

/**
 * A Domain's Home (Domains spec §7): what the Domain itself has -- its roadmaps (active
 * and available), the guides it pins, their scenarios and labs, its Say-it answers -- and
 * each of its preparations as itself: its own roadmap progress and next topic, and a
 * certification's own verdict. Nothing is added up across preparations: no percentage,
 * no readiness for the Domain.
 */
export const DomainHome: React.FC<{
  domain: LearningDomain;
  tracks: Subject[];
  capabilities: SubjectCapabilityProfile;
  /** Make the preparation the context; with `path`, then open that screen of it. */
  onOpenTrack: (id: number, path?: string) => void;
}> = ({ domain, tracks, capabilities, onOpenTrack }) => {
  const ref = useMemo<ContextRef>(() => ({ kind: 'domain', id: domain.id }), [domain.id]);
  const [roadmaps, setRoadmaps] = useState<RoadmapSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setRoadmaps(null);
    setError(null);
    getScopedRoadmaps(ref)
      .then((list) => { if (!cancelled) setRoadmaps(list); })
      .catch((err) => { if (!cancelled) setError(apiErrorMessage(err, '')); });
    return () => { cancelled = true; };
  }, [ref, attempt]);

  // The Domain's own roadmaps only: one that belongs to no context is listed on Roadmaps, not here.
  const own = (roadmaps ?? []).filter((r) => r.status_here === 'active' || r.status_here === 'available');
  const packs = domain.content_packs ?? [];
  const labs = labLinks(domain, capabilities);
  const deleted = !!domain.deleted_at;
  const trackPractice = tracks.some((t) => practiceLinks(t).length > 0);

  return (
    <Box>
      <PageHead
        eyebrow="Domain"
        title={domain.name}
        sub={domain.description || 'A learning area of its own: its roadmaps, guides and practice, with its preparations beside it.'}
        actions={(
          <Actions>
            <Button variant="outlined" component={RouterLink} to="/roadmaps">Roadmaps</Button>
            <Button variant="outlined" component={RouterLink} to="/domains">Manage Domains</Button>
          </Actions>
        )}
      />

      {deleted && (
        <Note sx={{ mb: '16px' }}>This Domain was deleted. Its history is kept, read-only.</Note>
      )}

      <Section>
        <Panel component="section" aria-labelledby="domain-roadmaps-title">
          <PanelHead
            eyebrow="Learn"
            title="Its roadmaps"
            titleId="domain-roadmaps-title"
            aside={<Button variant="outlined" size="small" component={RouterLink} to="/roadmaps">All roadmaps</Button>}
          >
            <Detail>Progress here is the Domain&apos;s own. Its preparations keep theirs separately.</Detail>
          </PanelHead>
          {error !== null ? (
            <ErrorState what="Could not load the Domain's roadmaps." saved="nothing_to_save" detail={error} onRetry={() => setAttempt((n) => n + 1)} />
          ) : roadmaps === null ? (
            <LoadingState label="Loading its roadmaps…" />
          ) : own.length === 0 ? (
            <Detail sx={{ mt: '10px' }}>No roadmap is linked to {domain.name} yet. Link one on Roadmaps to learn it here.</Detail>
          ) : (
            <Grid columns={2} sx={{ mt: '12px' }}>
              {own.map((r) => <RoadmapCard key={r.id} roadmap={r} scope={ref} />)}
            </Grid>
          )}
        </Panel>
      </Section>

      <Section>
        <Grid columns={2}>
          <Panel component="section" aria-labelledby="domain-guides-title">
            <PanelHead eyebrow="Study" title="Its guides" titleId="domain-guides-title" />
            {packs.length === 0 ? (
              <Detail>{domain.name} pins no guide yet. Pin one on the <Link component={RouterLink} to="/domains">Domains</Link> screen.</Detail>
            ) : (
              <Box component="ul" sx={{ m: 0, pl: '18px' }}>
                {packs.map((p) => (
                  <li key={p.pack_id}>
                    <Link component={RouterLink} to={`/learn/guides/${p.pack_id}`}>{p.title}</Link>
                    <Detail component="span"> · version {p.pack_version}</Detail>
                  </li>
                ))}
              </Box>
            )}
          </Panel>

          <Panel component="section" aria-labelledby="domain-practice-title">
            <PanelHead eyebrow="Practise" title="Its practice" titleId="domain-practice-title" />
            {!capabilities.scenarios && labs.length === 0 && !capabilities.sayItAnswers ? (
              <Detail>
                {trackPractice
                  ? `${domain.name} has no practice of its own yet. Its preparations' practice is on their cards below.`
                  : 'Nothing to practise here yet: its guides have no scenarios or lab.'}
              </Detail>
            ) : (
              <Actions>
                {capabilities.scenarios && <Button variant="outlined" component={RouterLink} to="/scenarios">Scenarios</Button>}
                {labs.map((l) => <Button key={l.to} variant="outlined" component={RouterLink} to={l.to}>{l.label}</Button>)}
                {capabilities.sayItAnswers && <Button variant="outlined" component={RouterLink} to="/say-it">Say-it answers</Button>}
              </Actions>
            )}
          </Panel>
        </Grid>
      </Section>

      <Section>
        <Panel component="section" aria-labelledby="domain-tracks-title">
          <PanelHead eyebrow="Its preparations" title="Each as itself" titleId="domain-tracks-title">
            <Detail>Each keeps its own progress and, for a certification, its own verdict. Nothing is added up across them.</Detail>
          </PanelHead>
          {tracks.length === 0 ? (
            <Detail sx={{ mt: '10px' }}>No preparation is in {domain.name}. Add one on the <Link component={RouterLink} to="/domains">Domains</Link> screen.</Detail>
          ) : (
            <Grid columns={3} sx={{ mt: '12px' }}>
              {tracks.map((t) => (
                <TrackCard
                  key={t.id}
                  track={t}
                  onOpen={(path) => (path ? onOpenTrack(t.id, path) : onOpenTrack(t.id))}
                />
              ))}
            </Grid>
          )}
        </Panel>
      </Section>
    </Box>
  );
};

/** The labs the Domain's guides open (each lab is read from its own pack, as for a Track). */
function labLinks(domain: LearningDomain, caps: SubjectCapabilityProfile): { to: string; label: string }[] {
  if (caps.learningLabStatus !== 'AVAILABLE') return [];
  const ids = new Set((domain.content_packs ?? []).map((p) => p.pack_id));
  const out: { to: string; label: string }[] = [];
  if (ids.has('adf')) out.push({ to: '/lab/adf', label: 'Behaviour Lab' });
  if (ids.has('kafka')) out.push({ to: KAFKA_LAB.basePath, label: 'Kafka Lab' });
  if (ids.has('databricks')) out.push({ to: DATABRICKS_LAB.basePath, label: 'Databricks Lab' });
  return out;
}

/** One roadmap, as the Domain sees it: its progress here and, once started, its next topic. */
const RoadmapCard: React.FC<{ roadmap: RoadmapSummary; scope: Scope }> = ({ roadmap, scope }) => {
  const started = roadmap.status_here === 'active';
  const [detail, setDetail] = useState<RoadmapDetail | null | 'failed'>(null);
  useEffect(() => {
    setDetail(null);
    if (!started) return undefined;
    let cancelled = false;
    getRoadmap(roadmap.id, scope)
      .then((d) => { if (!cancelled) setDetail(d); })
      .catch(() => { if (!cancelled) setDetail('failed'); });
    return () => { cancelled = true; };
  }, [roadmap.id, scope, started]);
  const next = detail && detail !== 'failed' ? nextRoadmapTopic(detail.phases) : null;
  const p = roadmap.progress;
  const titleId = `domain-roadmap-${roadmap.id}`;
  return (
    <Panel soft component="article" aria-labelledby={titleId}>
      <Typography variant="h6" component="h3" id={titleId}>
        <Link component={RouterLink} to={`/roadmaps/${roadmap.id}`}>{roadmap.title}</Link>
      </Typography>
      {started ? (
        <>
          <Detail sx={{ mt: '6px' }}>{p.completed_count} of {p.total_topics} topics completed here</Detail>
          <Bar value={p.total_topics ? (p.completed_count / p.total_topics) * 100 : 0} label={`${roadmap.title}: progress here`} />
          {detail === 'failed' ? (
            <Detail sx={{ mt: '6px' }}>Its next topic could not be read.</Detail>
          ) : next ? (
            <Detail sx={{ mt: '6px' }}>
              Next: <Link component={RouterLink} to={`/roadmaps/${roadmap.id}/topics/${next.topic.id}`}>{next.topic.title}</Link>
            </Detail>
          ) : null}
        </>
      ) : (
        <Detail sx={{ mt: '6px' }}>Linked, not started here. Open it and choose Start here to record progress.</Detail>
      )}
    </Panel>
  );
};

/**
 * A certification's practice, reachable from its Domain: its question bank, its mock exam
 * and Agile Metrics, each by the sidebar's own rule for that preparation (never a copy).
 * Each opens the preparation first, so the screen is its own; none of it is the Domain's
 * (decision 12). A mock is offered only once questions are loaded.
 */
const PRACTICE: { key: NavKey; label: string; path: string }[] = [
  { key: 'bank', label: 'Question bank', path: '/question-bank' },
  { key: 'exam', label: 'Mock exam', path: '/exam-setup' },
  { key: 'agile-sandbox', label: 'Agile Metrics', path: '/chart-sandbox' },
];

function practiceLinks(track: Subject): { label: string; path: string }[] {
  if (track.kind !== 'certification') return [];
  const caps = getSubjectCapabilities(track);
  return PRACTICE.filter(({ key }) => (
    isNavKeySupported(key, caps, track, 'track')
    // A mock needs questions and an exam profile, or Exam Setup only says there is none.
    && (key !== 'exam' || (track.question_count > 0 && track.has_exam_profile))
  ));
}

/** A certification's verdict, as Home reads it from the readiness engine; never computed here. */
function verdict(track: Subject): { label: string; tone: 'success' | 'warning' | 'neutral' } {
  if (track.question_count === 0) return { label: 'Verdict: DATA NOT AVAILABLE', tone: 'neutral' };
  if (track.readiness.mock_count === 0) return { label: 'Verdict: NOT MEASURED YET', tone: 'neutral' };
  return track.readiness.state === 'ready'
    ? { label: 'Verdict: READY', tone: 'success' }
    : { label: 'Verdict: NOT READY', tone: 'warning' };
}

/** One preparation of the Domain, as itself: its own roadmap's progress and next topic. */
const TrackCard: React.FC<{ track: Subject; onOpen: (path?: string) => void }> = ({ track, onOpen }) => {
  const [plan, setPlan] = useState<{ summary: RoadmapSummary; detail: RoadmapDetail | null } | null | 'failed'>(null);
  useEffect(() => {
    let cancelled = false;
    setPlan(null);
    (async () => {
      try {
        const pick = chooseRoadmap(await getScopedRoadmaps(track.id), track.id);
        if (!pick?.linked) { if (!cancelled) setPlan(null); return; }
        const detail = pick.roadmap.status_here === 'active' ? await getRoadmap(pick.roadmap.id, track.id) : null;
        if (!cancelled) setPlan({ summary: pick.roadmap, detail });
      } catch {
        if (!cancelled) setPlan('failed');
      }
    })();
    return () => { cancelled = true; };
  }, [track.id]);
  const next = plan && plan !== 'failed' && plan.detail ? nextRoadmapTopic(plan.detail.phases) : null;
  const titleId = `domain-track-${track.id}`;
  const v = track.kind === 'certification' ? verdict(track) : null;
  const practice = practiceLinks(track);
  return (
    <Panel soft component="article" aria-labelledby={titleId}>
      <Box sx={{ display: 'flex', gap: '6px', flexWrap: 'wrap', mb: '6px' }}>
        <Pill tone={track.kind === 'certification' ? 'accent' : 'neutral'}>
          {track.kind === 'certification' ? 'Certification' : 'Skill'}
        </Pill>
        {v && <Pill tone={v.tone}>{v.label}</Pill>}
      </Box>
      <Typography variant="h6" component="h3" id={titleId}>{track.name}</Typography>
      {plan === 'failed' ? (
        <Detail sx={{ mt: '6px' }}>Its roadmap could not be read.</Detail>
      ) : plan && plan.summary.status_here === 'active' ? (
        <>
          <Detail sx={{ mt: '6px' }}>
            {plan.summary.title}: {plan.summary.progress.completed_count} of {plan.summary.progress.total_topics} topics completed
          </Detail>
          {next && <Detail>Next: {next.topic.title}</Detail>}
        </>
      ) : plan ? (
        <Detail sx={{ mt: '6px' }}>{plan.summary.title}: not started</Detail>
      ) : (
        <Detail sx={{ mt: '6px' }}>No roadmap of its own.</Detail>
      )}
      {track.kind === 'certification' && (
        <Detail sx={{ mt: '6px' }}>
          {track.question_count === 0
            ? 'No questions loaded'
            : `${track.question_count} ${track.question_count === 1 ? 'question' : 'questions'} · ${track.readiness.mock_count} ${track.readiness.mock_count === 1 ? 'mock' : 'mocks'} sat`}
        </Detail>
      )}
      {practice.length > 0 && (
        <Box sx={{ display: 'flex', gap: '6px', flexWrap: 'wrap', mt: '10px' }}>
          {practice.map((l) => (
            <Button
              key={l.path}
              variant="outlined"
              size="small"
              aria-label={`${l.label}, opens ${track.name}`}
              onClick={() => onOpen(l.path)}
            >
              {l.label}
            </Button>
          ))}
        </Box>
      )}
      <Button variant="outlined" size="small" onClick={() => onOpen()} sx={{ mt: '10px' }}>Open {track.name}</Button>
    </Panel>
  );
};
