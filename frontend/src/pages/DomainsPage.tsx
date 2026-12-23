// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography,
} from '@mui/material';
import {
  attachDomainContentPack, createLearningDomain, deleteLearningDomain, detachDomainContentPack, getContentPacks,
  getDomainContentPacks, getLearningDomainDeletePreview, getLearningDomains, getPackFollowers, getSubjects,
  setSubjectLearningDomain, updateLearningDomain, upgradeDomainContentPack,
} from '../services/api';
import { apiErrorMessage, loadFailed } from '../services/apiError';
import { deletePreviewLines } from '../services/domainDelete';
import { plural } from '../services/format';
import { guidePreviewPath } from '../services/packSource';
import { PackVersionDialog, type PackChange } from '../components/preparation/PackVersionDialog';
import { usePreparation } from '../context/PreparationContext';
import { ErrorState, LoadingState } from '../components/common/States';
import { Actions, Detail, Grid, Note, PageHead, Panel, PanelHead, Pill, Row, Section } from '../components/ui/primitives';
import type { LearningDomain, LearningDomainDeletePreview, Subject, SubjectContentPack } from '../types/subject';
import type { ContentPackSummary } from '../types/contentPack';
import { usePrepLink } from '../context/usePrepLink';

/**
 * Domains (Domains spec v1.0 §6.1; decisions 9 and 10).
 *
 * A Domain is a learning context of its own that can hold preparations. Creating
 * one moves nothing: a preparation goes in only when the learner puts it there,
 * and nothing is grouped by name. Any preparation can join one Domain -- a
 * certification with no skill beside it too -- and a certification reads its
 * guides through its Domain.
 *
 * Deleting a Domain says first what it does. With history of its own it is kept
 * read-only under "Deleted Domains"; with none it is removed. Either way its
 * preparations become standalone with all of their own history.
 */

const KIND_LABEL: Record<Subject['kind'], string> = { certification: 'Certification', skill: 'Skill' };


