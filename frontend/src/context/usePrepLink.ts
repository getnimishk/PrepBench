// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { usePreparation } from './PreparationContext';
import { parsePrepParam } from './resolvePreparation';
import { hrefForPreparation, withPrep } from '../services/prepLinks';

/**
 * Builds links that keep the active preparation (navigation design §5.3): inside a Domain
 * with a preparation open, `to` with `?prep`; otherwise `to` as it is, so a standalone
 * preparation's addresses don't change.
 *
 * A link about one preparation (its overview, its editor, a notification) passes its id: the link
 * then names it by `hrefForPreparation`, the rule `openPreparation` follows too, so only the
 * standalone header's own addresses stay plain. An explicit null names none.
 *
 * Until the address has been checked, the header and the sidebar are already there: a link keeps the
 * preparation the address names as it is, so a quick click doesn't lose it.
 *
 * In its own file, beside rather than inside the provider's, so a test that mocks
 * `usePreparation` gets links built from its mock.
 */
export function usePrepLink(): (to: string, prepId?: number | null) => string {
  const { provided, context, selectedId, prepState } = usePreparation();
  const { search } = useLocation();
  const named = prepState === 'resolving' ? parsePrepParam(new URLSearchParams(search).get('prep')) : null;
  return useCallback((to: string, prepId?: number | null) => {
    // Outside a provider (a page's unit test alone), as the gate does: addresses as they were.
    if (provided === false) return to;
    if (prepId === null) return withPrep(to, null);
    if (prepId !== undefined) return hrefForPreparation(context, to, prepId);
    if (named !== null) return withPrep(to, named);
    return context?.kind === 'domain' && selectedId !== null ? withPrep(to, selectedId) : to;
  }, [provided, context, selectedId, named]);
}
