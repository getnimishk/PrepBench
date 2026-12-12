// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { guideChapterPath } from '../services/topicContext';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, Link, Stack, TextField, Typography,
  Checkbox, FormControlLabel,
} from '@mui/material';
import { Plus, Sparkles } from 'lucide-react';
import {
  addTopicGuideSection, deleteTopicGuideSection, draftTopicGuide, getRoadmap, getTopicGuide,
  setTopicGuideSectionRead, shareTopicGuideSection, updateTopicGuideSection,
} from '../services/api';
import { SharedEditConfirm } from '../components/roadmap/SharedEditConfirm';
import { needsSharedConfirm } from '../services/curriculumEdits';
import { usePreparation } from '../context/PreparationContext';
import { apiErrorMessage, loadFailed } from '../services/apiError';
import type {
  RoadmapDetail, TopicGuide, TopicGuideSection, TopicGuideSectionWrite,
} from '../types/roadmap';
import { LoadingState } from '../components/common/States';
import {
  Actions, Bar, Detail, Eyebrow, Good, Grid, Note, PageHead, Panel, PanelHead, Pill, Row, Section, Sub,
} from '../components/ui/primitives';
import { GuideMarkdown } from '../components/guide/GuideMarkdown';
import { MONO_STACK } from '../theme/tokens';
import { usePrepLink } from '../context/usePrepLink';

/**
 * A topic's study guide.
 *
 * The prototype drew this as fixed text: five hardcoded headings, the same Scrum
 * paragraph under each, a made-up "2 of 5 complete" and a "Mark complete" that did
 * nothing. Here every section is real -- drafted by the configured AI or written by
 * the learner -- and every change is saved.
 *
 * What the page says about its own content matters as much as the content. An AI
 * draft is labelled as one, and stays labelled after an edit. With no AI set up
 * the draft button says so rather than producing placeholder text. And reading a
 * section is recorded but never claimed as completing the topic: the way on is the
 * Demonstrate step, which is offered at the end.
 */

const EMPTY: TopicGuideSectionWrite = {
  title: '', body: '', example: '', common_mistake: '', check_question: '', check_answer: '',
};

/** Who wrote this section, told truthfully: the learner, an AI draft, or course material
 *  (Phase 7, D2). An AI draft or a course lesson stays one after an edit, and says so. */
function provenance(section: TopicGuideSection): string {
  if (section.source === 'ai') {
    const by = section.generated_by ? ` (${section.generated_by})` : '';
    return section.edited_at ? `Drafted by AI${by}, edited by you` : `Drafted by AI${by} — check it against what you know`;
  }
  if (section.source === 'course') return section.edited_at ? 'Course lesson, edited by you' : 'Course lesson';
  return 'Written by you';
}

const blankToNull = (value?: string | null) => (value && value.trim() ? value.trim() : null);

