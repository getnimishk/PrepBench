// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button } from '@mui/material';
import { getRoadmap, getScopedRoadmaps } from '../services/api';
import { apiErrorMessage } from '../services/apiError';
import { usePreparation } from '../context/PreparationContext';
import type { RoadmapDetail, RoadmapSummary } from '../types/roadmap';
import { ErrorState, LoadingState } from '../components/common/States';
import { Grid, PageHead, Panel, PanelHead, Section, Sub } from '../components/ui/primitives';
import { chooseRoadmap } from '../services/roadmapChoice';
import { usePrepLink } from '../context/usePrepLink';
import { topicToContinue, GuideReader } from '../components/study/studyTopics';
import { RecommendedPanel, ContinuePanel } from '../components/study/StudyNext';
import { RelevantGuideSection, ReferenceSheetsSection } from '../components/study/StudyGuides';
import { PracticeSection, DemonstrateSection, RoadmapPanel } from '../components/study/StudyPractice';

export { chooseRoadmap, topicToContinue };

/**
 * The Study Library: the user's learning workspace.
 *
 * Answers: “What should I study now, and how do I learn/prove it?”
 *
 * Information architecture order:
 *   1. Recommended       weakest area from readiness figures
 *   2. Continue Learning topic in progress or next not started
 *   3. Relevant Guide    attached guide packs and mapped chapters from active topic
 *   4. Reference Material reference sheets from roadmaps (concepts, models, courses)
 *   5. Practice          weak area drills, spaced review, question bank, mock exam
 *   6. Demonstrate       prove learning against criteria unprompted
 *   7. Roadmap Progress  overarching roadmap progress anchoring the learning
 */
export const StudyLibraryPage: React.FC = () => {
  const prepLink = usePrepLink();
  // A Track or a Domain (Domains spec §6.9); `track` is set only for a Track, for what is scored.
  const { active, scope, capabilities, loading: loadingPreparation } = usePreparation();
  const selected = active;
  const track = active?.track ?? null;
  const reader: GuideReader | null = active ? {
    key: `${active.ref.kind}:${active.ref.id}`, name: active.name, kind: active.kind,
    content_packs: active.content_packs, learning_domain_id: track?.learning_domain_id ?? null,
  } : null;
  const [chosen, setChosen] = useState<{ roadmap: RoadmapSummary; linked: boolean } | null>(null);
  const [detail, setDetail] = useState<RoadmapDetail | null>(null);
  const [loadingRoadmap, setLoadingRoadmap] = useState(true);
  const [roadmapError, setRoadmapError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const subjectId = scope;

  useEffect(() => {
    if (loadingPreparation) return undefined;
    let cancelled = false;
    setLoadingRoadmap(true);
    setRoadmapError(null);
    (async () => {
      try {
        const pick = chooseRoadmap(await getScopedRoadmaps(subjectId), subjectId);
        const full = pick ? await getRoadmap(pick.roadmap.id, subjectId) : null;
        if (cancelled) return;
        setChosen(pick);
        setDetail(full);
      } catch (err) {
        if (!cancelled) setRoadmapError(apiErrorMessage(err, ''));
      } finally {
        if (!cancelled) setLoadingRoadmap(false);
      }
    })();
    return () => { cancelled = true; };
  }, [subjectId, loadingPreparation, attempt]);

  const activeTopic = detail ? topicToContinue(detail)?.topic ?? null : null;

  return (
    <Box>
      <PageHead
        eyebrow={selected ? `${selected.name} · Learning Workspace` : 'Learning Workspace'}
        title="Study Library"
        sub="What to study now, and how to learn and prove it."
        actions={(
          <>
            <Button variant="outlined" component={RouterLink} to={prepLink('/roadmaps')}>Roadmaps</Button>
            {chosen && (
              <Button variant="outlined" component={RouterLink} to={prepLink(`/roadmaps/${chosen.roadmap.id}`)}>
                Active Plan ({chosen.roadmap.title})
              </Button>
            )}
          </>
        )}
      />

      {/* 1. Recommended & 2. Continue Learning */}
      <Section>
        <Grid columns={2}>
          <RecommendedPanel
            preparation={track}
            domainName={active?.kind === 'domain' ? active.name : null}
            loadingPreparation={loadingPreparation}
            activeRoadmap={detail}
          />
          {loadingRoadmap || loadingPreparation ? (
            <Panel soft component="section" aria-label="Continue learning">
              <LoadingState label="Loading your roadmap…" />
            </Panel>
          ) : roadmapError !== null ? (
            <Panel soft component="section" aria-label="Continue learning">
              <ErrorState what="Could not load your roadmaps." saved="nothing_to_save" detail={roadmapError} onRetry={retry} />
            </Panel>
          ) : (
            <ContinuePanel detail={detail} hasRoadmap={chosen !== null} />
          )}
        </Grid>
      </Section>

      {/* 3. Relevant Guide (curated mapped curriculum for active topic + content packs) */}
      <RelevantGuideSection preparation={reader} activeTopic={activeTopic} />

      {/* 4. Reference Material */}
      <ReferenceSheetsSection scope={scope} />

      {/* 5. Practice */}
      <PracticeSection
        preparation={active ? { id: active.ref.id, name: active.name } : null}
        weakestArea={track?.readiness.weakest_domain}
        caps={capabilities}
      />

      {/* 6. Demonstrate */}
      <DemonstrateSection detail={detail} hasRoadmap={chosen !== null} />

      {/* 7. Roadmap Progress */}
      <Section>
        {loadingRoadmap || loadingPreparation ? null : roadmapError !== null ? null : detail && chosen ? (
          <RoadmapPanel detail={detail} linked={chosen.linked} preparation={selected} />
        ) : (
          <Panel component="section" aria-labelledby="roadmap-title">
            <PanelHead
              eyebrow="Roadmap Progress"
              title="No roadmap yet"
              titleId="roadmap-title"
              aside={<Button variant="contained" color="ink" component={RouterLink} to={prepLink('/roadmaps')}>Open Roadmaps</Button>}
            />
            <Sub sx={{ mb: 0 }}>
              A roadmap is a plan of phases and topics, imported from Excel, CSV, JSON or Markdown — one row per topic.
              {selected ? ` Link one to ${selected.name} and its progress shows here.` : ''}
            </Sub>
          </Panel>
        )}
      </Section>
    </Box>
  );
};