const fmtDate = (iso: string) => {
  const d = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

// ---- one Domain ----------------------------------------------------------------

const DomainPanel: React.FC<{
  domain: LearningDomain;
  subjects: Subject[];
  domains: LearningDomain[];
  catalogue: ContentPackSummary[];
  onChanged: (message?: string) => Promise<void>;
  onRename: (d: LearningDomain) => void;
  onDelete: (d: LearningDomain) => void;
}> = ({ domain, subjects, domains, catalogue, onChanged, onRename, onDelete }) => {
  const [pins, setPins] = useState<SubjectContentPack[] | null>(null);
  const [pinsError, setPinsError] = useState<string | null>(null);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [change, setChange] = useState<PackChange | null>(null);

  const loadPins = useCallback(async () => {
    setPinsError(null);
    try {
      setPins(await getDomainContentPacks(domain.id));
    } catch (e: unknown) {
      setPinsError(loadFailed(`Could not load ${domain.name}'s guides`, e));
    }
  }, [domain.id, domain.name]);

  useEffect(() => { void loadPins(); }, [loadPins]);

  const run = async (key: string, action: () => Promise<string | undefined | void>, fallback: string) => {
    setBusy(key);
    setError(null);
    try {
      const message = await action();
      await onChanged(message || undefined);
    } catch (e: unknown) {
      setError(apiErrorMessage(e, fallback));
    } finally {
      setBusy(null);
    }
  };

  const leave = (s: { id: number; name: string }) => run(`leave-${s.id}`, async () => {
    const res = await setSubjectLearningDomain(s.id, null);
    return res.enrolments_archived > 0
      ? `${s.name} is standalone. ${plural(res.enrolments_archived, 'roadmap')} it had only through ${domain.name} ${res.enrolments_archived === 1 ? 'is' : 'are'} archived; Restore on the Roadmaps screen brings ${res.enrolments_archived === 1 ? 'it' : 'them'} back.`
      : `${s.name} is standalone.`;
  }, 'Could not make that preparation standalone. Nothing was changed.');

  const join = () => {
    const subject = subjects.find((s) => String(s.id) === pick);
    if (!subject) return;
    void run('join', async () => {
      const res = await setSubjectLearningDomain(subject.id, domain.id);
      setPick('');
      return res.enrolments_archived > 0
        ? `${subject.name} moved to ${domain.name}. ${plural(res.enrolments_archived, 'roadmap')} it had only through its old Domain ${res.enrolments_archived === 1 ? 'is' : 'are'} archived.`
        : `${subject.name} is in ${domain.name}.`;
    }, 'Could not move that preparation. Nothing was changed.');
  };

  const attach = (packId: string) => run(`pack-${packId}`, async () => {
    await attachDomainContentPack(domain.id, packId);
    await loadPins();
  }, 'Could not pin that guide. Nothing was changed.');

  const detach = (packId: string) => run(`pack-${packId}`, async () => {
    await detachDomainContentPack(domain.id, packId);
    await loadPins();
  }, 'Could not remove that guide. Nothing was changed.');

  const startUpgrade = async (cp: SubjectContentPack) => {
    setError(null);
    try {
      const followers = await getPackFollowers(domain.id, cp.pack_id);
      setChange({
        kind: 'upgrade', packId: cp.pack_id, title: cp.title,
        fromVersion: cp.pack_version, toVersion: cp.latest_version, contextName: domain.name, followers,
      });
    } catch (e: unknown) {
      setError(apiErrorMessage(e, 'Could not read who follows this guide. Nothing was changed.'));
    }
  };

  const confirmUpgrade = async () => {
    if (!change) return;
    const c = change;
    await run(`pack-${c.packId}`, async () => {
      await upgradeDomainContentPack(domain.id, c.packId, c.toVersion);
      await loadPins();
    }, 'Could not update that guide. Nothing was changed.');
    setChange(null);
  };

  const candidates = subjects.filter((s) => s.learning_domain_id !== domain.id);
  const domainName = (id?: number | null) => domains.find((d) => d.id === id)?.name;
  const titleId = `domain-${domain.id}-title`;

  return (
    // `domain-<id>`: Domain Home's "Domain settings" opens this panel (Domain navigation Phase 3).
    <Panel component="section" aria-labelledby={titleId} id={`domain-${domain.id}`} tabIndex={-1}>
      <PanelHead
        eyebrow="Domain"
        title={domain.name}
        titleId={titleId}
        aside={(
          <Actions>
            <Button variant="outlined" size="small" onClick={() => onRename(domain)}>Rename</Button>
            <Button variant="outlined" size="small" color="error" onClick={() => onDelete(domain)}>Delete</Button>
          </Actions>
        )}
      >
        <Detail>{domain.description || 'No description.'} Created {fmtDate(domain.created_at)}.</Detail>
      </PanelHead>

      {error && <Alert severity="error" sx={{ mt: '12px' }}>{error}</Alert>}

      <Typography variant="subtitle2" component="h3" sx={{ mt: '18px', fontWeight: 700 }}>Preparations</Typography>
      {domain.tracks.length === 0 ? (
        <Note sx={{ mt: '8px' }}>No preparations in this Domain yet. It is a learning context of its own all the same.</Note>
      ) : domain.tracks.map((t) => (
        <Row
          key={t.id}
          titleComponent="h4"
          title={t.name}
          detail={`${KIND_LABEL[t.kind]}${t.is_archived ? ' · archived' : ''}`}
          action={(
            <Button variant="outlined" size="small" disabled={busy !== null} onClick={() => void leave(t)}>
              Make standalone
            </Button>
          )}
        />
      ))}
      {candidates.length > 0 && (
        <Box sx={{ display: 'flex', gap: '9px', alignItems: 'flex-end', flexWrap: 'wrap', mt: '12px' }}>
          <TextField
            select
            label={`Add a preparation to ${domain.name}`}
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            slotProps={{ select: { native: true } }}
            sx={{ flex: '1 1 220px', maxWidth: 420, minWidth: 0 }}
          >
            <option value="">Choose a preparation</option>
            {candidates.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}{s.learning_domain_id ? ` (now in ${domainName(s.learning_domain_id) ?? 'another Domain'})` : ' (standalone)'}
              </option>
            ))}
          </TextField>
          <Button variant="outlined" disabled={!pick || busy !== null} onClick={join}>Move here</Button>
        </Box>
      )}

      <Typography variant="subtitle2" component="h3" sx={{ mt: '22px', fontWeight: 700 }}>Guides</Typography>
      <Detail sx={{ mt: '4px' }}>
        Every preparation in {domain.name} reads these, unless a skill keeps its own version. A certification
        reads guides only through its Domain.
      </Detail>
      {pinsError ? (
        <Alert severity="error" sx={{ mt: '10px' }}>{pinsError}</Alert>
      ) : pins === null ? (
        <LoadingState label="Loading guides…" />
      ) : (
        <>
          {pins.map((cp) => {
            const newer = cp.pack_version < cp.latest_version;
            return (
              <Row
                key={cp.pack_id}
                titleComponent="h4"
                title={cp.title}
                detail={newer
                  ? `Pinned at version ${cp.pack_version}; version ${cp.latest_version} is available.`
                  : `Pinned at version ${cp.pack_version} (the latest).`}
                action={(
                  <>
                    {newer && (
                      <Button variant="text" size="small" component={RouterLink} to={guidePreviewPath(cp.pack_id, cp.latest_version)}>
                        Preview version {cp.latest_version}
                      </Button>
                    )}
                    {newer && (
                      <Button variant="outlined" size="small" disabled={busy !== null} onClick={() => void startUpgrade(cp)}>
                        Update to version {cp.latest_version}
                      </Button>
                    )}
                    <Button variant="outlined" size="small" color="error" disabled={busy !== null} onClick={() => void detach(cp.pack_id)}>
                      Remove
                    </Button>
                  </>
                )}
              />
            );
          })}
          {catalogue.filter((p) => !pins.some((cp) => cp.pack_id === p.pack_id)).map((p) => (
            <Row
              key={p.pack_id}
              titleComponent="h4"
              title={p.title}
              detail={`Not pinned. ${p.chapter_count} chapters${p.written_scenario_count > 0 ? `, ${plural(p.written_scenario_count, 'practice scenario')}` : ''}.`}
              action={(
                <Button variant="outlined" size="small" disabled={busy !== null} onClick={() => void attach(p.pack_id)}>
                  Pin to {domain.name}
                </Button>
              )}
            />
          ))}
        </>
      )}

      <Detail sx={{ mt: '16px' }}>
        {domain.roadmap_count > 0
          ? `${plural(domain.roadmap_count, 'roadmap')} associated with ${domain.name}.`
          : `No roadmap associated with ${domain.name} yet.`}
      </Detail>

      <PackVersionDialog
        change={change}
        preparationId={null}
        busy={change !== null && busy === `pack-${change.packId}`}
        onCancel={() => setChange(null)}
        onConfirm={() => void confirmUpgrade()}
      />
    </Panel>
  );
};

