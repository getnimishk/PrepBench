// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

// Practising and proving it: practice, demonstrations, and progress through the roadmap.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Typography } from '@mui/material';
import { hours } from '../../services/format';
import type { SubjectCapabilityProfile } from '../../types/capabilities';
import type { RoadmapDetail, RoadmapPhase } from '../../types/roadmap';
import {
  Actions, Bar, BigFigure, Detail, Eyebrow, Grid, Note, Panel, PanelHead, Section, Sub,
} from '../ui/primitives';
import { usePrepLink } from '../../context/usePrepLink';
import { byOrder, topicToContinue, hasTopics } from './studyTopics';

const PracticeCard: React.FC<{ to: string; eyebrow: string; title: string; detail: string }> = ({
  to, eyebrow, title, detail,
}) => (
  <Box
    component={RouterLink}
    to={to}
    sx={{
      display: 'block', textDecoration: 'none', color: 'text.primary', minWidth: 0,
      bgcolor: 'surfaceContainerHigh.main', border: '1px solid', borderColor: 'divider', borderRadius: '13px', p: '18px',
      '&:hover': { borderColor: 'primary.main' },
    }}
  >
    <Eyebrow>{eyebrow}</Eyebrow>
    <Typography variant="h6" component="h3" sx={{ mt: '4px', fontSize: (t) => t.typography.pxToRem(15) }}>
      {title}
    </Typography>
    <Detail sx={{ mt: '6px' }}>{detail}</Detail>
  </Box>
);

/**
 * What this preparation can really practise (Phase 7, WP 7.5). Exam practice -- drill,
 * spaced review, question bank, mock -- only for a certification whose bank has
 * questions; a skill gets its scenarios and its lab when it has them. Nothing is
 * offered because a route exists: ADF, Databricks and Agentic AI are never offered a
 * mock, and a certification with an empty bank (Kafka) is told why it has none.
 */
export const PracticeSection: React.FC<{
  preparation: { id: number; name: string } | null;
  weakestArea?: string | null;
  /** The chosen context's capabilities: a Track's or a Domain's. */
  caps: SubjectCapabilityProfile;
}> = ({ preparation, weakestArea, caps }) => {
  const prepLink = usePrepLink();
  if (!preparation) return null;
  const exam = caps.certification && caps.questionAvailability;
  const cards: { to: string; eyebrow: string; title: string; detail: string }[] = [];
  if (exam) {
    cards.push({
      to: weakestArea
        ? prepLink(`/exam-setup?kind=drill&domain=${encodeURIComponent(weakestArea)}`, preparation.id)
        : prepLink(`/exam-setup?kind=drill`, preparation.id),
      eyebrow: 'Targeted Drill',
      title: weakestArea ? `Drill ${weakestArea}` : 'Weak area drill',
      detail: 'Focus on questions in your lowest-scoring area',
    });
    cards.push({ to: prepLink('/practice/spaced'), eyebrow: 'Memory Retrieval', title: 'Spaced Review', detail: 'Review questions scheduled for memory retention' });
    cards.push({ to: prepLink('/question-bank'), eyebrow: 'Question Bank', title: 'Browse by Topic', detail: 'Filter questions by curriculum topics and keywords' });
    cards.push({ to: prepLink(`/exam-setup?kind=mock`, preparation.id), eyebrow: 'Full Simulation', title: 'Mock Exam', detail: 'Simulate full exam conditions and update readiness' });
  }
  if (caps.scenarios) {
    cards.push({ to: prepLink('/scenarios'), eyebrow: 'Scenarios', title: 'Work a scenario', detail: 'Answer its checks and write your case notes' });
  }
  if (caps.lakehouseLab) {
    cards.push({ to: prepLink('/databricks-sandbox'), eyebrow: 'Learning Lab', title: 'Lakehouse Lab', detail: 'Predict, run and explain against the Delta engine' });
  } else if (caps.learningLabStatus === 'AVAILABLE') {
    cards.push({ to: prepLink('/lab'), eyebrow: 'Learning Lab', title: 'Run an experiment', detail: 'Predict, change a lever, observe and explain' });
  }

  return (
    <Section>
      <Panel component="section" aria-labelledby="study-practice-title">
        <PanelHead
          eyebrow="Practice"
          title="Practise what you are learning"
          titleId="study-practice-title"
          aside={exam ? <Button variant="outlined" component={RouterLink} to={prepLink('/practice')}>All practice formats</Button> : undefined}
        >
          <Detail>
            {exam
              ? 'Test recall and understanding against exam questions and spaced reviews.'
              : caps.certification
                ? `${preparation.name} has no questions loaded yet, so there is no drill or mock to take. Import a question bank to open them.`
                : `What ${preparation.name} can practise: what it really has, nothing else.`}
          </Detail>
        </PanelHead>
        {cards.length > 0 ? (
          <Grid columns={4} sx={{ mt: '14px' }}>
            {cards.map((c) => <PracticeCard key={c.to} {...c} />)}
          </Grid>
        ) : !caps.certification ? (
          <Detail sx={{ mt: '10px' }}>Nothing to practise here yet: it has no scenarios or lab.</Detail>
        ) : null}
      </Panel>
    </Section>
  );
};

