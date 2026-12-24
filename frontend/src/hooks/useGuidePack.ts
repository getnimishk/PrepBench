// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { useEffect, useState } from 'react';
import { getContentPack } from '../services/api';
import { apiErrorMessage } from '../services/apiError';
import type { ContentPackDetail } from '../types/contentPack';

/**
 * One version of a guide, read again when the pack or the version changes (attaching a pack
 * shows its pinned text without a reload). Only the latest request's answer is applied.
 * `error` is the server's own words, or empty when it gave none; null while there is no error.
 */
export function useGuidePack(packId: string | undefined, version: number | null) {
  const [pack, setPack] = useState<ContentPackDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!packId) return undefined;
    let cancelled = false;
    setPack(null);
    setError(null);
    getContentPack(packId, version ?? undefined)
      .then((result) => { if (!cancelled) setPack(result); })
      .catch((err) => { if (!cancelled) setError(apiErrorMessage(err, '')); });
    return () => { cancelled = true; };
  }, [packId, version, attempt]);

  return { pack, error, retry: () => setAttempt((n) => n + 1) };
}
