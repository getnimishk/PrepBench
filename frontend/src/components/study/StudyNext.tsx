// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

// What to study now: the weakest area, and the topic to carry on with.

import React, { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button } from '@mui/material';
import { getDomainDetail } from '../../services/api';
import { apiErrorMessage } from '../../services/apiError';
import { hours } from '../../services/format';
import type { DomainDetail } from '../../types/analytics';
import type { RoadmapDetail, RoadmapTopicStatus } from '../../types/roadmap';
import type { Subject } from '../../types/subject';
import { ErrorState, LoadingState } from '../common/States';
import { Actions, Bar, Detail, Metric, MetricRow, Panel, PanelHead, Pill, Sub } from '../ui/primitives';
import { usePrepLink } from '../../context/usePrepLink';
import { excerpt, topicToContinue, hasTopics } from './studyTopics';

const STATUS_LABEL: Record<RoadmapTopicStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
  skipped: 'Skipped',
};

export const RecommendedPanel: React.FC<{
  preparation: Subject | null;
  loadingPreparation: boolean;
  activeRoadmap?: RoadmapDetail | null;
  /** Set when a Domain is chosen: it has no scored evidence of its own (Domains spec §7). */
  domainName?: string | null;
}> = ({
  preparation, loadingPreparation, activeRoadmap, domainName = null,
}) => {
  const prepLink = usePrepLink();
  const area = preparation?.readiness.weakest_domain ?? null;
  const [detail, setDetail] = useState<DomainDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setDetail(null);
    setError(null);
    if (!preparation || !area) return undefined;
    let cancelled = false;
    getDomainDetail(preparation.id, area)
      .then((d) => { if (!cancelled) setDetail(d); })
      .catch((err) => { if (!cancelled) setError(apiErrorMessage(err, '')); });
    return () => { cancelled = true; };
  }, [preparation, area, attempt]);

  if (loadingPreparation) {
    return <Panel component="section" aria-label="Recommended"><LoadingState label="Loading your recommendation…" /></Panel>;
  }

  if (!preparation || !area) {
    const why = domainName
      ? `${domainName} is a Domain: it has no scores of its own, so no area is named here. Each of its preparations names its own weakest area.`
      : !preparation
      ? 'Pick a preparation in the header. What to study is named from that preparation’s own evidence.'
      : !preparation.has_exam_profile || preparation.question_count === 0
        ? `${preparation.name} has nothing scored yet, so no area can be named as the one to study.`
        : 'Sit a full mock and the area it shows weakest is named here, with its own figures.';
    return (
      <Panel component="section" aria-labelledby="recommended-title">
        <PanelHead eyebrow="Recommended" title="Nothing to recommend yet" titleId="recommended-title" />
        <Sub sx={{ mb: 0 }}>{why}</Sub>
        {preparation && preparation.question_count > 0 && (
          <Actions sx={{ mt: '16px' }}>
            <Button
              variant="contained"
              component={RouterLink}
              to={prepLink(`/exam-setup?kind=drill&limit=5`, preparation.id)}
            >
              Take a quick diagnostic (5 questions)
            </Button>
            {preparation.has_exam_profile && (
              <Button
                variant="outlined"
                component={RouterLink}
                to={prepLink(`/exam-setup?kind=mock`, preparation.id)}
              >
                Take a full mock
              </Button>
            )}
          </Actions>
        )}
      </Panel>
    );
  }

  const domainState = preparation.readiness.domains.find((d) => d.domain === area)?.state;
  const underFloor = domainState === 'needs_work';
  const floor = preparation.readiness.rules?.domain_floor_pct;

  // Look for a roadmap topic matching this area
  const matchedTopic = activeRoadmap?.phases.flatMap((ph) => ph.topics.map((t) => ({ topic: t, phase: ph })))
    .find((x) => x.topic.title.toLowerCase().includes(area.toLowerCase()) || area.toLowerCase().includes(x.topic.title.toLowerCase()));

  const areaHref = prepLink(`/analytics/area?domain=${encodeURIComponent(area)}`, preparation.id);
  const drillHref = prepLink(`/exam-setup?kind=drill&domain=${encodeURIComponent(area)}`, preparation.id);

  return (
    <Panel component="section" aria-labelledby="recommended-title">
      <PanelHead
        eyebrow="Recommended"
        title={area}
        titleId="recommended-title"
        aside={<Pill tone={underFloor ? 'warning' : 'neutral'}>{underFloor ? 'Weakest area' : 'Lowest area'}</Pill>}
      />
      {error !== null ? (
        <ErrorState
          what={`Could not load the figures for ${area}.`}
          saved="nothing_to_save"
          detail={error}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      ) : !detail ? (
        <LoadingState label="Loading this area’s figures…" />
      ) : (
        <>
          <Sub sx={{ mb: 0 }}>
            {detail.accuracy_percentage != null
              ? `${Math.round(detail.accuracy_percentage)}% across ${detail.answers} ${detail.answers === 1 ? 'answer' : 'answers'} in this area`
              : 'No answers in this area yet'}
            {underFloor && floor != null ? `, under the ${Math.round(floor)}% floor` : ''}
            {' — the clearest thing to study next.'}
          </Sub>
          <MetricRow sx={{ mt: '12px' }}>
            <Metric value={detail.question_count} label="questions here" />
            <Metric value={detail.missed_questions} label="missed" />
            <Metric value={detail.unreviewed_misses} label="misses to read" />
          </MetricRow>
          {matchedTopic && (
            <Detail sx={{ mt: '10px' }}>
              Mapped to roadmap: <strong>{matchedTopic.topic.title}</strong> ({matchedTopic.phase.name})
            </Detail>
          )}
        </>
      )}
      <Actions sx={{ mt: '16px' }}>
        <Button variant="contained" component={RouterLink} to={areaHref}>Start learning</Button>
        <Button variant="outlined" component={RouterLink} to={drillHref}>Practise instead</Button>
      </Actions>
    </Panel>
  );
};

