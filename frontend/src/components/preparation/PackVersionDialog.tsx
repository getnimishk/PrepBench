// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Link, Typography } from '@mui/material';
import { listNames } from '../../services/curriculumEdits';
import { guidePreviewPath } from '../../services/packSource';
import type { PackFollowers } from '../../types/subject';
import { usePrepLink } from '../../context/usePrepLink';

/** A change to which version of a guide a preparation (or a Domain) reads. */
export interface PackChange {
  /** `upgrade`: move a pin to a newer version. `follow-domain`: drop a preparation's
   *  own pin, so it follows its Domain's again. */
  kind: 'upgrade' | 'follow-domain';
  packId: string;
  title: string;
  fromVersion: number;
  toVersion: number;
  /** The preparation or Domain whose pin changes. */
  contextName: string;
  /** For `follow-domain`: the Domain followed from now on. */
  domainName?: string | null;
  /** For a Domain's upgrade: who moves with it and who keeps their own pin. */
  followers?: PackFollowers | null;
}

/**
 * Confirms a version change before it happens (Domains spec §6.2). Never silent:
 *  - an upgrade says scenario checks start fresh under the new version, earlier
 *    attempts stay readable as history (lab runs too), and chapter marks are per
 *    version; it offers a read-only preview first (decision 20);
 *  - a Domain's upgrade also lists every preparation that moves with it and every
 *    one with its own pin that doesn't -- the one place a preparation's version
 *    changes because of another context;
 *  - dropping a preparation's own pin says which version it follows from then on.
 */
export const PackVersionDialog: React.FC<{
  change: PackChange | null;
  /** The preparation whose pin changes, so the preview opens as it; null for a Domain's own pin,
   *  whose preview must not borrow whichever preparation is open. */
  preparationId: number | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ change, preparationId, busy, onCancel, onConfirm }) => {
  const prepLink = usePrepLink();
  const open = change !== null;
  if (!change) return <Dialog open={false} onClose={onCancel} aria-labelledby="pack-version-title" />;
  const { kind, title, fromVersion: from, toVersion: to, contextName, domainName, followers } = change;

  const history = `Scenario checks start fresh under version ${to}; your version ${from} attempts stay readable `
    + `as version ${from} history, and lab runs follow the same rule. Chapters marked read in version ${from} `
    + `show unread in version ${to}.`;

  return (
    <Dialog open={open} onClose={onCancel} maxWidth="sm" fullWidth aria-labelledby="pack-version-title">
      <DialogTitle id="pack-version-title">
        {kind === 'upgrade'
          ? `Update ${title} to version ${to}?`
          : `Follow ${domainName ?? 'the Domain'} for ${title}?`}
      </DialogTitle>
      <DialogContent>
        {kind === 'follow-domain' ? (
          <Typography variant="body2" sx={{ mb: 1.5 }}>
            {`${contextName} stops using its own version ${from} and reads ${domainName ?? 'its Domain'}'s `
              + `version ${to} from now on.`}
          </Typography>
        ) : (
          <Typography variant="body2" sx={{ mb: 1.5 }}>
            {`${contextName} reads version ${from} now.`}
          </Typography>
        )}

        {kind === 'upgrade' && followers && (
          <>
            <Typography variant="body2" sx={{ mb: 1 }}>
              {followers.following.length > 0
                ? `Moves to version ${to} too: ${listNames(followers.following.map((f) => f.name))}.`
                : 'No preparation in this Domain follows its pin.'}
            </Typography>
            {followers.overriding.length > 0 && (
              <Typography variant="body2" sx={{ mb: 1 }}>
                {`Not affected, because they keep their own pin: ${listNames(
                  followers.overriding.map((f) => `${f.name} (version ${f.own_version})`),
                )}.`}
              </Typography>
            )}
          </>
        )}

        {from !== to && <Typography variant="body2" sx={{ mb: 1.5 }}>{history}</Typography>}

        {from !== to && (
          <Typography variant="body2">
            <Link component={RouterLink} to={prepLink(guidePreviewPath(change.packId, to), preparationId)}>
              Preview version {to} first
            </Link>
            {' '}(read-only; nothing is recorded).
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="contained" onClick={onConfirm} disabled={busy}>
          {kind === 'upgrade' ? `Update to version ${to}` : `Follow ${domainName ?? 'the Domain'}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
