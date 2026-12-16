// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { Box, Button, Link, Menu, MenuItem, Typography } from '@mui/material';
import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { usePreparation } from '../../context/PreparationContext';
import { switchTarget } from '../../services/prepLinks';
import { NARROW_QUERY } from '../../theme/tokens';
import { sectionFor } from './navigation';

/**
 * Where the learner is, under the header (navigation design §5.7):
 *
 *   Databricks  ›  [ Associate ▾ ]  ›  Question Bank
 *
 * The Domain goes back to Domain Home. The switcher moves between the Domain's preparations,
 * keeping the page when the other one has it, and never changes the header. A standalone
 * preparation shows only `Agentic AI › Page`. With no preparation open there is nothing to say.
 */

const crumbSx = {
  fontSize: (t: { typography: { pxToRem: (px: number) => string } }) => t.typography.pxToRem(13),
  fontWeight: 650,
} as const;

const Separator: React.FC = () => (
  <Box component="span" aria-hidden sx={{ display: 'inline-flex', color: 'pb.faint' }}>
    <ChevronRight size={14} />
  </Box>
);

/** `plain`: in a focus page (a sitting, a recording), the same crumbs as text, with nothing to click. */
export const PrepBar: React.FC<{ plain?: boolean }> = ({ plain = false }) => {
  const { context, domain, selected, preparations, prepState } = usePreparation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);

  const pageTitle = pathname === '/' ? null : sectionFor(pathname).title;
  const inDomain = context?.kind === 'domain' && domain !== null && selected !== null;
  const standalone = context?.kind === 'track' && selected !== null && pageTitle !== null;
  // While the address is checked the bar names nothing (navigation design, Phase 1).
  if (prepState === 'resolving' || (!inDomain && !standalone)) return null;

  // In the Domain's order as the server gives it; archived preparations aren't in `preparations`.
  const members = inDomain
    ? domain.tracks.map((t) => preparations.find((p) => p.id === t.id)).filter((p) => p !== undefined)
    : [];

  const items: React.ReactNode[] = [];
  if (inDomain && plain) {
    items.push(
      <Typography component="span" sx={crumbSx}>{domain.name}</Typography>,
      <Typography component="span" sx={crumbSx}>{selected.name}</Typography>,
    );
  } else if (inDomain) {
    items.push(
      <Link component={RouterLink} to="/" underline="hover" color="text.primary" sx={crumbSx}>{domain.name}</Link>,
      <>
        <Button
          variant="outlined"
          size="small"
          onClick={(e) => setAnchor(e.currentTarget)}
          endIcon={<ChevronDown size={14} />}
          aria-haspopup="menu"
          aria-expanded={anchor ? true : undefined}
          aria-label={`Switch preparation, current: ${selected.name}`}
          sx={{ ...crumbSx, py: '1px', px: '8px', maxWidth: 320, [NARROW_QUERY]: { maxWidth: '60vw' } }}
        >
          <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selected.name}
          </Box>
        </Button>
        <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
          {members.map((p) => (
            <MenuItem
              key={p.id}
              selected={p.id === selected.id}
              onClick={() => {
                setAnchor(null);
                if (p.id !== selected.id) navigate(switchTarget(pathname, p));
              }}
              sx={{ gap: 1 }}
            >
              <Box sx={{ width: 16, display: 'inline-flex' }}>{p.id === selected.id && <Check size={14} />}</Box>
              {p.name}
            </MenuItem>
          ))}
        </Menu>
      </>,
    );
  } else {
    items.push(<Typography component="span" sx={crumbSx}>{selected!.name}</Typography>);
  }
  if (pageTitle) {
    items.push(<Typography component="span" aria-current="page" sx={{ ...crumbSx, color: 'pb.muted' }}>{pageTitle}</Typography>);
  }

  return (
    <Box
      component="nav"
      // Not "Breadcrumb": the roadmap topic, guide and demonstrate pages have their own, and two
      // landmarks of one name fail axe (landmark-unique).
      aria-label="Where you are"
      sx={{
        px: '34px', pt: '10px', borderBottom: '1px solid', borderColor: 'divider',
        pb: '10px', bgcolor: 'background.default', [NARROW_QUERY]: { px: '15px' },
      }}
    >
      <Box
        component="ol"
        sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', m: 0, p: 0, listStyle: 'none' }}
      >
        {items.map((item, i) => (
          <Box component="li" key={i} sx={{ display: 'inline-flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
            {i > 0 && <Separator />}
            {item}
          </Box>
        ))}
      </Box>
    </Box>
  );
};
