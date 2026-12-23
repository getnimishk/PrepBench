// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

// What there is to read: the attached guides, the chapters for the current topic, the reference sheets.

import React, { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Link, Typography } from '@mui/material';
import { getContentPack, getReferenceSheets } from '../../services/api';
import { apiErrorMessage } from '../../services/apiError';
import type { Scope } from '../../services/scope';
import type { ContentPackDetail } from '../../types/contentPack';
import type { ReferenceSheet, RoadmapTopic } from '../../types/roadmap';
import { ErrorState } from '../common/States';
import { Actions, Detail, Note, Panel, PanelHead, Pill, Row, Section } from '../ui/primitives';
import { classifyResource } from '../../utils/resourceClassification';
import { usePrepLink } from '../../context/usePrepLink';
import { GuideReader } from './studyTopics';

/** One attached pack's chapters, each with a way to read it. */
const GuidePackPanel: React.FC<{ pack: ContentPackDetail }> = ({ pack }) => {
  const prepLink = usePrepLink();
  return (
    <Panel component="section" aria-labelledby={`guide-${pack.pack_id}`}>
      <PanelHead
        eyebrow="Relevant Guide"
        title={pack.title}
        titleId={`guide-${pack.pack_id}`}
        aside={<Button variant="outlined" component={RouterLink} to={prepLink(`/learn/guides/${pack.pack_id}`)}>All chapters</Button>}
      >
        <Detail>{pack.chapters.length} chapters · Shared study reference material</Detail>
      </PanelHead>
      {pack.chapters.map((c, i) => (
        <Row
          key={c.id}
          title={`${i + 1} · ${c.title}`}
          detail={c.summary}
          action={(
            <Button
              size="small"
              variant="outlined"
              component={RouterLink}
              to={prepLink(`/learn/guides/${pack.pack_id}/${c.id}`)}
              aria-label={`Read chapter ${i + 1}: ${c.title}`}
            >
              Read
            </Button>
          )}
        />
      ))}
    </Panel>
  );
};

