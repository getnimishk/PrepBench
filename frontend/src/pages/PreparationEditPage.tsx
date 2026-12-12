// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Link, TextField, Typography,
} from '@mui/material';
import {
  archiveSubject, attachContentPack, deleteSubject, detachContentPack, getContentPacks, getSubject,
  getSubjectDeletePreview, updateSubject, upgradeContentPack,
} from '../services/api';
import { loadFailed } from '../services/apiError';
import { deleteSummary } from '../services/subjectDelete';
import { guidePreviewPath } from '../services/packSource';
import { PackVersionDialog, type PackChange } from '../components/preparation/PackVersionDialog';
import { usePreparation } from '../context/PreparationContext';
import type { Subject, SubjectDeletePreview, SubjectUpdate } from '../types/subject';
import type { ContentPackSummary } from '../types/contentPack';
import { LoadingState } from '../components/common/States';
import { Eyebrow, Grid, Note, PageHead, Panel, Row, Section } from '../components/ui/primitives';
import { usePrepLink } from '../context/usePrepLink';

/**
 * Preparation settings, and the danger zone.
 *
 * Two things are deliberately not editable, and both are absent rather than
 * disabled-with-a-tooltip:
 *
 *   kind -- switching a certification to a skill would strand its pass mark and
 *           orphan the mock evidence measured against it
 *   slug -- it is the preparation's stable identity, so a rename must not move it
 *
 * The danger zone holds two genuinely different actions. Archive hides and keeps.
 * Delete destroys, needs the name typed, and says exactly what it will destroy
 * using the server's delete preview. The delete sends the preview's token back:
 * if anything changed since the list was read (a topic started in another tab),
 * the server refuses (409), deletes nothing, and the dialog reads the new list.
 */