export const TopicGuidePage: React.FC = () => {
  const prepLink = usePrepLink();
  const { roadmapId, topicId } = useParams<{ roadmapId: string; topicId: string }>();
  const rid = Number(roadmapId);
  const tid = Number(topicId);
  const navigate = useNavigate();
  // Shared sections are the roadmap's own, seen by every preparation using it; reads
  // and private sections are the picked preparation's enrolment (Domains, phase B).
  const { scope, active: picked } = usePreparation();
  const pickedName = picked?.name ?? 'this preparation';

  const [roadmap, setRoadmap] = useState<RoadmapDetail | null>(null);
  const [guide, setGuide] = useState<TopicGuide | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ severity: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [drafting, setDrafting] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<'write' | 'preview'>('write');
  const [editing, setEditing] = useState<TopicGuideSection | null>(null);
  // Whether the section being edited is a course lesson -- the learner can say so of one
  // section at a time (or take it back). Never offered for an AI draft.
  const [courseLesson, setCourseLesson] = useState(false);
  const [form, setForm] = useState<TopicGuideSectionWrite>(EMPTY);
  const [saving, setSaving] = useState(false);
  // A save refused because the section changed elsewhere since the editor opened (409).
  const [staleError, setStaleError] = useState<string | null>(null);
  const [confirmShared, setConfirmShared] = useState(false);

  const [checkAnswer, setCheckAnswer] = useState('');
  const [checkRevealed, setCheckRevealed] = useState(false);

  const load = useCallback(async () => {
    try {
      const [detail, g] = await Promise.all([getRoadmap(rid, scope), getTopicGuide(rid, tid, scope)]);
      setRoadmap(detail);
      setGuide(g);
      setLoadError(null);
      setActiveId((current) =>
        current && g.sections.some((s) => s.id === current) ? current : (g.sections[0]?.id ?? null));
    } catch (err) {
      setLoadError(loadFailed('Could not load this study guide', err));
    }
  }, [rid, tid, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  // A fresh self-check for each section.
  useEffect(() => {
    setCheckAnswer('');
    setCheckRevealed(false);
  }, [activeId]);

  const topic = useMemo(() => {
    if (!roadmap) return null;
    for (const phase of roadmap.phases) {
      const found = phase.topics.find((t) => t.id === tid);
      if (found) return found;
    }
    return null;
  }, [roadmap, tid]);

  const sections = guide?.sections ?? [];
  const activeIndex = sections.findIndex((s) => s.id === activeId);
  const active = activeIndex >= 0 ? sections[activeIndex] : null;

  const draft = async () => {
    setDrafting(true);
    setNotice(null);
    try {
      const result = await draftTopicGuide(rid, tid, scope);
      setGuide(result.guide);
      setNotice({
        severity: result.status === 'drafted' ? 'success' : result.status === 'unavailable' ? 'info' : 'error',
        text: result.message,
      });
      if (result.status === 'drafted' && !activeId) setActiveId(result.guide.sections[0]?.id ?? null);
    } catch (err) {
      setNotice({ severity: 'error', text: apiErrorMessage(err, 'Could not reach the server. Nothing was drafted.') });
    } finally {
      setDrafting(false);
    }
  };

  const openEditor = (section: TopicGuideSection | null) => {
    setEditing(section);
    setStaleError(null);
    setCourseLesson(section?.source === 'course');
    setEditorTab('write');
    setForm(section ? {
      title: section.title,
      body: section.body,
      example: section.example ?? '',
      common_mistake: section.common_mistake ?? '',
      check_question: section.check_question ?? '',
      check_answer: section.check_answer ?? '',
    } : EMPTY);
    setEditorOpen(true);
  };

  // The picked preparation's enrolment, when it has started the roadmap. A read is
  // recorded there, and a new section is written there privately (spec §6.7) until
  // shared; with none, there is nowhere to record a read, and the button says why.
  const readEnrolment = roadmap?.status_here === 'active' ? guide?.enrolment_id ?? null : null;

  // A shared section is the roadmap's, seen by every preparation using it: with two or
  // more, an edit asks first, naming them (Domains spec §6.5). A private one is yours.
  const askToSave = () => {
    if (editing && editing.enrolment_id == null && needsSharedConfirm(roadmap?.used_by)) setConfirmShared(true);
    else void saveSection();
  };

  /** Discard the edit and open the section as it now reads. */
  const reloadSection = async () => {
    if (!editing) return;
    try {
      const g = await getTopicGuide(rid, tid, scope);
      setGuide(g);
      const fresh = g.sections.find((x) => x.id === editing.id);
      if (fresh) openEditor(fresh);
      else { setEditorOpen(false); setNotice({ severity: 'info', text: 'That section has been deleted.' }); }
    } catch (err) {
      setStaleError(apiErrorMessage(err, 'Could not load the section.'));
    }
  };

  const saveSection = async () => {
    setConfirmShared(false);
    setSaving(true);
    const payload: TopicGuideSectionWrite = {
      title: form.title.trim(),
      body: form.body.trim(),
      example: blankToNull(form.example),
      common_mistake: blankToNull(form.common_mistake),
      check_question: blankToNull(form.check_question),
      check_answer: blankToNull(form.check_answer),
      // Sent only when the learner changed it: an edit otherwise keeps its source.
      ...(editing && editing.source !== 'ai' && (editing.source === 'course') !== courseLesson
        ? { source: courseLesson ? 'course' as const : 'learner' as const }
        : {}),
      // A new section is this preparation's own until the learner shares it.
      ...(!editing && readEnrolment != null ? { enrolment_id: readEnrolment } : {}),
      // The revision the edit is based on: a stale one changes nothing (409).
      ...(editing ? { revision: editing.revision ?? 1 } : {}),
    };
    try {
      const saved = editing
        ? await updateTopicGuideSection(rid, tid, editing.id, payload, scope)
        : await addTopicGuideSection(rid, tid, payload, scope);
      setEditorOpen(false);
      await load();
      setActiveId(saved.id);
      setNotice(null);
    } catch (err) {
      if ((err as { response?: { status?: number } })?.response?.status === 409) {
        setStaleError(apiErrorMessage(err, 'This section was changed somewhere else, so your edit was not saved.'));
      } else {
        setNotice({ severity: 'error', text: apiErrorMessage(err, 'Could not save the section. Nothing was saved.') });
      }
    } finally {
      setSaving(false);
    }
  };

  /** A private section becomes the roadmap's own, seen by every preparation using it. */
  const shareSection = async (section: TopicGuideSection) => {
    try {
      await shareTopicGuideSection(rid, tid, section.id, scope);
      await load();
      setNotice({ severity: 'success', text: 'Shared: every preparation using this roadmap now sees this section.' });
    } catch (err) {
      setNotice({ severity: 'error', text: apiErrorMessage(err, 'Could not share the section. Nothing was changed.') });
    }
  };

  const removeSection = async (section: TopicGuideSection) => {
    try {
      await deleteTopicGuideSection(rid, tid, section.id, scope);
      await load();
    } catch (err) {
      setNotice({ severity: 'error', text: apiErrorMessage(err, 'Could not delete the section.') });
    }
  };

  const toggleRead = async (section: TopicGuideSection) => {
    if (readEnrolment == null) return;
    try {
      await setTopicGuideSectionRead(rid, readEnrolment, section.id, !section.read_at, scope);
      await load();
    } catch (err) {
      setNotice({ severity: 'error', text: apiErrorMessage(err, 'Could not record that. Nothing was changed.') });
    }
  };

  if (loadError) {
    return <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load()}>Retry</Button>}>{loadError}</Alert>;
  }
  if (!guide || !roadmap) return <LoadingState label="Loading the study guide…" />;
  if (!topic) return <Alert severity="warning">That topic is not part of this roadmap.</Alert>;

  const readPct = sections.length ? Math.round((guide.read_count / sections.length) * 100) : 0;

  // The prototype puts the sandbox under every section: an instrument to test the
  // reading against, one click away.
  const sandboxRow = (
    <Row
      title="Chart Sandbox"
      detail="An instrument for this section: predict, manipulate, observe, explain"
      action={<Button variant="outlined" component={RouterLink} to={prepLink('/chart-sandbox')} aria-label="Open the Chart Sandbox">Open</Button>}
      sx={{ mt: '18px', borderTop: '1px solid', borderColor: 'divider' }}
    />
  );

  return (
    <Box>
      <Box
        component="nav"
        aria-label="Breadcrumb"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          mb: '8px',
          fontSize: (t) => t.typography.pxToRem(12),
          color: 'text.secondary',
          flexWrap: 'wrap',
        }}
      >
        <Link
          component={RouterLink}
          to={prepLink('/roadmaps')}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: '24px',
            color: 'inherit',
            textDecoration: 'none',
            '&:hover': { textDecoration: 'underline', color: 'text.primary' },
          }}
        >
          Roadmaps
        </Link>
        <Box component="span" aria-hidden sx={{ opacity: 0.5 }}>›</Box>
        <Link
          component={RouterLink}
          to={prepLink(`/roadmaps/${rid}`)}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: '24px',
            color: 'inherit',
            textDecoration: 'none',
            '&:hover': { textDecoration: 'underline', color: 'text.primary' },
          }}
        >
          {roadmap.title}
        </Link>
        <Box component="span" aria-hidden sx={{ opacity: 0.5 }}>›</Box>
        <Link
          component={RouterLink}
          to={prepLink(`/roadmaps/${rid}/topics/${tid}`)}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: '24px',
            color: 'inherit',
            textDecoration: 'none',
            '&:hover': { textDecoration: 'underline', color: 'text.primary' },
          }}
        >
          {topic.title}
        </Link>
        <Box component="span" aria-hidden sx={{ opacity: 0.5 }}>›</Box>
        <Box component="span">Study Guide</Box>
      </Box>

      <PageHead
        eyebrow={`Study Library · Guide · ${roadmap.title}`}
        title={topic.title}
        sub={topic.learning_objective ? `Objective: ${topic.learning_objective}` : 'Reading builds the mental model. Unprompted demonstration proves you can retrieve it.'}
        actions={(
          <>
            <Button variant="outlined" onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${tid}`))}>← Topic criteria</Button>
            <Button
              variant="contained"
              color="ink"
              disabled={!topic.success_criteria}
              onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${tid}/demonstrate`))}
            >
              Demonstrate
            </Button>
          </>
        )}
      />

      {/* Authoring tools bar: secondary to the learning experience */}
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
          mt: '8px',
          mb: '12px',
          pt: '8px',
          borderTop: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Detail sx={{ color: 'text.secondary' }}>
          Learner workspace — read in sequence, self-check your recall, then demonstrate mastery.
        </Detail>
        <Box sx={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<Plus size={14} />}
            onClick={() => openEditor(null)}
          >
            Write a section
          </Button>
          <Button
            size="small"
            variant="outlined"
            startIcon={drafting ? <CircularProgress aria-hidden size={14} color="inherit" /> : <Sparkles size={14} />}
            disabled={drafting || !guide.drafting_available}
            onClick={() => void draft()}
          >
            {drafting ? 'Drafting…' : sections.length ? 'Draft more with AI' : 'Draft with AI'}
          </Button>
        </Box>
      </Box>

      {!guide.drafting_available && (
        <Alert severity="info" sx={{ mt: 2 }}>{guide.drafting_unavailable_reason}</Alert>
      )}
      {notice && <Alert severity={notice.severity} sx={{ mt: 2 }} onClose={() => setNotice(null)}>{notice.text}</Alert>}

      {guide.mapped_chapters && guide.mapped_chapters.length > 0 && (
        <Section sx={{ mb: '16px' }}>
          <Panel component="section" aria-labelledby="builtin-guide-title">
            <PanelHead
              eyebrow={`Built-in Study Guide · ${guide.mapped_chapters[0].pack_title}`}
              title={guide.mapped_chapters.length === 1
                ? 'Curated Curriculum'
                : `${guide.mapped_chapters.length} chapters cover this topic`}
              titleId="builtin-guide-title"
              aside={guide.mapped_chapters.length === 1 && guide.mapped_chapters[0].coverage ? (
                <Pill tone="success">{guide.mapped_chapters[0].coverage} Coverage</Pill>
              ) : undefined}
            >
              <Detail>
                Authoritative reference curriculum chapters covering this roadmap topic.
              </Detail>
            </PanelHead>

            <Stack spacing={2} sx={{ mt: '14px' }}>
              {guide.mapped_chapters.map((ch) => (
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
                      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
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
                        to={prepLink(guideChapterPath(ch.pack_id, ch.chapter_id, { roadmapId: rid, topicId: tid }))}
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
                    <Good sx={{ mt: '8px', fontSize: (t) => t.typography.pxToRem(13) }}>
                      <strong>Learning evidence:</strong> {ch.learning_evidence}
                    </Good>
                  )}
                </Box>
              ))}
            </Stack>
          </Panel>
        </Section>
      )}

      {sections.length === 0 ? (
        <Section>
          <Panel
            component="section"
            aria-labelledby={guide.mapped_chapters && guide.mapped_chapters.length > 0 ? 'personal-notes-empty' : 'guide-empty'}
          >
            <Typography
              variant="h5"
              component="h2"
              id={guide.mapped_chapters && guide.mapped_chapters.length > 0 ? 'personal-notes-empty' : 'guide-empty'}
            >
              {guide.mapped_chapters && guide.mapped_chapters.length > 0
                ? 'Personal notes & AI synthesis'
                : 'No study guide yet'}
            </Typography>
            <Sub sx={{ mb: 0 }}>
              {guide.mapped_chapters && guide.mapped_chapters.length > 0
                ? (guide.drafting_available
                  ? 'Use "Draft with AI" above to generate synthesis notes against the built-in guide, or write your own sections.'
                  : 'Use "Write a section" above to record your own synthesis notes, or set up an AI provider in Settings.')
                : (guide.drafting_available
                  ? 'Draft one with AI and edit anything that is wrong, or write the sections yourself.'
                  : 'Write the sections yourself, or set up an AI provider in Settings to draft them.')}
            </Sub>
            {sandboxRow}
          </Panel>
        </Section>
      ) : (
        <Section>
          <Grid template="250px minmax(0,1fr)" sx={{ alignItems: 'start' }}>
            <Panel soft component="nav" aria-label="Guide contents">
              <Eyebrow>Contents</Eyebrow>
              {sections.map((section, i) => {
                const current = section.id === activeId;
                return (
                  <Box
                    key={section.id}
                    component="button"
                    onClick={() => setActiveId(section.id)}
                    aria-current={current ? 'true' : undefined}
                    sx={{
                      display: 'block', width: '100%', textAlign: 'left', font: 'inherit', cursor: 'pointer',
                      border: 0, borderRadius: '8px', p: '10px', mt: '4px', color: 'text.primary',
                      bgcolor: current ? 'pb.accentSoft' : 'transparent',
                      '&:hover': { bgcolor: current ? 'pb.accentSoft' : 'pb.surface2' },
                    }}
                  >
                    <Box component="b" sx={{ display: 'block', fontWeight: 700 }}>{i + 1}. {section.title}</Box>
                    <Box component="span" sx={{ display: 'block', color: 'text.secondary', fontSize: (t) => t.typography.pxToRem(11), mt: '2px' }}>
                      {section.read_at ? 'Read' : current ? 'Reading now' : 'Not read yet'}
                    </Box>
                  </Box>
                );
              })}
              <Bar value={readPct} label={`${guide.read_count} of ${sections.length} sections read`} sx={{ mt: '14px' }} />
              <Detail sx={{ mt: '6px' }}>{guide.read_count} of {sections.length} sections read</Detail>
            </Panel>

            {active && (
              <Panel component="article" aria-labelledby="guide-section-title">
                <Eyebrow>Section {activeIndex + 1} of {sections.length}</Eyebrow>
                <Typography variant="h5" component="h2" id="guide-section-title" sx={{ mt: '2px' }}>{active.title}</Typography>
                <Pill tone={active.source === 'ai' && !active.edited_at ? 'warning' : 'neutral'} sx={{ mt: '8px' }}>
                  {provenance(active)}
                </Pill>
                {active.enrolment_id != null && (
                  <Pill tone="accent" sx={{ mt: '8px', ml: '6px' }}>Only in {pickedName}</Pill>
                )}

                <Box sx={{ mt: '14px' }}>
                  <GuideMarkdown text={active.body} />
                </Box>

                {active.example && (
                  <Box
                    sx={{
                      mt: '10px', p: '11px 12px', borderRadius: '9px', bgcolor: 'pb.surface2', border: '1px solid',
                      borderColor: 'divider', fontFamily: MONO_STACK, fontSize: (t) => t.typography.pxToRem(12), color: 'text.secondary',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {active.example}
                  </Box>
                )}

                {active.common_mistake && (
                  <Note sx={{ mt: '14px' }}>
                    <Box component="b" sx={{ display: 'block', mb: '4px' }}>Commonly missed:</Box>
                    <GuideMarkdown text={active.common_mistake} />
                  </Note>
                )}

                {active.check_question && (
                  <Section>
                    <Eyebrow>Check yourself</Eyebrow>
                    <Typography variant="subtitle2" component="p" id="guide-check-question" sx={{ mt: '4px' }}>{active.check_question}</Typography>
                    <TextField
                      multiline
                      minRows={3}
                      fullWidth
                      // The question is the box's label; the helper text only describes it.
                      slotProps={{ htmlInput: { 'aria-labelledby': 'guide-check-question' } }}
                      value={checkAnswer}
                      disabled={checkRevealed}
                      onChange={(e) => setCheckAnswer(e.target.value)}
                      placeholder="Answer it before you look."
                      sx={{ mt: 1 }}
                      // Named, so it is clear this is private practice and not recorded.
                      helperText="Just for you — this is not saved or graded."
                    />
                    {!checkRevealed ? (
                      <Button
                        variant="text"
                        onClick={() => setCheckRevealed(true)}
                        disabled={!checkAnswer.trim() || !active.check_answer}
                        sx={{ mt: 1 }}
                      >
                        Compare with the model answer
                      </Button>
                    ) : (
                      <Good sx={{ mt: '12px' }}>
                        <GuideMarkdown text={active.check_answer ?? ''} />
                      </Good>
                    )}
                  </Section>
                )}

                <Actions sx={{ mt: '18px' }}>
                  <Button
                    variant={active.read_at ? 'outlined' : 'contained'}
                    onClick={() => void toggleRead(active)}
                    disabled={readEnrolment == null}
                    title={readEnrolment == null ? 'Start this roadmap in a preparation to record what you have read.' : undefined}
                  >
                    {active.read_at ? 'Mark as not read' : 'I have read this'}
                  </Button>
                  {activeIndex < sections.length - 1 && (
                    <Button variant="outlined" onClick={() => setActiveId(sections[activeIndex + 1].id)}>
                      Next section →
                    </Button>
                  )}
                  <Box sx={{ flexGrow: 1 }} />
                  {active.enrolment_id != null && (
                    <Button variant="text" onClick={() => void shareSection(active)}>Share with every preparation</Button>
                  )}
                  <Button variant="text" onClick={() => openEditor(active)}>Edit</Button>
                  <Button variant="text" color="error" onClick={() => void removeSection(active)}>Delete</Button>
                </Actions>

                {sandboxRow}

                {activeIndex === sections.length - 1 && (
                  <Box sx={{ mt: '4px', pt: '14px', borderTop: '1px solid', borderColor: 'divider' }}>
                    <Typography variant="h6" component="h3">Ready to prove it?</Typography>
                    <Detail sx={{ mt: '4px' }}>
                      Reading does not complete a topic. Explaining it unprompted against the success criterion does.
                    </Detail>
                    <Button
                      variant="contained"
                      color="ink"
                      disabled={!topic.success_criteria}
                      onClick={() => navigate(prepLink(`/roadmaps/${rid}/topics/${tid}/demonstrate`))}
                      sx={{ mt: '12px' }}
                    >
                      Demonstrate this topic
                    </Button>
                  </Box>
                )}
              </Panel>
            )}
          </Grid>
        </Section>
      )}

      <Dialog open={editorOpen} onClose={() => setEditorOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>{editing ? 'Edit section' : 'Write a section'}</DialogTitle>
        <DialogContent>
          {staleError && (
            <Alert
              severity="warning"
              sx={{ mt: 1 }}
              action={(
                <Button color="inherit" size="small" onClick={() => void reloadSection()}>
                  Load the latest
                </Button>
              )}
            >
              {staleError} Loading the latest discards your edit here.
            </Alert>
          )}
          <Detail sx={{ mt: 1, mb: 2 }}>
            Supports Markdown, headings, lists, tables, links, ```mermaid diagrams, ```svg vector graphics, and ![alt](guide:filename.ext) images.
          </Detail>
          <Box sx={{ display: 'flex', gap: '8px', mb: 2, borderBottom: '1px solid', borderColor: 'divider', pb: 1 }}>
            <Button
              size="small"
              variant={editorTab === 'write' ? 'contained' : 'outlined'}
              onClick={() => setEditorTab('write')}
              aria-pressed={editorTab === 'write'}
            >
              Write
            </Button>
            <Button
              size="small"
              variant={editorTab === 'preview' ? 'contained' : 'outlined'}
              onClick={() => setEditorTab('preview')}
              aria-pressed={editorTab === 'preview'}
            >
              Preview
            </Button>
          </Box>
          {editorTab === 'write' ? (
            <Stack spacing={2}>
              <TextField label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required fullWidth />
              <TextField label="Explanation" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required multiline minRows={5} fullWidth />
              <TextField label="Example (optional)" value={form.example ?? ''} onChange={(e) => setForm({ ...form, example: e.target.value })} multiline minRows={2} fullWidth />
              <TextField label="Common mistake (optional)" value={form.common_mistake ?? ''} onChange={(e) => setForm({ ...form, common_mistake: e.target.value })} multiline minRows={2} fullWidth />
              <TextField label="Check question (optional)" value={form.check_question ?? ''} onChange={(e) => setForm({ ...form, check_question: e.target.value })} fullWidth />
              <TextField label="Model answer (optional)" value={form.check_answer ?? ''} onChange={(e) => setForm({ ...form, check_answer: e.target.value })} multiline minRows={2} fullWidth />
            </Stack>
          ) : (
            <Box sx={{ minHeight: 280, py: 1 }}>
              <Typography variant="h5" component="h3" sx={{ mb: '8px' }}>
                {form.title.trim() || 'Untitled section'}
              </Typography>
              {form.body.trim() ? (
                <GuideMarkdown text={form.body} />
              ) : (
                <Typography variant="body2" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
                  No explanation written yet.
                </Typography>
              )}
              {form.example?.trim() ? (
                <Box
                  sx={{
                    mt: '10px', p: '11px 12px', borderRadius: '9px', bgcolor: 'pb.surface2', border: '1px solid',
                    borderColor: 'divider', fontFamily: MONO_STACK, fontSize: (t) => t.typography.pxToRem(12), color: 'text.secondary',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {form.example}
                </Box>
              ) : null}
              {form.common_mistake?.trim() ? (
                <Note sx={{ mt: '14px' }}>
                  <Box component="b" sx={{ display: 'block', mb: '4px' }}>Commonly missed:</Box>
                  <GuideMarkdown text={form.common_mistake} />
                </Note>
              ) : null}
              {form.check_question?.trim() ? (
                <Section>
                  <Eyebrow>Check yourself</Eyebrow>
                  <Typography variant="subtitle2" component="p" sx={{ mt: '4px' }}>{form.check_question}</Typography>
                  {form.check_answer?.trim() ? (
                    <Good sx={{ mt: '12px' }}>
                      <GuideMarkdown text={form.check_answer} />
                    </Good>
                  ) : null}
                </Section>
              ) : null}
            </Box>
          )}
          {!editing && readEnrolment != null && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              Saved only in {pickedName}. Share it from the section to show it in every preparation using this roadmap.
            </Typography>
          )}
          {editing?.source === 'ai' && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              This section was drafted by AI. After you save, it will show as drafted by AI and edited by you.
            </Typography>
          )}
          {editing && editing.source !== 'ai' && (
            <FormControlLabel
              sx={{ mt: 2 }}
              control={<Checkbox checked={courseLesson} onChange={(e) => setCourseLesson(e.target.checked)} />}
              label="This is a course lesson, not my own writing"
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setEditorOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={saving || !form.title.trim() || !form.body.trim()}
            onClick={askToSave}
          >
            {saving ? 'Saving…' : 'Save section'}
          </Button>
        </DialogActions>
      </Dialog>

      <SharedEditConfirm
        open={confirmShared}
        usedBy={roadmap?.used_by ?? []}
        what="This section"
        busy={saving}
        onCancel={() => setConfirmShared(false)}
        onConfirm={() => void saveSection()}
      />
    </Box>
  );
};