export const RelevantGuideSection: React.FC<{
  preparation: GuideReader | null;
  activeTopic?: RoadmapTopic | null;
}> = ({ preparation, activeTopic }) => {
  const prepLink = usePrepLink();
  const mapped = activeTopic?.mapped_chapters ?? [];
  const links = preparation?.content_packs ?? [];
  const [packs, setPacks] = useState<ContentPackDetail[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPacks([]);
    setError(null);
    if (links.length === 0) return undefined;
    let cancelled = false;
    Promise.all(links.map((cp) => getContentPack(cp.pack_id, cp.pack_version)))
      .then((result) => { if (!cancelled) setPacks(result); })
      .catch((err) => { if (!cancelled) setError(apiErrorMessage(err, '')); });
    return () => { cancelled = true; };
  }, [preparation?.key, links.length]);

  if (mapped.length === 0 && links.length === 0) {
    // A certification reads guides only through its Domain (Domains spec, decision 6),
    // so a standalone one is told where its guide would come from.
    if (preparation?.kind !== 'certification') return null;
    return (
      <Section>
        <Note>
          {preparation.learning_domain_id
            ? `${preparation.name} reads its guides through its Domain, which pins none yet. Pin one on the `
            : `${preparation.name} has no guide. A certification reads guides through its Domain: put it in one on the `}
          <Link component={RouterLink} to={prepLink('/domains')}>Domains</Link>
          {' screen.'}
        </Note>
      </Section>
    );
  }

  return (
    <Section>
      {mapped.length > 0 && (
        <Panel component="section" aria-labelledby="relevant-guide-topic-title" sx={{ mb: packs.length > 0 ? '16px' : 0 }}>
          <PanelHead
            eyebrow={`Relevant Guide · ${mapped[0].pack_title}`}
            title={activeTopic ? `Study Guide for ${activeTopic.title}` : mapped[0].chapter_title}
            titleId="relevant-guide-topic-title"
            aside={mapped.length === 1 && mapped[0].coverage ? (
              <Pill tone="success">{mapped[0].coverage} Coverage</Pill>
            ) : undefined}
          >
            <Detail>
              Curated built-in study guide mapped to your active roadmap topic.
            </Detail>
          </PanelHead>
          <Box sx={{ display: 'grid', gap: '12px', mt: '14px' }}>
            {mapped.map((ch) => (
              <Box
                key={ch.chapter_id}
                sx={{
                  p: '14px 16px',
                  borderRadius: 1,
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                  <Box sx={{ flex: 1, minWidth: 260 }}>
                    <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
                      Chapter {ch.chapter_number} · {ch.chapter_title}
                    </Typography>
                    {ch.chapter_summary && (
                      <Typography variant="body2" color="text.secondary" sx={{ mt: '4px' }}>
                        {ch.chapter_summary}
                      </Typography>
                    )}
                  </Box>
                  <Actions>
                    <Button
                      variant="contained"
                      color="ink"
                      component={RouterLink}
                      to={prepLink(`/learn/guides/${ch.pack_id}/${ch.chapter_id}`)}
                      aria-label={`Read chapter ${ch.chapter_number}: ${ch.chapter_title}`}
                    >
                      Read Chapter {ch.chapter_number}
                    </Button>
                  </Actions>
                </Box>
                {ch.relevant_sections && (
                  <Detail sx={{ mt: '10px' }}>
                    <strong>Relevant sections:</strong> {ch.relevant_sections}
                  </Detail>
                )}
                {ch.learning_evidence && (
                  <Detail sx={{ mt: '6px', color: 'success.dark' }}>
                    <strong>Learning evidence:</strong> {ch.learning_evidence}
                  </Detail>
                )}
              </Box>
            ))}
          </Box>
        </Panel>
      )}

      {error !== null ? (
        <Panel component="section" aria-label="Guide">
          <ErrorState what="Could not load your guide." saved="nothing_to_save" detail={error} />
        </Panel>
      ) : packs.length > 0 && (
        <Box sx={{ display: 'grid', gap: '16px' }}>
          {packs.map((pack) => <GuidePackPanel key={pack.pack_id} pack={pack} />)}
        </Box>
      )}
    </Section>
  );
};

/** The selected preparation's reference sheets, each linking to its Roadmaps tab. */
export const ReferenceSheetsSection: React.FC<{ scope: Scope }> = ({ scope }) => {
  const prepLink = usePrepLink();
  const [sheets, setSheets] = useState<ReferenceSheet[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const preparationId = scope;

  useEffect(() => {
    setSheets([]);
    setError(null);
    if (preparationId === null) return undefined;
    let cancelled = false;
    getReferenceSheets(preparationId)
      .then((result) => { if (!cancelled) setSheets(result); })
      .catch((err) => { if (!cancelled) setError(apiErrorMessage(err, '')); });
    return () => { cancelled = true; };
  }, [preparationId, attempt]);

  if (error !== null) {
    return (
      <Section>
        <Panel component="section" aria-label="Your reference sheets">
          <ErrorState
            what="Could not load your reference sheets."
            saved="nothing_to_save"
            detail={error}
            onRetry={() => setAttempt((n) => n + 1)}
          />
        </Panel>
      </Section>
    );
  }
  if (sheets.length === 0) return null;

  return (
    <Section>
      <Panel component="section" aria-labelledby="reference-sheets-title">
        <PanelHead eyebrow="Reference Material" title="Your reference sheets" titleId="reference-sheets-title">
          <Detail>{sheets.length} {sheets.length === 1 ? 'sheet' : 'sheets'} from your roadmaps — concepts, comparisons, and mental models to study from</Detail>
        </PanelHead>
        {sheets.map((sheet) => {
          const kind = classifyResource(sheet.name, 'reference');
          return (
            <Row
              key={sheet.resource_id}
              title={sheet.name}
              detail={sheet.roadmap_title}
              middle={<Pill tone={kind.tone}>{kind.label}</Pill>}
              action={(
                <Button
                  size="small"
                  variant="outlined"
                  component={RouterLink}
                  to={prepLink(`/roadmaps/${sheet.roadmap_id}?resource=${sheet.resource_id}`)}
                  aria-label={`Open ${sheet.name} in ${sheet.roadmap_title}`}
                >
                  Open
                </Button>
              )}
            />
          );
        })}
      </Panel>
    </Section>
  );
};
