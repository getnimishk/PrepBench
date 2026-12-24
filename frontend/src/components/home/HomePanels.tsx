// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

// The panels under the five questions, and Home when nothing is chosen.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Stack, Typography, useTheme } from '@mui/material';
import { ChevronRight, Map as RouteMap } from 'lucide-react';
import { usePrepLink } from '../../context/usePrepLink';
import { FocusAreaList } from '../common/FocusAreaList';
import {
  Blocker, DailyGoals as DailyGoalsData, FocusTopic, OtherPreparation, Resumable, Subject,
} from '../../types/subject';
import type { RoadmapSummary } from '../../types/roadmap';
import { blockerSentence } from '../../services/readinessText';
import { resumeTo } from '../../services/recommendation';
import { hours, lastWorked } from '../../services/format';
import { Detail, PageHead, Panel, PanelHead, Pill, Row, type Tone } from '../ui/primitives';

/**
 * In Motion: ongoing mock attempts, reviews due, and active roadmap plans.
 */
export const InMotion: React.FC<{
  subject: Subject;
  resumable: Resumable | null;
  goals: DailyGoalsData | null;
  unreviewed: number;
  roadmap: RoadmapSummary | null;
}> = ({ subject, resumable, goals, unreviewed, roadmap }) => {
  const prepLink = usePrepLink();
  const goal = goals?.certification && goals.certification.subject_id === subject.id ? goals.certification : null;
  const dueToday = goal ? goal.remaining : 0;
  const rows: React.ReactNode[] = [];

  if (resumable) {
    const remaining = resumable.total - resumable.answered;
    const when = lastWorked(resumable.started_at);
    rows.push(
      <Row
        key="session"
        title={resumable.title}
        detail={`${remaining} ${remaining === 1 ? 'question' : 'questions'} remaining${when ? ` · started ${when}` : ''}`}
        middle={<Pill>In progress</Pill>}
        action={<Button variant="outlined" component={RouterLink} to={prepLink(resumeTo(resumable))}>Continue</Button>}
      />,
    );
  }

  if (dueToday > 0 || unreviewed > 0) {
    const parts = [
      ...(goal && goal.due_for_review > 0 ? [`${goal.due_for_review} due from the schedule`] : []),
      ...(unreviewed > 0 ? [`${unreviewed} ${unreviewed === 1 ? 'miss' : 'misses'} not yet read`] : []),
    ];
    rows.push(
      <Row
        key="review"
        title="Review due today"
        detail={parts.join(' · ') || 'Misses from your mocks waiting to be read'}
        middle={<Pill tone="warning">{dueToday > 0 ? `${dueToday} due` : `${unreviewed} to read`}</Pill>}
        action={<Button variant="outlined" component={RouterLink} to={prepLink('/review')}>Review</Button>}
      />,
    );
  }

  if (roadmap) {
    const p = roadmap.progress;
    const facts = [
      `${p.completed_count} of ${p.total_topics} topics complete${p.completion_percentage != null ? ` (${Math.round(p.completion_percentage)}%)` : ''}`,
      ...(p.total_estimated_hours != null ? [`${hours(p.total_estimated_hours)} estimated study plan`] : []),
    ];
    rows.push(
      <Row
        key="roadmap"
        title={(
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <RouteMap size={16} aria-hidden />
            {roadmap.title}
          </Box>
        )}
        detail={facts.join(' · ')}
        middle={<Pill tone="accent">Active plan</Pill>}
        action={(
          <Button variant="contained" component={RouterLink} to={prepLink(`/roadmaps/${roadmap.id}`)}>
            Continue roadmap →
          </Button>
        )}
        sx={{
          bgcolor: (t) => `color-mix(in srgb, ${t.palette.primary.main} 3%, transparent)`,
          border: '1px solid', borderColor: (t) => `color-mix(in srgb, ${t.palette.primary.main} 15%, transparent)`,
          '&:last-child': { borderBottom: '1px solid' },
        }}
      />,
    );
  }

  return (
    <Panel component="section" aria-labelledby="home-in-motion">
      <PanelHead eyebrow="Continue" title="Already in motion" titleId="home-in-motion" />
      {rows.length > 0 ? rows : (
        <Detail>Nothing is in motion. A mock you start, a review that comes due or a roadmap you work from shows here.</Detail>
      )}
    </Panel>
  );
};

const ATTENTION: Partial<Record<Blocker['kind'], { label: string; tone: Tone; order: number }>> = {
  below_pass: { label: 'Below pass mark', tone: 'danger', order: 0 },
  weak_domain: { label: 'Weak area', tone: 'warning', order: 1 },
  stale: { label: 'Out of date', tone: 'warning', order: 2 },
};

/**
 * Needs Attention across other subjects.
 */
