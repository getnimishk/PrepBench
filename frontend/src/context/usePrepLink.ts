// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { useCallback } from 'react';
import { usePreparation } from './PreparationContext';
import { withPrep } from '../services/prepLinks';

/**
 * Builds links that keep the active preparation (navigation design §5.3): inside a Domain
 * with a preparation open, `to` with `?prep`; otherwise `to` as it is, so a standalone
 * preparation's addresses don't change.
 *
 * In its own file, beside rather than inside the provider's, so a test that mocks
 * `usePreparation` gets links built from its mock.
 */
export function usePrepLink(): (to: string) => string {
  const { context, selectedId } = usePreparation();
  return useCallback(
    (to: string) => (context?.kind === 'domain' && selectedId !== null ? withPrep(to, selectedId) : to),
    [context, selectedId],
  );
}
