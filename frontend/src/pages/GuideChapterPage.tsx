// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useState } from 'react';
import { Link as RouterLink, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Tab, Tabs } from '@mui/material';
import { getChapterReads, markChapterRead, unmarkChapterRead } from '../services/api';
import { packSourceLabel, readPreviewVersion, withPreview } from '../services/packSource';
import { apiErrorMessage } from '../services/apiError';
import { usePreparation } from '../context/PreparationContext';
import { sectionAnchor, splitChapter } from '../services/guideChapter';
import { guideChapterPath, guideFigurePath, readTopicContext } from '../services/topicContext';
import { ChapterTopicContext } from '../components/roadmap/ChapterTopicContext';
import { experimentsFor, handsOnPath, labOf } from '../services/guidePractice';
import { Explanation } from '../components/common/Explanation';
import { GuideBlockPanel } from '../components/guide/GuideBlockPanel';
import { GuideText } from '../components/guide/scene/GuideText';
import { ErrorState, LoadingState } from '../components/common/States';
import { Actions, Detail, Good, Note, PageHead, Panel, PanelHead, Pill, Section } from '../components/ui/primitives';
import { usePrepLink } from '../context/usePrepLink';
import { useGuidePack } from '../hooks/useGuidePack';

/**
 * One chapter of a built-in guide, read in the Study Library.
 *
 * A chapter links to the Learning Lab scenarios that practise it: the ones
 * written for this chapter, and any the pack names in its practice links.
 * Only written scenarios are linked -- a planned one can't be opened.
 *
 * "Mark read here" records the chapter as read in the active preparation, in the
 * version it reads (decision 21): another preparation, or another version, shows
 * it unread. A mark is activity, never evidence, and never changes a topic.
 * Under `?preview=<n>` (decision 20) nothing is recorded and nothing that records
 * is offered: no mark, no practice links.
 */