export const NeedsAttention: React.FC<{ subjects: Subject[] }> = ({ subjects }) => {
  const prepLink = usePrepLink();
  const items = subjects
    .filter((s) => s.readiness.mock_count > 0)
    .map((s) => {
      const blocker = s.readiness.blockers.find((b) => ATTENTION[b.kind]);
      return blocker ? { subject: s, blocker, meta: ATTENTION[blocker.kind]! } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.meta.order - b.meta.order);

  if (items.length === 0) return null;

  return (
    <Panel component="section" aria-labelledby="home-attention" sx={{ mt: 3 }}>
      <PanelHead eyebrow="Across other preparations" title="Needs attention" titleId="home-attention" />
      {items.map(({ subject, blocker, meta }) => (
        <Row
          key={subject.id}
          title={subject.name}
          detail={blockerSentence(blocker, subject.readiness.rules)}
          middle={<Pill tone={meta.tone}>{meta.label}</Pill>}
          action={<Button variant="outlined" component={RouterLink} to={prepLink(`/subjects/${subject.id}`, subject.id)}>Open</Button>}
        />
      ))}
    </Panel>
  );
};

const FOCUS_LIMIT = 4;

/**
 * Focus topics panel for weak areas.
 */
export const FocusTopics: React.FC<{ topics: FocusTopic[]; subject: Subject }> = ({ topics, subject }) => {
  const prepLink = usePrepLink();
  const theme = useTheme();
  if (topics.length === 0) return null;
  const shown = topics.slice(0, FOCUS_LIMIT);

  return (
    <Panel component="section" aria-labelledby="home-focus">
      <PanelHead eyebrow="From your mocks" title="Topics to focus on" titleId="home-focus" sx={{ mb: '4px' }} />
      <Detail>Over at least three answers each.</Detail>

      <Stack sx={{ mt: '12px' }} spacing={0.5}>
        {shown.map((t) => {
          const ratio = t.answered > 0 ? t.correct / t.answered : 0;
          const severe = t.accuracy_percentage < 50;
          const barColor = severe ? theme.palette.error.main : theme.palette.warning.main;
          return (
            <Box
              key={t.topic}
              component={RouterLink}
              to={prepLink(`/exam-setup?kind=drill&topic=${encodeURIComponent(t.topic)}`, subject.id)}
              aria-label={`Practise ${t.topic} — ${t.correct} of ${t.answered} correct in your mocks`}
              sx={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) auto auto',
                alignItems: 'center',
                gap: 1.5,
                px: 1, py: 0.8, mx: -1,
                borderRadius: '9px',
                textDecoration: 'none',
                color: 'text.primary',
                '&:hover': { bgcolor: 'pb.surface2' },
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  variant="body1"
                  title={t.topic}
                  sx={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {t.topic}
                </Typography>
                <Box aria-hidden sx={{ mt: '6px', height: 7, borderRadius: '8px', bgcolor: 'pb.track', overflow: 'hidden' }}>
                  <Box sx={{ width: `${Math.round(ratio * 100)}%`, height: '100%', bgcolor: barColor, borderRadius: '8px' }} />
                </Box>
              </Box>
              <Typography variant="body2" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                {t.correct} / {t.answered}
              </Typography>
              <ChevronRight size={16} aria-hidden style={{ opacity: 0.45 }} />
            </Box>
          );
        })}
      </Stack>

      {topics.length > shown.length && (
        <Button variant="text" component={RouterLink} to={prepLink('/analytics')} sx={{ mt: 1.5, ml: '-6px' }}>
          {topics.length - shown.length} more in Insights
        </Button>
      )}
    </Panel>
  );
};

/**
 * Other practice formats used.
 */
export const OtherPreparationPanel: React.FC<{ items: OtherPreparation[] }> = ({ items }) => {
  const prepLink = usePrepLink();
  return (
    <Panel component="section" aria-labelledby="home-other-formats">
      <PanelHead eyebrow="Explore" title="Other formats used" titleId="home-other-formats" />
      {items.map((item) => (
        <Row
          key={item.key}
          title={item.label}
          detail={item.detail}
          action={<Button size="small" variant="outlined" component={RouterLink} to={prepLink(item.href)}>Open</Button>}
        />
      ))}
    </Panel>
  );
};

/**
 * Home with no working context: where the learner can work, as the header lists it (Domains,
 * then preparations that stand alone). Choosing one opens its Home.
 */
export const UnassignedHome: React.FC = () => {
  const prepLink = usePrepLink();
  return (
    <Box>
      <PageHead
        eyebrow="PrepBench · Technical Capability, Proven."
        title="Choose Your Focus Area"
        sub="Choose where you work: a Domain, or a preparation that stands on its own. You can change it any time from the header."
        actions={
          <Stack direction="row" spacing={1.5}>
            <Button variant="contained" component={RouterLink} to={prepLink('/preparations')}>
              My Preparations
            </Button>
            <Button variant="outlined" component={RouterLink} to={prepLink('/lab')}>
              All Sandboxes
            </Button>
          </Stack>
        }
      />

      <Panel component="section" aria-labelledby="unassigned-subjects-title" sx={{ mt: 3, mb: 3 }}>
        <PanelHead eyebrow="Where you work" title="Domains and preparations" titleId="unassigned-subjects-title" />
        <FocusAreaList />
      </Panel>
    </Box>
  );
};
