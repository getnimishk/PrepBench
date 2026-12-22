// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Typography } from '@mui/material';
import { usePreparation } from '../../context/PreparationContext';
import { routeFor } from '../../services/routeContext';
import { PageHead } from '../ui/primitives';
import { ErrorState, LoadingState } from './States';
import { FocusAreaList } from './FocusAreaList';
import { PrepStateNotice, WhichPreparation } from './PrepStateNotice';
import { sectionFor } from './navigation';

/**
 * The one place that decides, before a page mounts, whether the page can be shown for where the
 * learner works (navigation design, Phase 1). Mounted in both layouts around every page.
 *
 * Its order: outside a provider, the page; still reading the preparations, a loading state (or
 * the failure, with Retry); an address naming a preparation that doesn't exist, or one elsewhere,
 * the prompt; a page that needs a preparation with none open, "Which preparation?" in a Domain or
 * the focus areas with no working context; otherwise the page. Only `prepState` decides, so a
 * refresh that keeps the resolution never swaps out a page that has mounted.
 */
export const PrepGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { provided, prepState, error, refresh, context, archivedPrep } = usePreparation();
  const { pathname, search } = useLocation();
  const confirmed = useRef(false);

  // After the learner confirms a preparation elsewhere, focus goes to the page they opened.
  useEffect(() => {
    if (prepState !== 'ok' || !confirmed.current) return undefined;
    confirmed.current = false;
    const frame = requestAnimationFrame(() => {
      const main = document.getElementById('main-content');
      const target = main?.querySelector<HTMLElement>('h1') ?? main;
      if (target && target !== main && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [prepState]);

  if (provided === false) return <>{children}</>;

  const section = sectionFor(pathname);
  const head = <PageHead title={section.title ?? (pathname === '/' ? 'Home' : 'PrepBench')} />;

  if (prepState === 'resolving') {
    if (error) return <ErrorState what={error} saved="nothing_to_save" onRetry={() => void refresh()} />;
    return <LoadingState label="Loading your preparations…" />;
  }

  // A page that needs no context (My Preparations, Settings…) is shown whatever the address's
  // preparation turns out to be: archiving the open one there must not swap the page out. An `owned`
  // page is not: it prompts and says "no longer exists" like any page, then checks its record's owner.
  const route = routeFor(pathname);
  if ((prepState === 'unknown' || prepState === 'elsewhere') && route?.need === 'global') return <>{children}</>;
  if (prepState === 'unknown') {
    if (context) return <>{head}<PrepStateNotice /></>;
    return (
      <>
        {head}
        <Typography sx={{ fontWeight: 700, mb: 2 }}>
          {archivedPrep
            ? `${archivedPrep.name} is archived. Choose where you work.`
            : 'This preparation no longer exists. Choose where you work.'}
        </Typography>
        <FocusAreaList />
      </>
    );
  }

  if (prepState === 'elsewhere') {
    return <>{head}<PrepStateNotice onConfirmed={() => { confirmed.current = true; }} /></>;
  }

  if (prepState === 'none' && route) {
    const needsOne = route.need === 'preparation' || route.need === 'unowned';
    if (context?.kind === 'domain' && needsOne) {
      return <>{head}<WhichPreparation navKey={section.key} path={`${pathname}${search}`} /></>;
    }
    if (context === null && route.need === 'preparation') {
      return (
        <>
          {head}
          <Typography sx={{ fontWeight: 700, mb: 2 }}>
            {section.title ?? 'This page'} works inside a preparation. Choose where you work.
          </Typography>
          <FocusAreaList />
        </>
      );
    }
  }

  return <>{children}</>;
};
