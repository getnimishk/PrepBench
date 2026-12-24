// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { fnv1a } from './fnv1a';

// The published FNV-1a 32-bit test vectors: saved ids depend on this never changing.
describe('fnv1a', () => {
  it.each([['', '811c9dc5'], ['a', 'e40c292c'], ['foobar', 'bf9cf968']])('hashes %j to %s', (text, hash) => {
    expect(fnv1a(text)).toBe(hash);
  });
});