// ---- the page ------------------------------------------------------------------

export const DomainsPage: React.FC = () => {
  const prepLink = usePrepLink();
  const { refresh } = usePreparation();
  const [domains, setDomains] = useState<LearningDomain[] | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [catalogue, setCatalogue] = useState<ContentPackSummary[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [renaming, setRenaming] = useState<LearningDomain | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renameDescription, setRenameDescription] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  const [deleting, setDeleting] = useState<LearningDomain | null>(null);
  const [preview, setPreview] = useState<LearningDomainDeletePreview | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Opened at `#domain-<id>` (Domain Home's "Domain settings"): once the Domains are read,
  // that panel is scrolled to and focused, once per hash. An id with no panel does nothing.
  const { hash } = useLocation();
  const focusedHash = useRef<string | null>(null);
  useEffect(() => {
    if (domains === null || !hash || focusedHash.current === hash) return;
    const id = /^#domain-(\d+)$/.exec(hash)?.[1];
    if (!id) return;
    focusedHash.current = hash;
    const panel = document.getElementById(`domain-${id}`);
    if (!panel) return;
    panel.scrollIntoView({ block: 'start' });
    panel.focus();
  }, [domains, hash]);

  // Two changes in quick succession reload twice; only the latest reload's answer is shown.
  const latestLoad = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latestLoad.current;
    const [d, s] = await Promise.all([getLearningDomains(true), getSubjects()]);
    if (mine !== latestLoad.current) return;
    setDomains(d);
    setSubjects(s);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    Promise.all([getLearningDomains(true), getSubjects(), getContentPacks()])
      .then(([d, s, c]) => {
        if (cancelled) return;
        setDomains(d);
        setSubjects(s);
        setCatalogue(c);
      })
      .catch((e: unknown) => { if (!cancelled) setLoadError(apiErrorMessage(e, '')); });
    return () => { cancelled = true; };
  }, [attempt]);

  // After any change: re-read the Domains and preparations, and the picker's records
  // (a preparation's guides follow its Domain).
  const changed = async (msg?: string) => {
    if (msg) setMessage(msg);
    await Promise.all([load(), refresh()]);
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const made = await createLearningDomain({ name: name.trim(), description: description.trim() || null });
      setName('');
      setDescription('');
      await changed(`${made.name} is created. It holds nothing yet: put preparations in it below.`);
    } catch (err: unknown) {
      setCreateError(apiErrorMessage(err, 'Could not create the Domain. Nothing was changed.'));
    } finally {
      setCreating(false);
    }
  };

  const openRename = (d: LearningDomain) => {
    setRenaming(d);
    setRenameName(d.name);
    setRenameDescription(d.description ?? '');
    setRenameError(null);
  };

  const saveRename = async () => {
    if (!renaming) return;
    setRenameError(null);
    try {
      await updateLearningDomain(renaming.id, { name: renameName.trim(), description: renameDescription.trim() || null });
      setRenaming(null);
      await changed();
    } catch (err: unknown) {
      setRenameError(apiErrorMessage(err, 'Could not save. Nothing was changed.'));
    }
  };

  const openDelete = async (d: LearningDomain) => {
    setDeleting(d);
    setPreview(null);
    setDeleteError(null);
    try {
      setPreview(await getLearningDomainDeletePreview(d.id));
    } catch (err: unknown) {
      setDeleteError(apiErrorMessage(err, 'Could not read what deleting it would do. Nothing was changed.'));
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const res = await deleteLearningDomain(deleting.id);
      setDeleting(null);
      await changed(res.outcome === 'tombstoned'
        ? `${res.name} is deleted and kept read-only under "Deleted Domains", with its history.`
        : `${res.name} is deleted.`);
    } catch (err: unknown) {
      setDeleteError(apiErrorMessage(err, 'Could not delete the Domain. Nothing was changed.'));
    } finally {
      setDeleteBusy(false);
    }
  };

  if (loadError) {
    return (
      <Box>
        <PageHead eyebrow="Preparation portfolio" title="Domains" />
        <ErrorState what="Could not load your Domains." saved="nothing_to_save" detail={loadError || undefined} onRetry={() => setAttempt((n) => n + 1)} />
      </Box>
    );
  }
  if (domains === null) return <LoadingState label="Loading your Domains…" />;

  const live = domains.filter((d) => !d.deleted_at);
  const tombstones = domains.filter((d) => d.deleted_at);
  const standalone = subjects.filter((s) => !s.learning_domain_id);

  return (
    <Box>
      <PageHead
        eyebrow="Preparation portfolio"
        title="Domains"
        sub="A Domain is a broad subject you work in, such as Azure or Data Engineering. Its preparations are your objectives inside it. A preparation sits in one Domain or stands alone, and only you put it there: nothing is grouped by name."
        actions={<Button variant="outlined" component={RouterLink} to={prepLink('/preparations')}>My Preparations</Button>}
      />

      {message && (
        <Alert severity="success" sx={{ mt: '18px' }} onClose={() => setMessage(null)}>{message}</Alert>
      )}

      <Section>
        <Grid>
          <Panel component="section" aria-labelledby="create-domain-title">
            <PanelHead eyebrow="New" title="Create a Domain" titleId="create-domain-title" />
            <Box component="form" onSubmit={(e) => void create(e)} sx={{ display: 'grid', gap: '14px', mt: '14px' }}>
              <TextField
                label="Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Azure, Data Engineering"
                required
                slotProps={{ htmlInput: { maxLength: 150 } }}
              />
              <TextField
                label="What it covers (optional)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                slotProps={{ htmlInput: { maxLength: 300 } }}
              />
              {createError && <Alert severity="error">{createError}</Alert>}
              <Actions>
                <Button type="submit" variant="contained" color="ink" disabled={creating || !name.trim()}>
                  Create Domain
                </Button>
              </Actions>
            </Box>
          </Panel>
          <Panel soft component="section" aria-labelledby="domains-start-title">
            <PanelHead eyebrow="Where things start" title="Nothing moves by itself" titleId="domains-start-title" />
            <Detail sx={{ mt: '10px' }}>
              Every preparation starts standalone, with its roadmaps, guides and history exactly as before.
              Creating a Domain moves nothing. Making a preparation standalone again keeps all of its own
              history.
            </Detail>
            <Detail sx={{ mt: '10px' }}>
              Choose a Domain in the header picker to learn in it. Its roadmaps, guides, scenarios and labs
              then keep their own progress, apart from its preparations&apos;.
            </Detail>
          </Panel>
        </Grid>
      </Section>

      {live.length === 0 ? (
        <Section>
          <Note>No Domains yet. Create one above, then put preparations in it.</Note>
        </Section>
      ) : live.map((d) => (
        <Section key={d.id}>
          <DomainPanel
            domain={d}
            subjects={subjects}
            domains={live}
            catalogue={catalogue}
            onChanged={changed}
            onRename={openRename}
            onDelete={(x) => void openDelete(x)}
          />
        </Section>
      ))}

      <Section>
        <Panel component="section" aria-labelledby="standalone-title">
          <PanelHead eyebrow="Standalone" title="Preparations in no Domain" titleId="standalone-title" />
          {standalone.length === 0 ? (
            <Note sx={{ mt: '10px' }}>Every preparation is in a Domain.</Note>
          ) : standalone.map((s) => (
            <Row
              key={s.id}
              title={s.name}
              detail={s.kind === 'certification'
                ? 'Certification. Put it in a Domain to read a guide: a certification reads guides through its Domain.'
                : 'Skill.'}
              action={<Pill>{KIND_LABEL[s.kind]}</Pill>}
            />
          ))}
        </Panel>
      </Section>

      {tombstones.length > 0 && (
        <Section>
          <Panel soft component="section" aria-labelledby="deleted-domains-title">
            <PanelHead eyebrow="Kept for their history" title="Deleted Domains" titleId="deleted-domains-title">
              <Detail>Read-only. Their history stays with them and is never mixed into "no preparation".</Detail>
            </PanelHead>
            {tombstones.map((d) => (
              <Row key={d.id} title={d.name} detail={`Deleted ${fmtDate(d.deleted_at!)}.`} action={<Pill>Read-only</Pill>} />
            ))}
          </Panel>
        </Section>
      )}

      <Dialog open={renaming !== null} onClose={() => setRenaming(null)} maxWidth="sm" fullWidth aria-labelledby="rename-domain-title">
        <DialogTitle id="rename-domain-title">Rename {renaming?.name}</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'grid', gap: '14px', pt: '6px' }}>
            <TextField label="Name" value={renameName} onChange={(e) => setRenameName(e.target.value)} required
              slotProps={{ htmlInput: { maxLength: 150 } }} />
            <TextField label="What it covers (optional)" value={renameDescription}
              onChange={(e) => setRenameDescription(e.target.value)} slotProps={{ htmlInput: { maxLength: 300 } }} />
            {renameError && <Alert severity="error">{renameError}</Alert>}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRenaming(null)}>Cancel</Button>
          <Button variant="contained" color="ink" disabled={!renameName.trim()} onClick={() => void saveRename()}>Save</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={deleting !== null} onClose={() => setDeleting(null)} maxWidth="sm" fullWidth aria-labelledby="delete-domain-title">
        <DialogTitle id="delete-domain-title">Delete {deleting?.name}?</DialogTitle>
        <DialogContent>
          {preview === null && !deleteError && <LoadingState label="Reading what this would change…" />}
          {preview && (
            <Box component="ul" sx={{ pl: '20px', my: 0 }}>
              {deletePreviewLines(preview).map((line) => (
                <Typography key={line} component="li" variant="body2" sx={{ mb: '6px' }}>{line}</Typography>
              ))}
            </Box>
          )}
          {deleteError && <Alert severity="error" sx={{ mt: '10px' }}>{deleteError}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleting(null)}>Cancel</Button>
          <Button variant="contained" color="error" disabled={preview === null || deleteBusy} onClick={() => void confirmDelete()}>
            Delete Domain
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default DomainsPage;