export const PreparationEditPage: React.FC = () => {
  const prepLink = usePrepLink();
  const { subjectId } = useParams<{ subjectId: string }>();
  const navigate = useNavigate();
  const { refresh, selectedId } = usePreparation();

  const [prep, setPrep] = useState<Subject | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [certification, setCertification] = useState('');
  const [questionCount, setQuestionCount] = useState('');
  const [minutes, setMinutes] = useState('');
  const [passMark, setPassMark] = useState('');
  const [targetDate, setTargetDate] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [typedName, setTypedName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // The server's list of what the delete removes, and the token that pins it.
  const [deletePreview, setDeletePreview] = useState<SubjectDeletePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [listChanged, setListChanged] = useState(false);

  // Content packs: a Skill preparation's pinned built-in guides (D3-D5).
  const [availablePacks, setAvailablePacks] = useState<ContentPackSummary[]>([]);
  const [packBusyId, setPackBusyId] = useState<string | null>(null);
  const [packError, setPackError] = useState<string | null>(null);

  useEffect(() => {
    setLoadError(null);
    const id = Number(subjectId);
    if (!Number.isFinite(id)) {
      setLoadError('That is not a preparation id.');
      return;
    }
    getSubject(id)
      .then((found) => {
        setPrep(found);
        setName(found.name);
        setDescription(found.description ?? '');
        setCertification(found.certification ?? '');
        setQuestionCount(found.exam_question_count?.toString() ?? '');
        setMinutes(found.exam_minutes?.toString() ?? '');
        setPassMark(found.pass_mark?.toString() ?? '');
        setTargetDate(found.target_exam_date ?? '');
      })
      .catch((err) => setLoadError(loadFailed('Could not load that preparation', err)));
  }, [subjectId, loadAttempt]);

  // Only a Skill can carry a content pack (D1); no point fetching the
  // catalogue for a certification.
  useEffect(() => {
    if (!prep || prep.kind !== 'skill') return;
    let cancelled = false;
    getContentPacks()
      .then((result) => { if (!cancelled) setAvailablePacks(result); })
      .catch(() => { /* the attach step just offers nothing */ });
    return () => { cancelled = true; };
  }, [prep?.kind]);

  const serverDetail = (e: unknown): string | null => {
    const detail = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
    return typeof detail === 'string' ? detail : null;
  };

  const save = async () => {
    if (!prep) return;
    setSaving(true);
    setSaveError(null);
    setSaved(false);

    const payload: SubjectUpdate = {
      name: name.trim(),
      description: description.trim() || null,
      certification: certification.trim() || null,
      target_exam_date: targetDate || null,
    };
    // Only a certification has these, and sending them for a skill is refused.
    if (prep.kind === 'certification') {
      payload.pass_mark = passMark === '' ? null : Number(passMark);
      payload.exam_question_count = questionCount === '' ? null : Number(questionCount);
      payload.exam_minutes = minutes === '' ? null : Number(minutes);
    }

    try {
      const updated = await updateSubject(prep.id, payload);
      setPrep(updated);
      await refresh();
      setSaved(true);
    } catch (e: unknown) {
      setSaveError(serverDetail(e) ?? 'Could not save. Nothing was changed.');
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async () => {
    if (!prep) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await archiveSubject(prep.id, !prep.is_archived);
      setPrep(updated);
      await refresh();
    } catch (e: unknown) {
      setSaveError(serverDetail(e) ?? 'Could not change the archive state.');
    } finally {
      setSaving(false);
    }
  };

  const readDeletePreview = async (subject: Subject) => {
    setDeletePreview(null);
    setPreviewError(null);
    try {
      setDeletePreview(await getSubjectDeletePreview(subject.id));
    } catch (e: unknown) {
      setPreviewError(serverDetail(e) ?? 'Could not read what deleting would remove, so nothing can be deleted yet.');
    }
  };

  const openDelete = () => {
    if (!prep) return;
    setTypedName('');
    setDeleteError(null);
    setListChanged(false);
    setConfirmOpen(true);
    void readDeletePreview(prep);
  };

  const archiveInstead = async () => {
    setConfirmOpen(false);
    await toggleArchive();
  };

  const confirmDelete = async () => {
    if (!prep || !deletePreview) return;
    setDeleting(true);
    setDeleteError(null);
    setListChanged(false);
    try {
      await deleteSubject(prep.id, typedName, deletePreview.preview_token);
      // refresh() re-resolves the selection on its own: a stored id that is no
      // longer in the list falls back to the first preparation that is. Nothing
      // else is needed here, and an earlier version that also cleared the
      // selection by hand left the picker reading "No preparation" -- it
      // overwrote the good fallback with an id nothing matches.
      await refresh();
      // The open preparation is kept, unless it is the one just deleted.
      navigate(prep.id === selectedId ? '/preparations' : prepLink('/preparations'));
    } catch (e: unknown) {
      if ((e as { response?: { status?: number } })?.response?.status === 409) {
        // Something changed since the list was read: nothing was deleted. Show the
        // new list; the typed name stays, so confirming again is one click.
        setListChanged(true);
        await readDeletePreview(prep);
      } else {
        setDeleteError(serverDetail(e) ?? 'Could not delete. Nothing was removed.');
      }
    } finally {
      setDeleting(false);
    }
  };

  const reloadPrep = async () => {
    if (!prep) return;
    const updated = await getSubject(prep.id);
    setPrep(updated);
    // The chosen preparation's record carries its packs: the guide's version and the
    // capabilities read from them follow at once, not after a reload.
    await refresh();
  };

  // A version change waiting for the learner's confirmation (Domains spec §6.2).
  const [packChange, setPackChange] = useState<PackChange | null>(null);

  const confirmPackChange = async () => {
    if (!packChange) return;
    const change = packChange;
    if (change.kind === 'upgrade') await upgradePack(change.packId, change.toVersion);
    else await detachPack(change.packId);
    setPackChange(null);
  };

  const attachPack = async (packId: string, version?: number) => {
    if (!prep) return;
    setPackBusyId(packId);
    setPackError(null);
    try {
      await attachContentPack(prep.id, packId, version);
      await reloadPrep();
    } catch (e: unknown) {
      setPackError(serverDetail(e) ?? 'Could not attach that guide.');
    } finally {
      setPackBusyId(null);
    }
  };

  const upgradePack = async (packId: string, version: number) => {
    if (!prep) return;
    setPackBusyId(packId);
    setPackError(null);
    try {
      await upgradeContentPack(prep.id, packId, version);
      await reloadPrep();
    } catch (e: unknown) {
      setPackError(serverDetail(e) ?? 'Could not update that guide.');
    } finally {
      setPackBusyId(null);
    }
  };

  const detachPack = async (packId: string) => {
    if (!prep) return;
    setPackBusyId(packId);
    setPackError(null);
    try {
      await detachContentPack(prep.id, packId);
      await reloadPrep();
    } catch (e: unknown) {
      setPackError(serverDetail(e) ?? 'Could not detach that guide.');
    } finally {
      setPackBusyId(null);
    }
  };

  if (loadError) {
    return <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => setLoadAttempt((n) => n + 1)}>Retry</Button>}>{loadError}</Alert>;
  }

  if (!prep) return <LoadingState label="Loading this preparation…" />;

  const isCertification = prep.kind === 'certification';
  const contentPacks = prep.content_packs ?? [];

  return (
    <Box>
      <PageHead
        eyebrow="Preparation settings"
        title={prep.name}
        sub="Change how this preparation is described and scheduled. Its questions and history are untouched."
        actions={(
          <>
            <Button variant="outlined" onClick={() => navigate(prepLink('/preparations'))}>← Cancel</Button>
            <Button
              variant="contained"
              color="ink"
              onClick={() => void save()}
              disabled={saving || name.trim().length === 0}
            >
              {saving ? 'Saving…' : 'Save changes'}
            </Button>
          </>
        )}
      />

      {saveError && <Alert severity="error" sx={{ mb: '14px', maxWidth: 880 }}>{saveError}</Alert>}
      {saved && !saveError && <Alert severity="success" sx={{ mb: '14px', maxWidth: 880 }}>Saved.</Alert>}

      <Panel component="section" aria-label="Details" sx={{ maxWidth: 880 }}>
        <Eyebrow component="h2">Details</Eyebrow>

        <Box sx={{ display: 'grid', gap: '13px', mt: '12px' }}>
          <Grid template="repeat(2, minmax(0,1fr))" gap="13px">
            <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <TextField
              label="Type"
              value={isCertification ? 'Certification' : 'Skill'}
              disabled
              helperText="Fixed. Changing it would orphan the evidence measured against it."
            />
          </Grid>

          <TextField
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            fullWidth
          />

          {isCertification && (
            <>
              <TextField
                label="Certification name on your questions"
                value={certification}
                onChange={(e) => setCertification(e.target.value)}
                fullWidth
                helperText="Questions are matched to this preparation by this exact string."
              />
              <Grid template="repeat(2, minmax(0,1fr))" gap="13px">
                <TextField
                  label="Questions"
                  type="number"
                  value={questionCount}
                  onChange={(e) => setQuestionCount(e.target.value)}
                  slotProps={{ htmlInput: { min: 1 } }}
                />
                <TextField
                  label="Time limit (minutes)"
                  type="number"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  slotProps={{ htmlInput: { min: 1 } }}
                />
                <TextField
                  label="Pass mark (%)"
                  type="number"
                  value={passMark}
                  onChange={(e) => setPassMark(e.target.value)}
                  slotProps={{ htmlInput: { min: 0, max: 100 } }}
                />
                <TextField
                  label="Target exam date"
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                />
              </Grid>
            </>
          )}

          {!isCertification && (
            <Note>
              A skill has no exam, so there is no pass mark, paper length or time
              limit to set. It can be practised but never reported as ready.
            </Note>
          )}
        </Box>
      </Panel>

      {isCertification && contentPacks.length === 0 && (
        <Section>
          <Note sx={{ maxWidth: 880 }}>
            {prep.learning_domain_id
              ? 'This certification reads its guides through its Domain, which pins none yet. Pin one on the '
              : 'This certification has no guide. A certification reads guides through its Domain: put it in one on the '}
            <Link component={RouterLink} to={prepLink('/domains')}>Domains</Link>
            {' screen.'}
          </Note>
        </Section>
      )}

      {(!isCertification || contentPacks.length > 0) && (
        <Section>
          <Panel component="section" aria-label="Content packs" sx={{ maxWidth: 880 }}>
            <Eyebrow component="h2">Content packs</Eyebrow>
            {packError && <Alert severity="error" sx={{ mt: '10px' }}>{packError}</Alert>}

            {contentPacks.length === 0 && (
              <Note sx={{ mt: '10px' }}>
                No built-in guide attached. Attach one to read its chapters from the Study Library.
              </Note>
            )}

            {contentPacks.map((cp) => {
              const busy = packBusyId === cp.pack_id;
              const newer = cp.pack_version < cp.latest_version;
              if (cp.source === 'domain') {
                // The Domain's pin, followed: changed from the Domain, never from here. A skill can
                // keep its own version instead (an override, decision 5); a certification can't.
                return (
                  <Row
                    key={cp.pack_id}
                    title={cp.title}
                    detail={`From ${cp.domain_name ?? 'its Domain'}: version ${cp.pack_version}. It follows the Domain's pin.`}
                    action={!isCertification && (
                      <Button
                        variant="outlined"
                        size="small"
                        disabled={busy}
                        onClick={() => void attachPack(cp.pack_id, cp.pack_version)}
                      >
                        Keep version {cp.pack_version} here
                      </Button>
                    )}
                  />
                );
              }
              const overrides = cp.domain_version !== null && cp.domain_version !== undefined;
              const detail = overrides
                ? `Its own pin, version ${cp.pack_version}; ${cp.domain_name ?? 'its Domain'} pins version ${cp.domain_version}.`
                : newer
                  ? `Pinned at version ${cp.pack_version}; version ${cp.latest_version} is available.`
                  : `Pinned at version ${cp.pack_version} (the latest).`;
              return (
                <Row
                  key={cp.pack_id}
                  title={cp.title}
                  detail={detail}
                  action={(
                    <>
                      {newer && (
                        <Button variant="text" size="small" component={RouterLink} to={prepLink(guidePreviewPath(cp.pack_id, cp.latest_version), Number(subjectId))}>
                          Preview version {cp.latest_version}
                        </Button>
                      )}
                      {newer && (
                        <Button
                          variant="outlined"
                          size="small"
                          disabled={busy}
                          onClick={() => setPackChange({
                            kind: 'upgrade', packId: cp.pack_id, title: cp.title,
                            fromVersion: cp.pack_version, toVersion: cp.latest_version, contextName: prep.name,
                          })}
                        >
                          Update to version {cp.latest_version}
                        </Button>
                      )}
                      {overrides ? (
                        <Button
                          variant="outlined"
                          size="small"
                          disabled={busy}
                          onClick={() => setPackChange({
                            kind: 'follow-domain', packId: cp.pack_id, title: cp.title,
                            fromVersion: cp.pack_version, toVersion: cp.domain_version!, contextName: prep.name,
                            domainName: cp.domain_name,
                          })}
                        >
                          Follow {cp.domain_name ?? 'the Domain'}
                        </Button>
                      ) : (
                        <Button
                          variant="outlined"
                          size="small"
                          color="error"
                          disabled={busy}
                          onClick={() => void detachPack(cp.pack_id)}
                        >
                          Detach
                        </Button>
                      )}
                    </>
                  )}
                />
              );
            })}

            {!isCertification && availablePacks
              .filter((p) => !contentPacks.some((cp) => cp.pack_id === p.pack_id))
              .map((p) => (
                <Row
                  key={p.pack_id}
                  title={p.title}
                  detail={`${p.chapter_count} chapters${p.written_scenario_count > 0 ? `, ${p.written_scenario_count} practice scenario${p.written_scenario_count === 1 ? '' : 's'}` : ''}.`}
                  action={(
                    <Button
                      variant="outlined"
                      size="small"
                      disabled={packBusyId === p.pack_id}
                      onClick={() => void attachPack(p.pack_id)}
                    >
                      Attach
                    </Button>
                  )}
                />
              ))}
          </Panel>
          <PackVersionDialog
            change={packChange}
            preparationId={Number(subjectId)}
            busy={packChange !== null && packBusyId === packChange.packId}
            onCancel={() => setPackChange(null)}
            onConfirm={() => void confirmPackChange()}
          />
        </Section>
      )}

      <Section>
        <Panel component="section" aria-label="Danger zone" sx={{ maxWidth: 880, borderColor: 'error.main' }}>
          <Eyebrow component="h2" color="error.main">Danger zone</Eyebrow>
          <Row
            title={prep.is_archived ? 'Restore preparation' : 'Archive preparation'}
            detail={prep.is_archived
              ? 'Put it back in the picker.'
              : 'Hides it from the picker. History and questions are kept.'}
            action={(
              <Button variant="outlined" onClick={() => void toggleArchive()} disabled={saving}>
                {prep.is_archived ? 'Restore' : 'Archive'}
              </Button>
            )}
          />
          <Row
            title="Delete preparation"
            detail="Permanently removes its questions, mocks and roadmap progress. Roadmaps themselves are kept. You see exactly what goes before anything does."
            action={(
              <Button
                color="error"
                variant="outlined"
                onClick={openDelete}
              >
                Delete
              </Button>
            )}
          />
        </Panel>
      </Section>

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 780 }}>Delete {prep.name}?</DialogTitle>
        <DialogContent>
          {listChanged && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              What deleting would remove changed after the list was shown, so nothing was deleted. Check the
              new list below and confirm again.
            </Alert>
          )}
          {previewError && <Alert severity="error" sx={{ mb: 2 }}>{previewError}</Alert>}
          {!deletePreview && !previewError && (
            <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>Reading what would be removed…</Typography>
          )}
          {deletePreview && (() => {
            const summary = deleteSummary(deletePreview);
            return (
              <Box sx={{ mb: 2 }}>
                <Typography variant="body1" color="text.secondary">
                  {summary.removed.length > 0 ? 'This permanently removes:' : 'There is nothing of its own to remove.'}
                </Typography>
                {summary.removed.length > 0 && (
                  <Box component="ul" aria-label="What is removed" sx={{ mt: 0.5, mb: 1, pl: 3 }}>
                    {summary.removed.map((line) => <li key={line}><Typography variant="body1">{line}</Typography></li>)}
                  </Box>
                )}
                {summary.unlinked.length > 0 && (
                  <Typography variant="body1" color="text.secondary" sx={{ mb: 1 }}>
                    Kept but no longer linked to it: {summary.unlinked.join(', ')}.
                  </Typography>
                )}
                <Typography variant="body1" color="text.secondary" sx={{ mb: 1 }}>{summary.kept}</Typography>
                <Typography variant="body1" color="text.secondary">
                  There is no undo. Archive keeps everything and only hides it. Type the name to delete.
                </Typography>
              </Box>
            );
          })()}
          <TextField
            label="Preparation name"
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder={prep.name}
            fullWidth
            autoFocus
          />
          {deleteError && <Alert severity="error" sx={{ mt: 2 }}>{deleteError}</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="outlined" onClick={() => setConfirmOpen(false)}>
            Cancel
          </Button>
          {!prep.is_archived && (
            <Button variant="outlined" onClick={() => void archiveInstead()} disabled={saving || deleting}>
              Archive instead
            </Button>
          )}
          <Button
            color="error"
            variant="contained"
            onClick={() => void confirmDelete()}
            // Matched here too, so the button is not offered for a name that the
            // server will refuse. The server checks it regardless -- this is a
            // courtesy, not the guard. No preview read, no delete: the token is required.
            disabled={deleting || !deletePreview || typedName.trim() !== prep.name}
          >
            {deleting ? 'Deleting…' : 'Delete permanently'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
