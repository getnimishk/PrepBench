// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useState } from 'react';
import { Link as RouterLink, useParams, useSearchParams } from 'react-router-dom';
import { Box, Button } from '@mui/material';
import { getChapterReads, getContentPack } from '../services/api';
import { packSourceLabel, readPreviewVersion, withPreview } from '../services/packSource';
import { apiErrorMessage } from '../services/apiError';
import { usePreparation } from '../context/PreparationContext';
import type { ContentPackDetail } from '../types/contentPack';
import { ErrorState, LoadingState } from '../components/common/States';
import { Actions, Detail, Note, PageHead, Panel, PanelHead, Pill, Row } from '../components/ui/primitives';
import { usePrepLink } from '../context/usePrepLink';

/**
 * A built-in guide in the Study Library: what the pack covers, and its chapters.
 *
 * The version shown is the one the active preparation reads: its own pin, or its
 * Domain's (Domains spec §6.2), named with its source. With no preparation
 * selected, or one that doesn't read this pack, the latest version is shown
 * instead, said plainly rather than silently -- attaching later keeps the exact
 * text a learner already read.
 *
 * `?preview=<n>` reads another version before upgrading (decision 20): read-only,
 * and nothing is recorded -- no chapter marks, no attempts.
 */
export const GuidePage: React.FC = () => {
  const prepLink = usePrepLink();
  const { packId } = useParams<{ packId: string }>();
  // A Track or a Domain that reads the guide keeps its own place in it (Domains spec §6.9).
  const { active: selected, scope } = usePreparation();
  const [searchParams] = useSearchParams();
  const reads = selected?.content_packs?.find((cp) => cp.pack_id === packId) ?? null;
  const linkedVersion = reads?.pack_version ?? null;
  const asked = readPreviewVersion(searchParams);
  // Previewing the version already read is just reading it.
  const preview = asked !== null && asked !== linkedVersion ? asked : null;
  const shownVersion = preview ?? linkedVersion;
  const subjectId = selected ? scope : null;

  const [pack, setPack] = useState<ContentPackDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!packId) return undefined;
    let cancelled = false;
    setPack(null);
    setError(null);
    getContentPack(packId, shownVersion ?? undefined)
      .then((result) => { if (!cancelled) setPack(result); })
      .catch((err) => { if (!cancelled) setError(apiErrorMessage(err, '')); });
    return () => { cancelled = true; };
    // shownVersion is derived from `selected` on every render; re-fetching
    // when it changes is the point (attaching the pack should show its pinned
    // text without a manual reload).
  }, [packId, shownVersion, attempt]);

  // The chapters marked read here, in the version read here. None while previewing,
  // and none with no preparation or a guide it doesn't read. Only the latest request's
  // answer is applied, so a slow answer for another preparation never shows.
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    setReadIds(new Set());
    if (!packId || preview !== null || linkedVersion === null || subjectId === null) return undefined;
    let cancelled = false;
    getChapterReads(subjectId, packId, linkedVersion)
      .then((rows) => { if (!cancelled) setReadIds(new Set(rows.map((r) => r.chapter_id))); })
      .catch(() => { /* marks are a convenience: unknown shows as unmarked, never as read */ });
    return () => { cancelled = true; };
  }, [packId, preview, linkedVersion, subjectId]);

  if (error !== null) {
    return (
      <Box>
        <PageHead eyebrow="Study Library" title="Guide" />
        <ErrorState what="Could not load this guide." saved="nothing_to_save" detail={error} onRetry={() => setAttempt((n) => n + 1)} />
      </Box>
    );
  }

  if (!pack) {
    return (
      <Box>
        <PageHead eyebrow="Study Library" title="Guide" />
        <LoadingState label="Loading this guide…" />
      </Box>
    );
  }

  return (
    <Box>
      <PageHead eyebrow="Study Library · Guide" title={pack.title} sub={pack.summary} />

      {preview !== null && (
        <Note sx={{ mb: '16px' }}>
          Preview of version {pack.version}, read-only. Nothing is recorded while you preview: no chapter marks, no attempts.
          {linkedVersion !== null && reads && <> {selected?.name} reads {packSourceLabel(reads)}.</>}
        </Note>
      )}

      {preview === null && reads && (
        <Detail sx={{ mb: '16px' }}>Version: {packSourceLabel(reads)}</Detail>
      )}

      {preview === null && linkedVersion === null && (
        <Note sx={{ mb: '16px' }}>
          {selected
            ? `Not attached to ${selected.name} — ${selected.kind === 'domain' ? 'pin' : 'attach'} it to keep your place. Showing version ${pack.version} (the latest).`
            : `No preparation selected. Showing version ${pack.version} (the latest).`}
        </Note>
      )}

      {pack.chapters.length === 0 ? (
        <Panel><Detail>This guide has no chapters yet.</Detail></Panel>
      ) : (
        <Panel component="section" aria-labelledby="guide-chapters">
          <PanelHead title={`${pack.chapters.length} chapters`} titleId="guide-chapters">
            <Detail>Read in order the first time; each chapter stands on its own after that.</Detail>
          </PanelHead>
          {pack.chapters.map((c, i) => (
            <Row
              key={c.id}
              title={`${i + 1} · ${c.title}`}
              detail={c.summary}
              action={(
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {readIds.has(c.id) && <Pill tone="success">Read here</Pill>}
                  <Button
                    size="small"
                    variant="outlined"
                    component={RouterLink}
                    to={prepLink(withPreview(`/learn/guides/${pack.pack_id}/${c.id}`, preview))}
                    aria-label={`Read chapter ${i + 1}: ${c.title}`}
                  >
                    Read
                  </Button>
                </Box>
              )}
            />
          ))}
        </Panel>
      )}

      <Actions sx={{ mt: '16px' }}>
        {preview !== null && linkedVersion !== null && (
          <Button variant="outlined" component={RouterLink} to={prepLink(`/learn/guides/${pack.pack_id}`)}>Back to version {linkedVersion}</Button>
        )}
        <Button variant="outlined" component={RouterLink} to={prepLink('/learn')}>Back to the Study Library</Button>
      </Actions>
      <Detail sx={{ mt: '8px' }}>Source: {pack.docs_url}</Detail>
    </Box>
  );
};