export const ContinuePanel: React.FC<{ detail: RoadmapDetail | null; hasRoadmap: boolean }> = ({ detail, hasRoadmap }) => {
  const prepLink = usePrepLink();
  const next = detail ? topicToContinue(detail) : null;

  if (!next) {
    return (
      <Panel soft component="section" aria-labelledby="continue-title">
        <PanelHead eyebrow="Continue learning" title="Nothing in progress" titleId="continue-title" />
        <Sub sx={{ mb: 0 }}>
          {!hasRoadmap
            ? 'Topics come from a roadmap. Import one and the topic to work on next appears here.'
            : hasTopics(detail)
              ? 'Every topic in this roadmap is completed or skipped.'
              : 'This roadmap has no topics yet. Add some and the topic to work on next appears here.'}
        </Sub>
        {!hasRoadmap && (
          <Actions sx={{ mt: '14px' }}>
            <Button variant="contained" component={RouterLink} to={prepLink('/roadmaps')}>Import a roadmap</Button>
          </Actions>
        )}
      </Panel>
    );
  }

  const { topic, phase } = next;
  const progress = Math.round(topic.progress_percentage ?? 0);
  const topicHref = `/roadmaps/${topic.roadmap_id}/topics/${topic.id}`;

  return (
    <Panel soft component="section" aria-labelledby="continue-title">
      <PanelHead
        eyebrow="Continue learning"
        title={topic.title}
        titleId="continue-title"
        aside={<Pill tone={topic.status === 'in_progress' ? 'accent' : 'neutral'}>{STATUS_LABEL[topic.status]}</Pill>}
      />
      <Detail>
        {phase.name}
        {topic.estimated_hours != null ? ` · ${hours(topic.estimated_hours)} estimated` : ''}
      </Detail>
      <Bar value={progress} label={`${topic.title}: ${progress}% complete`} sx={{ mt: '10px' }} />
      <Detail sx={{ mt: '7px' }}>{progress}% complete</Detail>
      {topic.learning_objective && (
        <Sub sx={{ mt: '12px', mb: 0 }}>{excerpt(topic.learning_objective)}</Sub>
      )}
      <Actions sx={{ mt: '14px' }}>
        <Button variant="contained" component={RouterLink} to={prepLink(topicHref)}>Continue</Button>
        <Button variant="outlined" component={RouterLink} to={prepLink(`${topicHref}/demonstrate`)} state={{ from: '/learn' }}>Demonstrate</Button>
      </Actions>
    </Panel>
  );
};
