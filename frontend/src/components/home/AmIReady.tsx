// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Stack, Typography } from '@mui/material';
import { usePrepLink } from '../../context/usePrepLink';
import { usePb } from '../../theme/usePb';
import type { EvidenceResponse } from '../../types/portfolio';
import type { RoadmapSummary } from '../../types/roadmap';
import { READINESS_LABELS, type Subject } from '../../types/subject';
import { Bar, Detail, Grid, Metric, MetricRow, Panel, PanelHead, Pill, Sub } from '../ui/primitives';
import { CurrentEvidence } from './CurrentEvidence';
import { SkillProgress } from './NextStep';

/**
 * Question 2, "Am I ready?": the readiness engine's own verdict, kept apart from the coaching note.
 * A skill has no exam verdict (CLAUDE.md rule 12): it shows its roadmap and evidence instead.
 */
export const AmIReady: React.FC<{
  subject: Subject;
  isCertification: boolean;
  evidence: EvidenceResponse | null;
  topicsProgressed: number | null;
  roadmap: RoadmapSummary | null;
}> = ({ subject, isCertification, evidence, topicsProgressed, roadmap }) => {
  const t = usePb();
  const prepLink = usePrepLink();
  const r = subject.readiness;
  const has0Questions = isCertification && subject.question_count === 0;
  const averageScore = r.recent_scores.length > 0
    ? r.recent_scores.reduce((a, b) => a + b, 0) / r.recent_scores.length
    : null;
  return (
    <Panel component="section" aria-labelledby="home-readiness-title" sx={{ mb: (t) => t.typography.pxToRem(24) }}>
      <PanelHead
        title="2. Am I ready?"
        titleId="home-readiness-title"
        aside={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {isCertification ? (
              has0Questions ? (
                <Pill tone="neutral">Verdict: DATA NOT AVAILABLE</Pill>
              ) : r.mock_count === 0 ? (
                <Pill tone="neutral">Verdict: NOT MEASURED YET</Pill>
              ) : r.state === 'ready' ? (
                <Pill tone="success">Verdict: READY</Pill>
              ) : (
                <Pill tone="warning">Verdict: NOT READY</Pill>
              )
            ) : (
              <Pill tone="accent">Status: SKILL COMPETENCY TRACKING</Pill>
            )}
            {isCertification && (
              <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                Coaching Note: {READINESS_LABELS[r.state]}
                {averageScore != null ? ` (${Math.round(averageScore)}% avg)` : ''}
              </Typography>
            )}
          </Box>
        }
      >
        <Detail>
          {isCertification
            ? 'Readiness for certifications is strictly calculated from verified qualifying mock exams—never from casual reading.'
            : 'Readiness for skill tracks is demonstrated through completed behaviour experiments, technical artifacts, and verified scenarios.'}
        </Detail>
      </PanelHead>
      <Grid columns={3}>
        <Box>
          {isCertification
            ? <CurrentEvidence subject={subject} topicsProgressed={topicsProgressed} />
            : <SkillProgress roadmap={roadmap} />}
        </Box>
        <Box sx={{ gridColumn: { xs: 'span 1', md: 'span 2' } }}>
          <Typography variant="subtitle2" component="p" sx={{ fontWeight: 700, mb: '8px' }}>
            {isCertification ? 'Domain Readiness Breakdown (Production Readiness API)' : 'Core Competency Dimensions'}
          </Typography>
          {isCertification && r.domains.length > 0 ? (
            <Stack spacing={1.5}>
              {r.domains.map((dom) => (
                <Box key={dom.domain}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: '4px' }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {dom.domain} ({dom.answered} questions answered)
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        color: dom.state === 'solid' ? t.success : dom.state === 'developing' ? t.accent : t.danger,
                        fontWeight: 700,
                      }}
                    >
                      {dom.score_pct != null ? `${Math.round(dom.score_pct)}%` : '—'} · {dom.state === 'solid' ? 'Solid' : dom.state === 'developing' ? 'Developing' : 'Needs work'}
                      {r.blockers.some((b) => b.kind === 'weak_domain' && b.domain === dom.domain) ? ' (Under Floor)' : ''}
                    </Typography>
                  </Box>
                  <Bar value={dom.score_pct || 0} label={dom.domain} />
                </Box>
              ))}
            </Stack>
          ) : !isCertification && evidence && evidence.items.length > 0 ? (
            <Box>
              <MetricRow sx={{ mt: 0 }}>
                <Metric value={evidence.counts.evidenced} label="Evidenced" />
                <Metric value={evidence.counts.demonstrated} label="Demonstrated" />
                <Metric value={evidence.counts.completed} label="Completed" />
                <Metric value={evidence.counts.activity} label="Activity" />
              </MetricRow>
              <Detail sx={{ mt: '8px' }}>
                Read from the work you did in this preparation: each item graded against the model, a
                scenario's answer key or your own explanation.{' '}
                <Box component={RouterLink} to={prepLink('/evidence')} sx={{ color: 'primary.main' }}>See the evidence</Box>
              </Detail>
            </Box>
          ) : (
            <Box sx={{ p: (t) => t.typography.pxToRem(24), textAlign: 'center', bgcolor: t.surface2, borderRadius: '8px' }}>
              <Typography variant="body2" sx={{ color: t.muted }}>
                {has0Questions
                  ? 'Question bank not loaded in current dataset (0 questions). Mock exam readiness cannot be evaluated until questions are imported.'
                  : isCertification
                    ? 'Readiness data appears as mock exams and technical assessments are completed.'
                    : 'No evidence yet: it appears as you predict, run and explain experiments and answer scenario checks in this preparation.'}
              </Typography>
            </Box>
          )}
          <Sub sx={{ mt: (t) => t.typography.pxToRem(12) }}>
            <b>Product Invariant:</b> Completing Learning Lab experiments builds technical comprehension, but does NOT alter certification readiness verdicts until verified through formal assessment.
          </Sub>
        </Box>
      </Grid>
    </Panel>
  );
};
