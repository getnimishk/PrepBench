// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { usePreparation } from './PreparationContext';
import { parsePrepParam } from './resolvePreparation';
import { withPrep } from '../services/prepLinks';

/**
 * Builds links that keep the active preparation (navigation design §5.3): inside a Domain
 * with a preparation open, `to` with `?prep`; otherwise `to` as it is, so a standalone
 * preparation's addresses don't change.
 *
 * A page about one preparation (its overview, its editor) names that one as `prepId`, because its
 * own address doesn't say `?prep`. Only a Domain header uses it: standalone addresses stay plain.
 *
 * Until the address has been checked, the header and the sidebar are already there: a link keeps the
 * preparation the address names as it is, so a quick click doesn't lose it.
 *
 * In its own file, beside rather than inside the provider's, so a test that mocks
 * `usePreparation` gets links built from its mock.
 */
export function usePrepLink(): (to: string, prepId?: number | null) => string {
  const { context, selectedId, prepState } = usePreparation();
  const { search } = useLocation();
  const named = prepState === 'resolving' ? parsePrepParam(new URLSearchParams(search).get('prep')) : null;
  return useCallback((to: string, prepId: number | null = selectedId) => {
    if (prepId === null && named !== null) return withPrep(to, named);
    return context?.kind === 'domain' && prepId !== null ? withPrep(to, prepId) : to;
  }, [context, selectedId, named]);
}
