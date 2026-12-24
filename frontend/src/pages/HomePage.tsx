// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Stack } from '@mui/material';
import {
  getSubjects, getHomeSummary, getOtherPreparation, getFocusTopics, getDailyGoals, getScopedRoadmaps,
  getEvidence, getRoles, getRole, getRoadmap,
} from '../services/api';
import type { EvidenceResponse } from '../types/portfolio';
import { DailyGoals } from '../components/home/DailyGoals';
import { usePreparation } from '../context/PreparationContext';
import { usePrepLink } from '../context/usePrepLink';
import {
  DailyGoals as DailyGoalsData, FocusTopic, HomeSummary, OtherPreparation, Subject,
  READINESS_LABELS,
} from '../types/subject';
import type { RoadmapDetail, RoadmapSummary } from '../types/roadmap';
import { LoadingState } from '../components/common/States';
import { Grid, PageHead, Section } from '../components/ui/primitives';
import { DomainHome } from '../components/home/DomainHome';
import { chooseRoadmap } from '../services/roadmapChoice';
import { getSubjectCapabilities, UNASSIGNED_CAPABILITIES } from '../services/capabilities';
import { NextTopic, NextUsefulAction } from '../components/home/NextStep';
import {
  InMotion, NeedsAttention, FocusTopics, OtherPreparationPanel, UnassignedHome,
} from '../components/home/HomePanels';
import { PreparingFor } from '../components/home/PreparingFor';
import { AmIReady } from '../components/home/AmIReady';
import { WhatToPractise } from '../components/home/WhatToPractise';
import { WhatToExperimentWith } from '../components/home/WhatToExperimentWith';
import { homeLab } from '../components/home/homeLab';

/**
 * Unified PrepBench Home & Certification Readiness Experience.
 *
 * Grounded in the Five Connected Capabilities (Certification, Interview,
 * Learning Lab, Workspace, Evidence) and the 5 decisive architectural questions:
 * 1. What am I preparing for?
 * 2. Am I ready? (Formal verification verdict from production readiness API)
 * 3. What should I learn next?
 * 4. What can I practice?
 * 5. What can I experiment with? (Learning Lab understanding engine)
 *
 * Architectural Invariants:
 * - Uses existing production readiness engine directly (no competing calculator).
 * - Formal Certification verdict is strictly separated from coaching interpretation.
 * - All actions and CTAs are subject- and capability-aware.
 * - When no subject is selected, renders the Unassigned view without defaulting silently.
 */