export const DemonstrateSection: React.FC<{
  detail: RoadmapDetail | null;
  hasRoadmap: boolean;
}> = ({ detail, hasRoadmap }) => {
  const prepLink = usePrepLink();
  const next = detail ? topicToContinue(detail) : null;

  return (
    <Section>
      <Panel component="section" aria-labelledby="study-demonstrate-title">
        <PanelHead
          eyebrow="Demonstrate"
          title="Prove your learning"
          titleId="study-demonstrate-title"
          aside={next ? (
            <Button
              variant="contained"
              color="ink"
              component={RouterLink}
              to={prepLink(`/roadmaps/${next.topic.roadmap_id}/topics/${next.topic.id}/demonstrate`)}
              state={{ from: '/learn' }}
            >
              Demonstrate topic
            </Button>
          ) : undefined}
        >
          <Detail>
            Completion is earned by demonstrating a topic unprompted against its success criterion — not by time spent or a checkbox.
          </Detail>
        </PanelHead>
        {next ? (
          <Box sx={{ mt: '14px', p: '16px', borderRadius: '9px', bgcolor: 'surfaceContainerHigh.main', border: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <Box>
                <Eyebrow>Current topic to demonstrate</Eyebrow>
                <Typography variant="h6" component="h3" sx={{ mt: '2px', fontSize: (t) => t.typography.pxToRem(16) }}>
                  {next.topic.title}
                </Typography>
                <Detail sx={{ mt: '2px' }}>{next.phase.name}</Detail>
              </Box>
              <Actions>
                <Button
                  variant="outlined"
                  component={RouterLink}
                  to={prepLink(`/roadmaps/${next.topic.roadmap_id}/topics/${next.topic.id}`)}
                >
                  View criteria
                </Button>
                <Button
                  variant="contained"
                  color="ink"
                  component={RouterLink}
                  to={prepLink(`/roadmaps/${next.topic.roadmap_id}/topics/${next.topic.id}/demonstrate`)}
                  state={{ from: '/learn' }}
                >
                  Demonstrate now
                </Button>
              </Actions>
            </Box>
            {next.topic.success_criteria && (
              <Note sx={{ mt: '12px' }}>
                <Box component="b" sx={{ display: 'block', mb: '2px' }}>Criterion to meet unprompted:</Box>
                {next.topic.success_criteria}
              </Note>
            )}
          </Box>
        ) : (
          <Sub sx={{ mb: 0 }}>
            {!hasRoadmap
              ? 'Select a roadmap topic to demonstrate mastery against its success criterion.'
              : hasTopics(detail)
                ? 'Every topic in your active roadmap is completed or skipped. Choose a topic from your roadmap to recheck it.'
                : 'Your active roadmap has no topics yet, so there is nothing to demonstrate.'}
          </Sub>
        )}
      </Panel>
    </Section>
  );
};

const PhaseCard: React.FC<{ roadmapId: number; phase: RoadmapPhase }> = ({ roadmapId, phase }) => {
  const prepLink = usePrepLink();
  const counted = phase.topics.filter((t) => t.status !== 'skipped');
  const done = counted.filter((t) => t.status === 'completed').length;
  const pct = counted.length > 0 ? Math.round((done / counted.length) * 100) : 0;
  const name = phase.name.length > 26 ? `${phase.name.slice(0, 26).trimEnd()}…` : phase.name;
  return (
    <Box
      component={RouterLink}
      to={prepLink(`/roadmaps/${roadmapId}`)}
      aria-label={`${phase.name}: ${done} of ${counted.length} topics complete`}
      sx={{
        display: 'block', textDecoration: 'none', color: 'text.primary', minWidth: 0,
        bgcolor: 'surfaceContainerHigh.main', border: '1px solid', borderColor: 'divider', borderRadius: '13px', p: '20px',
        '&:hover': { borderColor: 'primary.main' },
      }}
    >
      <Eyebrow>{name}</Eyebrow>
      <BigFigure size={22} sx={{ mt: '4px' }}>{done} / {counted.length}</BigFigure>
      <Bar value={pct} label={`${phase.name}: ${pct}% complete`} sx={{ mt: '8px' }} />
    </Box>
  );
};

export const RoadmapPanel: React.FC<{
  detail: RoadmapDetail;
  linked: boolean;
  preparation: { name: string } | null;
}> = ({ detail, linked, preparation }) => {
  const prepLink = usePrepLink();
  const { progress } = detail;
  const phases = [...detail.phases].sort(byOrder);
  const pct = progress.completion_percentage;
  const facts = [
    `${progress.completed_count} / ${progress.total_topics} topics`,
    `${phases.length} ${phases.length === 1 ? 'phase' : 'phases'}`,
    ...(progress.total_estimated_hours != null ? [`${hours(progress.total_estimated_hours)} planned`] : []),
  ];

  return (
    <Panel component="section" aria-labelledby="roadmap-title">
      <PanelHead
        eyebrow="Roadmap Progress"
        title={detail.title}
        titleId="roadmap-title"
        aside={(
          <>
            <Button variant="outlined" component={RouterLink} to={prepLink('/roadmaps')}>All roadmaps</Button>
            <Button variant="contained" color="ink" component={RouterLink} to={prepLink(`/roadmaps/${detail.id}`)}>
              View roadmap
            </Button>
          </>
        )}
      >
        <Detail>{facts.join(' · ')}</Detail>
      </PanelHead>
      <Bar
        value={pct ?? 0}
        label={pct != null ? `${detail.title}: ${Math.round(pct)}% of topics complete` : `${detail.title}: no topics to count`}
      />
      {phases.length > 0 && (
        <Grid columns={4} sx={{ mt: '14px' }}>
          {phases.slice(0, 4).map((phase) => <PhaseCard key={phase.id} roadmapId={detail.id} phase={phase} />)}
        </Grid>
      )}
      {!linked && preparation && (
        <Note sx={{ mt: '14px' }}>
          This roadmap is not linked to {preparation.name}. It belongs to no preparation yet, so switching
          preparation does not change it — link it from Roadmaps to track it with {preparation.name}.
        </Note>
      )}
    </Panel>
  );
};
