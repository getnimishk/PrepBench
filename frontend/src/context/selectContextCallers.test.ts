// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Navigation design, Phase 1: only the header picker and the focus-area list change where the
 * learner works (plus the provider itself). Every other "Switch to" / "Open" opens a page by its
 * address (`openPreparation`), and the resolver asks before anything moves to another context.
 */
const SRC = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('who may change the header', () => {
  // The provider writes the header through its own storeHeader, so it never calls selectContext.
  it("only the header picker and the focus-area list call selectContext", () => {
    const callers = sourceFiles(SRC)
      .filter((file) => readFileSync(file, 'utf8').includes('selectContext('))
      .map((file) => relative(SRC, file).split(sep).join('/'))
      .sort();
    expect(callers).toEqual([
      'components/common/FocusAreaList.tsx',
      'components/common/PreparationPicker.tsx',
    ]);
  });
});