export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const {
    selectedId: ctxSelectedId,
    capabilities: ctxCapabilities,
    selectContext,
    domain: ctxDomain,
    loading: ctxLoading,
    provided,
  } = usePreparation();
  // Links that keep the open preparation in the address (navigation design §5.3).
  const prepLink = usePrepLink();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [other, setOther] = useState<OtherPreparation[]>([]);
  const [roadmaps, setRoadmaps] = useState<RoadmapSummary[]>([]);
  const [focus, setFocus] = useState<FocusTopic[]>([]);
  const [goals, setGoals] = useState<DailyGoalsData | null>(null);
  // Read for the chosen preparation: what its work demonstrates (Phase 6 Evidence)
  // and the learner's own target roles that use it. Null until read, or if the read failed.
  const [evidence, setEvidence] = useState<EvidenceResponse | null>(null);
  const [targetRoles, setTargetRoles] = useState<string[] | null>(null);
  // A skill track's own roadmap, read in full for its next topic. Null until read.
  const [skillRoadmap, setSkillRoadmap] = useState<RoadmapDetail | null | 'failed'>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      getSubjects(),
      getHomeSummary(),
      getOtherPreparation().catch(() => []),
    ])
      .then(([s, h, o]) => { setSubjects(s); setSummary(h); setOther(o); })
      .catch(() => setError('Could not reach PrepBench’s backend, so this page has nothing '
        + 'to show yet. Nothing has been lost — your history is in the database on this machine.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  // Determine active primary subject:
  // 1. If selectedId is explicitly specified, find the matching subject.
  // 2. If selectedId is null in a loaded PreparationContext (!ctxLoading), render the Unassigned view.
  // 3. Fallback to first subject with exam profile for standalone / unwrapped tests --
  //    never inside a provider: there, nothing chosen (or not yet loaded) is no subject,
  //    and a still-resolving provider never mounts Home at all (PrepGate shows its loading state).
  const primary: Subject | null = useMemo(() => {
    if (subjects.length === 0) return null;
    if (ctxSelectedId === null && (provided || (ctxLoading === false && typeof selectContext === 'function'))) {
      return null;
    }
    if (ctxSelectedId != null) {
      return subjects.find((s) => s.id === ctxSelectedId) ?? null;
    }
    return subjects.find((s) => s.has_exam_profile) ?? subjects[0];
  }, [subjects, ctxSelectedId, ctxLoading, selectContext, provided]);

  const primaryId = primary?.id ?? null;
  const capabilities = useMemo(() => {
    if (primary) {
      if (ctxSelectedId === primary.id && ctxCapabilities && ctxCapabilities !== UNASSIGNED_CAPABILITIES) {
        return ctxCapabilities;
      }
      return getSubjectCapabilities(primary);
    }
    return ctxCapabilities ?? UNASSIGNED_CAPABILITIES;
  }, [primary, ctxCapabilities, ctxSelectedId]);

  useEffect(() => {
    if (primaryId == null) return undefined;
    let cancelled = false;
    getFocusTopics(primaryId)
      .then((f) => { if (!cancelled) setFocus(f); })
      .catch(() => { if (!cancelled) setFocus([]); });
    return () => { cancelled = true; };
  }, [primaryId]);

  useEffect(() => {
    if (primaryId == null) return undefined;
    let cancelled = false;
    setEvidence(null);
    Promise.resolve()
      .then(() => getEvidence(primaryId))
      .then((e) => { if (!cancelled) setEvidence(e); })
      .catch(() => { if (!cancelled) setEvidence(null); });
    return () => { cancelled = true; };
  }, [primaryId]);

  useEffect(() => {
    if (primaryId == null) return undefined;
    let cancelled = false;
    setTargetRoles(null);
    // A role names this preparation through one of its requirements; only the
    // learner's own roles are shown, never a role invented for the subject.
    Promise.resolve()
      .then(() => getRoles())
      .then((list) => Promise.all(list.map((r) => getRole(r.id))))
      .then((roles) => {
        if (cancelled) return;
        setTargetRoles(roles
          .filter((role) => role.requirements.some((req) => req.subject_id === primaryId))
          .map((role) => role.name));
      })
      .catch(() => { if (!cancelled) setTargetRoles(null); });
    return () => { cancelled = true; };
  }, [primaryId]);

  // The roadmaps as this preparation sees them: its progress lives on its enrolments,
  // so they are read for it, never once for all preparations.
  useEffect(() => {
    setRoadmaps([]);
    if (primaryId == null) return undefined;
    let cancelled = false;
    getScopedRoadmaps(primaryId)
      .then((r) => { if (!cancelled) setRoadmaps(r); })
      .catch(() => { if (!cancelled) setRoadmaps([]); });
    return () => { cancelled = true; };
  }, [primaryId]);

  useEffect(() => {
    if (primaryId == null) return undefined;
    let cancelled = false;
    getDailyGoals(primaryId)
      .then((g) => { if (!cancelled) setGoals(g); })
      .catch(() => { if (!cancelled) setGoals(null); });
    return () => { cancelled = true; };
  }, [primaryId]);

  // A skill track is led by its roadmap, not by mocks: read the roadmap it owns so
  // Home can name the same next topic the roadmap screen does.
  const certificationTrack = !!primary && primary.kind === 'certification' && capabilities.certification;
  const skillRoadmapId = useMemo(() => {
    if (!primary || certificationTrack) return null;
    const pick = chooseRoadmap(roadmaps, primary.id);
    return pick?.linked ? pick.roadmap.id : null;
  }, [primary, certificationTrack, roadmaps]);
  useEffect(() => {
    setSkillRoadmap(null);
    if (skillRoadmapId == null) return undefined;
    let cancelled = false;
    getRoadmap(skillRoadmapId, primaryId)
      .then((d) => { if (!cancelled) setSkillRoadmap(d); })
      .catch(() => { if (!cancelled) setSkillRoadmap('failed'); });
    return () => { cancelled = true; };
  }, [skillRoadmapId, primaryId]);

  if (loading) {
    return <LoadingState label="Loading your progress…" />;
  }

  if (error) {
    return (
      <Alert
        severity="error"
        action={<Button color="inherit" size="small" onClick={load}>Retry</Button>}
      >
        {error}
      </Alert>
    );
  }

  // A Domain chosen: its own Home (Domains spec §7), never a Track's and never "nothing chosen" --
  // with no preparations too, since its own roadmaps and guides don't need one.
  if (primary == null && ctxDomain) {
    // Its members in the learner's order (`tracks` comes ordered), archived ones included.
    const domainMembers = ctxDomain.tracks
      .map((t) => subjects.find((s) => s.id === t.id))
      .filter((s): s is Subject => s !== undefined);
    return (
      <DomainHome
        domain={ctxDomain}
        tracks={domainMembers.filter((s) => !s.is_archived)}
        archived={domainMembers.filter((s) => s.is_archived)}
        capabilities={ctxCapabilities ?? UNASSIGNED_CAPABILITIES}
      />
    );
  }

  if (subjects.length === 0) {
    return (
      <PageHead
        title="Nothing to measure yet"
        sub="Import a question bank and PrepBench will start keeping track of where you stand."
        actions={<Button variant="contained" onClick={() => navigate(prepLink('/question-bank'))}>Import questions</Button>}
      />
    );
  }

  // Explicit unassigned state:
  if (primary == null) {
    return (
      <UnassignedHome />
    );
  }

  const r = primary.readiness;
  const isCertification = primary.kind === 'certification' && capabilities.certification;
  // Read from the record and its capabilities -- never from which id it has (Phase 7).
  const has0Questions = isCertification && primary.question_count === 0;
  const lab = homeLab(primary, capabilities);
  const { labPath, labOpen, isLabAvailable, isLabPending } = lab;

  const unmeasured = isCertification && r.mock_count === 0 && r.state === 'needs_evaluation';
  const counts = summary?.per_subject.find((p) => p.subject_id === primary.id);
  const unreviewed = counts?.unreviewed ?? 0;
  const resumable = counts?.resumable ?? null;

  const own = roadmaps.filter((m) => m.status_here === 'active');
  const topicsProgressed = own.length > 0
    ? own.reduce((n, m) => n + m.progress.completed_count + m.progress.in_progress_count, 0)
    : null;
  const activeRoadmap = chooseRoadmap(roadmaps, primary.id);
  const description = primary.description?.trim().replace(/\.$/, '');

  // What this preparation's curriculum is, from what is really linked and attached:
  // its own roadmap, its attached packs, its question bank. A figure with no source
  // is not shown (Phase 7, WP 7.4).
  const linkedRoadmap = activeRoadmap?.linked ? activeRoadmap.roadmap : null;
  const curriculumParts: string[] = [];
  if (linkedRoadmap) {
    const p = linkedRoadmap.progress;
    const phases = linkedRoadmap.phase_count;
    curriculumParts.push(
      `${p.total_topics} topics`
      + (phases ? ` across ${phases} phases` : '')
      + (p.total_estimated_hours != null ? ` · ${Math.round(p.total_estimated_hours)}h planned` : ''),
    );
  }
  for (const pack of primary.content_packs ?? []) {
    const parts = [
      pack.chapter_count ? `${pack.chapter_count} guide chapters` : null,
      pack.written_scenario_count ? `${pack.written_scenario_count} scenarios` : null,
    ].filter(Boolean);
    curriculumParts.push(parts.length ? `${pack.title}: ${parts.join(', ')}` : pack.title);
  }
  if (isCertification) curriculumParts.push(`${primary.question_count} questions in the bank`);
  const curriculumBaseline = curriculumParts.length ? curriculumParts.join(' · ') : 'No curriculum linked yet';

  // Top Action CTA
  const primaryCta = (() => {
    if (isLabAvailable) {
      return (
        <Button
          variant="contained"
          component={RouterLink}
          to={prepLink(labPath)}
        >
          {labOpen}
        </Button>
      );
    }
    if (isLabPending) {
      return (
        <Button
          variant="contained"
          disabled
          aria-disabled="true"
          title="ADF Behaviour Lab integration pending (Phase 5)"
        >
          Behaviour Lab (Integration Pending)
        </Button>
      );
    }
    if (isCertification) {
      if (has0Questions) {
        return (
          <Button variant="contained" disabled title="Question bank required before launching exam">
            0 Questions Loaded
          </Button>
        );
      }
      return (
        <Button
          variant="contained"
          component={RouterLink}
          to={prepLink(`/exam-setup`, primary.id)}
        >
          Start Practice Exam
        </Button>
      );
    }
    if (capabilities.interview) {
      return (
        <Button variant="contained" component={RouterLink} to={prepLink('/interview-practice')}>
          Practice Interview
        </Button>
      );
    }
    return (
      <Button variant="contained" component={RouterLink} to={prepLink(`/subjects/${primary.id}`, primary.id)}>
        Explore Preparation
      </Button>
    );
  })();

  return (
    <Box>
      <PageHead
        eyebrow={(
          <Box
            component={RouterLink}
            to={prepLink(`/subjects/${primary.id}`, primary.id)}
            sx={{
              color: 'inherit', textDecoration: 'none',
              '&:hover': { color: 'primary.main' },
            }}
          >
            {primary.name}
          </Box>
        )}
        // A skill has no exam readiness to state (rule 12): its heading says what it is.
        title={!isCertification ? 'Skill track' : unmeasured ? 'Not measured yet' : READINESS_LABELS[r.state]}
        sub={isCertification
          ? `${description ? `${description}. ` : ''}Two things stay warm every day: certification readiness and interview readiness.`
          : `${description ? `${description}. ` : ''}Learn each roadmap topic, practise it, and demonstrate it against its success criterion.`}
        actions={
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Button variant="outlined" component={RouterLink} to={prepLink(`/subjects/${primary.id}`, primary.id)}>
              Subject Overview
            </Button>
            {primaryCta}
          </Stack>
        }
      />

      {goals && (
        <Section>
          {/* The certification goal is mock and review practice, which a skill track does not have. */}
          <DailyGoals goals={isCertification ? goals : { ...goals, certification: null }} />
        </Section>
      )}

      {/* QUESTION 1: What am I preparing for? */}
      <PreparingFor
        subject={primary}
        isCertification={isCertification}
        targetRoles={targetRoles}
        curriculumBaseline={curriculumBaseline}
        roadmap={linkedRoadmap}
      />

      {/* QUESTION 2: Am I ready? (Formal Verdict vs Coaching Interpretation) */}
      <AmIReady
        subject={primary}
        isCertification={isCertification}
        evidence={evidence}
        topicsProgressed={topicsProgressed}
        roadmap={linkedRoadmap}
      />

      {/* QUESTION 3 & 4: What should I learn next? & What can I practice? */}
      <Grid columns={2} sx={{ mb: (t) => t.typography.pxToRem(24) }}>
        {isCertification
          ? <NextUsefulAction subject={primary} unreviewed={unreviewed} resumable={resumable} />
          : <NextTopic roadmap={linkedRoadmap} detail={skillRoadmap} />}

        <WhatToPractise subject={primary} isCertification={isCertification} capabilities={capabilities} lab={lab} />
      </Grid>

      {/* QUESTION 5: What can I experiment with? (Learning Lab) */}
      <WhatToExperimentWith subject={primary} isCertification={isCertification} capabilities={capabilities} lab={lab} />

      {/* Continuation & Other Preparations */}
      <Section>
        <InMotion
          subject={primary}
          resumable={resumable}
          goals={goals}
          unreviewed={unreviewed}
          roadmap={activeRoadmap?.roadmap ?? null}
        />
      </Section>

      <NeedsAttention subjects={subjects.filter((s) => s.id !== primary.id)} />

      {(focus.length > 0 || other.length > 0) && (
        <Section>
          <Grid columns={2}>
            {focus.length > 0 && <FocusTopics topics={focus} subject={primary} />}
            {other.length > 0 && <OtherPreparationPanel items={other} />}
          </Grid>
        </Section>
      )}
    </Box>
  );
};
