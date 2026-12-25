// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { Box, Button } from '@mui/material';
import { LabGate } from '../components/adfLab/AdfLabGate';
import { Explanation } from '../components/common/Explanation';
import { ErrorState, LoadingState } from '../components/common/States';
import { GuideBlockPanel } from '../components/guide/GuideBlockPanel';
import { Actions, Note, PageHead } from '../components/ui/primitives';
import type { ActiveContext } from '../context/PreparationContext';
import { usePrepLink } from '../context/usePrepLink';
import { useGuidePack } from '../hooks/useGuidePack';
import type { LabSpec } from '../services/adfLab/lab';
import { sectionAnchor } from '../services/guideChapter';
import { handsOnPath } from '../services/guidePractice';
import { KAFKA_LAB } from '../services/kafkaLab/lab';

/** A lab's answers and expected results stay closed, so the learner predicts first. */
const GIVES_THE_ANSWER = /^Answers$|: What you should see$/;

/**
 * A hands-on lab: steps the learner runs on their own installation. PrepBench runs nothing and
 * records nothing. Its text comes with the guide version the preparation reads.
 */
const HandsOnLab: React.FC<{ lab: LabSpec; prep: ActiveContext }> = ({ lab, prep }) => {
  const prepLink = usePrepLink();
  const { labId } = useParams<{ labId: string }>();
  const { pack, error, retry } = useGuidePack(
    lab.packId, prep.content_packs?.find((cp) => cp.pack_id === lab.packId)?.pack_version ?? null,
  );
  if (error !== null || !pack) {
    return (
      <Box>
        <PageHead eyebrow={lab.name} title="Hands-on lab" />
        {error !== null
          ? <ErrorState what="Could not load this lab." saved="nothing_to_save" detail={error} onRetry={retry} />
          : <LoadingState label="Loading this lab…" />}
      </Box>
    );
  }
  const labs = pack.labs ?? [];
  const at = labs.findIndex((l) => l.id === labId);
  const own = labs[at];
  const hub = prepLink(lab.basePath);
  if (!own) {
    return (
      <Box>
        <PageHead eyebrow={lab.name} title="Lab not found" />
        <Actions><Button variant="outlined" component={RouterLink} to={hub}>Back to the {lab.name}</Button></Actions>
      </Box>
    );
  }
  const chapterAt = pack.chapters.findIndex((c) => c.id === own.chapter);
  const next = labs[at + 1];
  return (
    <Box>
      <PageHead
        eyebrow={<RouterLink to={hub} style={{ color: 'inherit' }}>{`${lab.name} · Hands-on lab, about ${own.minutes} minutes`}</RouterLink>}
        title={`Lab ${at + 1} · ${own.title}`}
        sub={own.summary}
      />
      <Note sx={{ mb: '16px' }}>You run these steps on your own installation. PrepBench doesn&apos;t run or record anything.</Note>
      {own.blocks.map((b, i) => (
        <GuideBlockPanel key={`${own.id}-${b.heading ?? i}`} hidden={GIVES_THE_ANSWER.test(b.heading ?? '')} block={b} anchor={sectionAnchor(i)} of={own.title} first={i === 0}>
          {b.md && <Explanation text={b.md} variant="body1" guide />}
        </GuideBlockPanel>
      ))}
      <Actions sx={{ mt: '16px' }}>
        {next && <Button variant="outlined" component={RouterLink} to={prepLink(handsOnPath(lab, next.id))}>Next lab: {next.title}</Button>}
        {chapterAt >= 0 && (
          <Button variant="outlined" component={RouterLink} to={prepLink(`/learn/guides/${pack.pack_id}/${own.chapter}`)}>Re-read chapter {chapterAt + 1}</Button>
        )}
        <Button variant="text" component={RouterLink} to={hub}>Back to the {lab.name}</Button>
      </Actions>
    </Box>
  );
};

/** /lab/kafka/hands-on/:labId */
export const KafkaHandsOnLabPage: React.FC = () => (
  <LabGate lab={KAFKA_LAB} title="Hands-on lab">{(prep) => <HandsOnLab lab={KAFKA_LAB} prep={prep} />}</LabGate>
);
