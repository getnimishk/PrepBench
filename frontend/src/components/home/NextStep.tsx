// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

// Question 3, "What should I learn next?": a skill track is led by its roadmap, a certification by
// its readiness and review queue.

import React from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Button, Typography } from '@mui/material';
import { usePrepLink } from '../../context/usePrepLink';
import { Resumable, Subject } from '../../types/subject';
import type { RoadmapDetail, RoadmapSummary } from '../../types/roadmap';
import { nextRoadmapTopic } from '../../services/roadmapNext';
import { blockerSentence, plateauSentence, readySentence } from '../../services/readinessText';
import { nextAction } from '../../services/recommendation';
import { WhyThis } from '../common/WhyThis';
import { Actions, BigFigure, Detail, Good, Note, Panel, PanelHead, Sub } from '../ui/primitives';

/**
 * A skill track's evidence: its roadmap, not mocks. A skill has no pass mark and
 * no mock exams (CLAUDE.md rule 12), so the mock-based reading above never applies.
 */
export const SkillProgress: React.FC<{ roadmap: RoadmapSummary | null }> = ({ roadmap }) => (
  <Panel component="section" aria-labelledby="home-evidence">
    <Typography variant="overline" component="h2" id="home-evidence" sx={{ display: 'block', color: 'pb.faint' }}>
      Roadmap progress
    </Typography>
    {roadmap && roadmap.progress.total_topics > 0 ? (
      <>
        <BigFigure>{roadmap.progress.completed_count} / {roadmap.progress.total_topics}</BigFigure>
        <Sub sx={{ mb: 0 }}>
          Topics completed on {roadmap.title}. A topic is completed by demonstrating it against its success
          criterion, not by time spent.
        </Sub>
      </>
    ) : (
      <>
        <BigFigure>—</BigFigure>
        <Sub sx={{ mb: 0 }}>
          {roadmap
            ? `${roadmap.title} has no topics yet, so there is nothing to measure progress against.`
            : 'No roadmap is linked to this preparation, so there is no plan to measure progress against.'}
        </Sub>
      </>
    )}
  </Panel>
);

/**
 * A skill track's next step: the topic its roadmap recommends, by the same rule the
 * roadmap screen uses, so the two can never name different topics.
 */
export const NextTopic: React.FC<{ roadmap: RoadmapSummary | null; detail: RoadmapDetail | null | 'failed' }> = ({
  roadmap, detail,
}) => {
  const prepLink = usePrepLink();
  const pick = detail && detail !== 'failed' ? nextRoadmapTopic(detail.phases) : null;
  const hasTopics = detail && detail !== 'failed' ? detail.phases.some((ph) => ph.topics.length > 0) : false;
  return (
    <Panel component="section" aria-labelledby="home-next">
      <PanelHead eyebrow="Next useful action" title="3. What should I learn next?" titleId="home-next" sx={{ mb: 0 }} />
      {!roadmap ? (
        <>
          <Sub sx={{ mb: 0 }}>No roadmap is linked to this preparation. Import or link one to get a next topic.</Sub>
          <Actions sx={{ mt: (t) => t.typography.pxToRem(16) }}>
            <Button variant="contained" component={RouterLink} to={prepLink('/roadmaps')}>Open roadmaps</Button>
          </Actions>
        </>
      ) : detail === null ? (
        <Sub sx={{ mb: 0 }}>Reading your roadmap…</Sub>
      ) : detail === 'failed' ? (
        <>
          <Sub sx={{ mb: 0 }}>{roadmap.title} could not be read, so no topic is named rather than a guess.</Sub>
          <Actions sx={{ mt: (t) => t.typography.pxToRem(16) }}>
            <Button variant="outlined" component={RouterLink} to={prepLink(`/roadmaps/${roadmap.id}`)}>Open roadmap</Button>
          </Actions>
        </>
      ) : pick ? (
        <>
          <Typography variant="h6" component="h3" sx={{ mt: '4px' }}>{pick.topic.title}</Typography>
          <Detail sx={{ mt: '4px' }}>
            {pick.phase.name} · {pick.topic.status === 'in_progress' ? 'Resume where you left off' : 'Recommended next topic'}
          </Detail>
          <Actions sx={{ mt: (t) => t.typography.pxToRem(16) }}>
            <Button variant="contained" component={RouterLink} to={prepLink(`/roadmaps/${roadmap.id}/topics/${pick.topic.id}`)}>
              {pick.topic.status === 'in_progress' ? 'Resume learning' : 'Start next topic'}
            </Button>
            <Button variant="outlined" component={RouterLink} to={prepLink(`/roadmaps/${roadmap.id}`)}>Open roadmap</Button>
          </Actions>
        </>
      ) : (
        <>
          <Sub sx={{ mb: 0 }}>
            {hasTopics
              ? `Every topic on ${roadmap.title} is completed or skipped.`
              : `${roadmap.title} has no topics yet.`}
          </Sub>
          <Actions sx={{ mt: (t) => t.typography.pxToRem(16) }}>
            <Button variant="outlined" component={RouterLink} to={prepLink(`/roadmaps/${roadmap.id}`)}>Open roadmap</Button>
          </Actions>
        </>
      )}
    </Panel>
  );
};

/**
 * Next Useful Action recommendation.
 */
export const NextUsefulAction: React.FC<{
  subject: Subject;
  unreviewed: number;
  resumable: Resumable | null;
}> = ({ subject, unreviewed, resumable }) => {
  const navigate = useNavigate();
  const prepLink = usePrepLink();
  const next = nextAction({ subject, unreviewed, resumable });
  const r = subject.readiness;
  const weak = r.blockers.find((b) => b.kind === 'weak_domain');
  const title = next.label === 'Weak area' && weak?.domain ? weak.domain : next.label;
  const plateau = r.state === 'plateau';
  const blocker = r.blockers[0] ?? null;

  return (
    <Panel component="section" aria-labelledby="home-next">
      <PanelHead eyebrow="Next useful action" title={title} titleId="home-next" sx={{ mb: 0 }} />
      <Sub sx={{ mb: 0 }}>{next.why}</Sub>
      <WhyThis explanation={next} sx={{ mt: 1 }} />
      <Actions sx={{ mt: (t) => t.typography.pxToRem(16) }}>
        {next.cta && next.to && (
          <Button variant="contained" onClick={() => navigate(prepLink(next.to!))}>{next.cta}</Button>
        )}
        <Button variant="outlined" component={RouterLink} to={prepLink(`/subjects/${subject.id}`, subject.id)}>Open preparation</Button>
      </Actions>
      {r.mock_count > 0 && (plateau || blocker ? (
        <Note sx={{ mt: (t) => t.typography.pxToRem(14) }}>
          {plateau ? plateauSentence(r.recent_scores, r.rules) : blockerSentence(blocker!, r.rules)}
        </Note>
      ) : (
        <Good sx={{ mt: (t) => t.typography.pxToRem(14) }}>{readySentence(r.pass_mark, r.rules)}</Good>
      ))}
    </Panel>
  );
};