export const GuideChapterPage: React.FC = () => {
  const prepLink = usePrepLink();
  const { packId, chapterId } = useParams<{ packId: string; chapterId: string }>();
  // A Track or a Domain that reads the guide keeps its own place in it (Domains spec §6.9).
  const { active: selected, scope } = usePreparation();
  const [searchParams] = useSearchParams();
  const { hash } = useLocation();
  // The topic this chapter was opened from, if any; carried through previous/next.
  const topicContext = readTopicContext(searchParams);
  const reads = selected?.content_packs?.find((cp) => cp.pack_id === packId) ?? null;
  const linkedVersion = reads?.pack_version ?? null;
  const asked = readPreviewVersion(searchParams);
  const preview = asked !== null && asked !== linkedVersion ? asked : null;
  const shownVersion = preview ?? linkedVersion;
  const subjectId = selected ? scope : null;
  // A mark is possible only in a preparation that reads this guide, at the version it reads.
  const canMark = preview === null && linkedVersion !== null && subjectId !== null;

  const { pack, error, retry } = useGuidePack(packId, shownVersion);
  const [view, setView] = useState<'chapter' | 'alignment'>('chapter');

  // A section asked for from the topic strip, scrolled to once the chapter text is showing.
  const [pendingSection, setPendingSection] = useState<string | null>(null);

  // A new chapter starts on its text, whichever tab the last one was left on.
  useEffect(() => { setView('chapter'); }, [chapterId]);

  // An address naming a section (back from a figure's page) opens the chapter there.
  useEffect(() => {
    if (pack && /^#block-\d+$/.test(hash)) setPendingSection(hash.slice(1));
  }, [pack, chapterId, hash]);

  useEffect(() => {
    if (!pendingSection || view !== 'chapter') return;
    const target = document.getElementById(pendingSection);
    if (target) {
      target.scrollIntoView?.({ block: 'start' });
      window.history.replaceState(window.history.state, '', `#${pendingSection}`);
    }
    setPendingSection(null);
  }, [pendingSection, view]);

  const openSection = (anchorId: string) => {
    setView('chapter');
    setPendingSection(anchorId);
  };

  // Whether this chapter is marked read here: null while unknown. Only the latest
  // request's answer is applied (a slow answer for the last chapter or preparation is dropped).
  const [isRead, setIsRead] = useState<boolean | null>(null);
  const [markBusy, setMarkBusy] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);
  useEffect(() => {
    setIsRead(null);
    setMarkError(null);
    if (!packId || !chapterId || !canMark || linkedVersion === null || subjectId === null) return undefined;
    let cancelled = false;
    getChapterReads(subjectId, packId, linkedVersion)
      .then((rows) => { if (!cancelled) setIsRead(rows.some((r) => r.chapter_id === chapterId)); })
      .catch(() => { /* unknown: offer nothing rather than guess */ });
    return () => { cancelled = true; };
  }, [packId, chapterId, canMark, linkedVersion, subjectId]);

  const toggleRead = async () => {
    if (!packId || !chapterId || linkedVersion === null || subjectId === null || isRead === null) return;
    setMarkBusy(true);
    setMarkError(null);
    try {
      if (isRead) await unmarkChapterRead(subjectId, packId, linkedVersion, chapterId);
      else await markChapterRead(subjectId, packId, linkedVersion, chapterId);
      setIsRead(!isRead);
    } catch (err) {
      setMarkError(apiErrorMessage(err, 'Could not save the mark. Nothing changed.'));
    } finally {
      setMarkBusy(false);
    }
  };

  if (error !== null) {
    return (
      <Box>
        <PageHead eyebrow="Study Library" title="Chapter" />
        <ErrorState what="Could not load this chapter." saved="nothing_to_save" detail={error} onRetry={retry} />
      </Box>
    );
  }

  if (!pack) {
    return (
      <Box>
        <PageHead eyebrow="Study Library" title="Chapter" />
        <LoadingState label="Loading this chapter…" />
      </Box>
    );
  }

  const index = pack.chapters.findIndex((c) => c.id === chapterId);
  const chapter = index >= 0 ? pack.chapters[index] : null;

  if (!chapter) {
    return (
      <Box>
        <PageHead eyebrow="Study Library" title="Chapter not found" />
        <Actions><Button variant="outlined" component={RouterLink} to={prepLink(`/learn/guides/${pack.pack_id}`)}>Back to {pack.title}</Button></Actions>
      </Box>
    );
  }

  const { alignment, body } = splitChapter(chapter);

  const prev = pack.chapters[index - 1];
  const next = pack.chapters[index + 1];

  const written = pack.scenario_levels.flatMap((l) => l.scenarios).filter((s) => s.content);
  const own = written.filter((s) => s.chapter === chapter.id);
  const linked = chapter.practice_links
    .map((l) => written.find((s) => s.id === l.scenario_id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s) && !own.includes(s!));
  const practice = [...new Set([...own, ...linked])];
  const scenarioPath = (id: string) => `/scenarios/${pack.pack_id}/${id}`;
  const lab = labOf(pack.pack_id);
  const experiments = experimentsFor(pack, chapter.id);
  const handsOn = (pack.labs ?? []).filter((l) => l.chapter === chapter.id);
  // Each section's heading and its anchor on this page, so the topic strip can link straight to it.
  const sectionAnchors = body.flatMap((b, i) => (b.heading ? [{ heading: b.heading, id: sectionAnchor(i) }] : []));

  return (
    <Box>
      <PageHead
        eyebrow={<RouterLink to={prepLink(`/learn/guides/${pack.pack_id}`)} style={{ color: 'inherit' }}>{pack.title}</RouterLink>}
        title={`${index + 1} · ${chapter.title}`}
        sub={chapter.summary}
        actions={preview === null && practice.length > 0 && (
          <Button variant="contained" color="ink" component={RouterLink} to={prepLink(scenarioPath(practice[0].id))}>Practise this</Button>
        )}
      />

      {topicContext && packId && chapterId && (
        <ChapterTopicContext packId={packId} chapterId={chapterId} context={topicContext} sectionAnchors={sectionAnchors} onOpenSection={openSection} />
      )}

      {preview !== null && (
        <Note sx={{ mb: '16px' }}>
          Preview of version {pack.version}, read-only. Nothing is recorded while you preview: no chapter marks, no attempts.
          {reads && <> {selected?.name} reads {packSourceLabel(reads)}.</>}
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

      {alignment && (
        <Tabs
          value={view}
          onChange={(_, v: 'chapter' | 'alignment') => setView(v)}
          aria-label="Chapter views"
          sx={{ mb: '16px', borderBottom: 1, borderColor: 'divider' }}
        >
          <Tab value="chapter" label="Chapter" id="chapter-tab-chapter" aria-controls="chapter-panel" />
          <Tab value="alignment" label="Roadmap alignment" id="chapter-tab-alignment" aria-controls="chapter-panel" />
        </Tabs>
      )}

      <Box id="chapter-panel" sx={{ '& [id^="block-"]': { scrollMarginTop: '40px' } }} role={alignment ? 'tabpanel' : undefined} aria-labelledby={alignment ? `chapter-tab-${view}` : undefined}>
      {alignment && view === 'alignment' && (
        <Section sx={{ mt: 0 }}>
          <Panel component="section" aria-labelledby="alignment-title">
            <PanelHead title="Roadmap alignment" titleId="alignment-title" />
            {/* The pack writes the labels as *italic*, which Explanation does not draw: show them bold. */}
            <Explanation
              text={(alignment.md ?? '').replace(/(?<!\*)\*([A-Za-z][A-Za-z ]*:)\*(?!\*)/g, '**$1**')}
              variant="body1"
            />
          </Panel>
        </Section>
      )}

      {view === 'chapter' && body.map((b, i) => (
        <GuideBlockPanel key={b.heading ?? i} block={b} anchor={sectionAnchor(i)} of={chapter.title} first={i === 0}>
          {b.md && (
            <GuideText
              md={b.md}
              figureHref={(id) => prepLink(withPreview(guideFigurePath(pack.pack_id, chapter.id, id, topicContext), preview))}
              // The browser's Back then returns to this section, not to the top of the chapter.
              onOpenFigure={() => window.history.replaceState(window.history.state, '', `#${sectionAnchor(i)}`)}
            />
          )}
        </GuideBlockPanel>
      ))}
      </Box>

      <Section>
        {canMark && isRead !== null && (
          <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', mb: '14px' }}>
            {isRead ? (
              <>
                <Pill tone="success">Read here</Pill>
                <Button variant="text" size="small" disabled={markBusy} onClick={() => void toggleRead()}>Undo</Button>
              </>
            ) : (
              <Button variant="outlined" size="small" disabled={markBusy} onClick={() => void toggleRead()}>Mark read here</Button>
            )}
            <Detail>A note for you only: marking a chapter read doesn&apos;t complete a topic.</Detail>
          </Box>
        )}
        {markError && <Alert severity="error" sx={{ mb: '14px' }}>{markError}</Alert>}
        {preview === null && practice.length > 0 && (
          <Good sx={{ mb: '14px' }}>
            Practise it in the Learning Lab:{' '}
            {practice.map((s, i) => (
              <React.Fragment key={s.id}>
                {i > 0 && ', '}
                <RouterLink to={prepLink(scenarioPath(s.id))}>scenario {s.number}, {s.title}</RouterLink>
              </React.Fragment>
            ))}.
          </Good>
        )}
        {preview === null && experiments.length > 0 && (
          <Good sx={{ mb: '14px' }}>
            Explore it in the {lab?.name}:{' '}
            {experiments.map((e, i) => (
              <React.Fragment key={e.slug}>
                {i > 0 && ', '}
                <RouterLink to={prepLink(`${lab?.basePath}/${e.slug}`)}>{e.title}</RouterLink>
              </React.Fragment>
            ))}.
          </Good>
        )}
        {preview === null && lab && handsOn.length > 0 && (
          <Good sx={{ mb: '14px' }}>
            Try it on your own installation:{' '}
            {handsOn.map((l, i) => (
              <React.Fragment key={l.id}>
                {i > 0 && ', '}
                <RouterLink to={prepLink(handsOnPath(lab, l.id))}>{l.title}</RouterLink>
              </React.Fragment>
            ))}.
          </Good>
        )}
        <Actions>
          {prev && <Button variant="outlined" component={RouterLink} to={prepLink(withPreview(guideChapterPath(pack.pack_id, prev.id, topicContext), preview))}>Previous: {prev.title}</Button>}
          {next && <Button variant="outlined" component={RouterLink} to={prepLink(withPreview(guideChapterPath(pack.pack_id, next.id, topicContext), preview))}>Next: {next.title}</Button>}
          <Button variant="text" component={RouterLink} to={prepLink(withPreview(`/learn/guides/${pack.pack_id}`, preview))}>All chapters</Button>
        </Actions>
        <Detail sx={{ mt: '8px' }}>Source: {pack.docs_url}</Detail>
      </Section>
    </Box>
  );
};
