// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import fs from 'node:fs';
import path from 'node:path';
import { test as base, expect } from '@playwright/test';
import {
  BACKEND_KEEP_ALIVE_S, BACKEND_PORT_BASE, FRONTEND_PORT_BASE, E2E_DATA_DIR, e2eDbPath, frontendDir, TEMPLATE_DB,
} from './paths';
import { trackApi } from './helpers';
import { killTree, portInUse, startBackend, startServer } from './servers';

/**
 * Every Playwright worker gets its own app: its own backend on its own throwaway
 * database, recordings and secrets, and its own frontend in front of it.
 *
 * Tests assert on what a preparation owns, and several change app-wide state --
 * the theme, the profile's name, notification settings. With one shared backend
 * they could only run one at a time. With one backend a worker, a worker's tests
 * still run one after another against their own data, exactly as the whole suite
 * used to, and workers run side by side without seeing each other.
 *
 * Each worker's database starts as a copy of the template global-setup.ts built,
 * so migrations and the seed packs run once a run, not once a worker. It is named
 * for the worker (workerIndex), so a worker that replaces a failed one never waits
 * on Windows to release the old one's lock. Ports come from parallelIndex instead:
 * 0..workers-1, unique among the workers running at any moment -- across both
 * projects -- and reused by a replacement, so they stay inside the range
 * global-setup.ts checked was free.
 *
 * A worker starts again on a new copy for every spec file (`freshDatabase`). It used
 * to keep one database for the whole run, so what a page had to read depended on
 * every test before it: by the end there were over a hundred preparations, listing
 * them took 2-3 seconds, every page lists them, and whichever test came last timed
 * out on a screen that had nothing wrong with it. Tests in one file still share a
 * database, because some build on each other; a file whose tests each make a world
 * of their own asks for a new one per test.
 *
 * The frontend depends on the project: `preview` serves the production build
 * (built once by global-setup.ts); `dev` runs Vite's dev server, for the one spec
 * that needs React's development warnings (see playwright.config.ts).
 */

export type Frontend = 'preview' | 'dev';

const viteBin = path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js');

/** What this worker's current database was started for: a spec file, or one test of it. */
let databaseFor: string | undefined;

// Fixture callbacks name their hand-over `provide`, not the usual `use`: the
// React hooks lint rule takes a call to `use()` for React's hook.
export const test = base.extend<
  { freshDatabase: 'file' | 'test'; database: void },
  {
    frontend: Frontend;
    workerApp: {
      baseURL: string;
      startAgain: () => Promise<void>;
      /** Stop this worker's backend for real, its frontend still up. A test that does this starts it again, even on failure. */
      stopBackend: () => Promise<void>;
      /** Start it again on the same database. */
      startBackendAgain: () => Promise<void>;
    };
  }
>({
  frontend: ['preview', { scope: 'worker', option: true }],
  freshDatabase: ['file', { option: true }],

  database: [async ({ workerApp, freshDatabase }, provide, testInfo) => {
    const wanted = freshDatabase === 'test' ? `${testInfo.testId}/${testInfo.repeatEachIndex}/${testInfo.retry}` : testInfo.file;
    // The worker's first test has the copy it started with.
    if (databaseFor !== undefined && databaseFor !== wanted) await workerApp.startAgain();
    databaseFor = wanted;
    await provide();
  }, { auto: true, timeout: 120_000 }],

  workerApp: [async ({ frontend }, provide, workerInfo) => {
    const n = workerInfo.parallelIndex;
    const worker = `w${workerInfo.workerIndex}`;
    const backendPort = BACKEND_PORT_BASE + n;
    const frontendPort = FRONTEND_PORT_BASE + n;
    const logs = path.join(workerInfo.project.outputDir, 'servers');

    let copies = 0;
    let current: Parameters<typeof startBackend>[0];
    /** A backend on a new copy of the template. The copies before it are cleared by the next run. */
    const onNewCopy = () => {
      const id = `${worker}-${copies}`;
      copies += 1;
      const dbPath = e2eDbPath(id);
      // The template's WAL goes too: the backend that built it was stopped
      // without a checkpoint, and SQLite recovers the pair as one database.
      fs.copyFileSync(TEMPLATE_DB, dbPath);
      if (fs.existsSync(`${TEMPLATE_DB}-wal`)) fs.copyFileSync(`${TEMPLATE_DB}-wal`, `${dbPath}-wal`);
      // Read directly by db.ts, in this worker's process.
      process.env.PREPBENCH_E2E_DB_PATH = dbPath;
      current = {
        name: `backend ${id}`,
        port: backendPort,
        dbPath,
        recordingsDir: path.join(E2E_DATA_DIR, `e2e_recordings_${id}`),
        secretsDir: path.join(E2E_DATA_DIR, `e2e_secrets_${id}`),
        logFile: path.join(logs, `${id}-backend.log`),
      };
      return startBackend(current);
    };
    let backend = await onNewCopy();
    const stopBackend = async () => {
      killTree(backend);
      while (await portInUse(backendPort)) await new Promise((resolve) => setTimeout(resolve, 50));
    };
    const startBackendAgain = async () => {
      if (!await portInUse(backendPort)) backend = await startBackend({ ...current, logFile: current.logFile.replace(/\.log$/, '-again.log') });
    };
    const startAgain = async () => {
      await stopBackend();
      backend = await onNewCopy();
    };
    try {
      const app = await startServer({
        name: `${frontend} ${worker}`,
        command: process.execPath,
        args: [viteBin, ...(frontend === 'preview' ? ['preview'] : []), '--port', String(frontendPort), '--strictPort'],
        env: {
          PREPBENCH_API_TARGET: `http://127.0.0.1:${backendPort}`,
          PREPBENCH_API_KEEP_ALIVE_S: String(BACKEND_KEEP_ALIVE_S),
        },
        url: `http://127.0.0.1:${frontendPort}`,
        logFile: path.join(logs, `${worker}-${frontend}.log`),
      });
      try {
        await provide({ baseURL: `http://127.0.0.1:${frontendPort}`, startAgain, stopBackend, startBackendAgain });
      } finally {
        killTree(app);
      }
    } finally {
      killTree(backend);
    }
  }, { scope: 'worker', auto: true, timeout: 300_000 }],

  // Counted from the first request, so any helper can wait for a page to have its data.
  page: async ({ page }, provide) => {
    await trackApi(page);
    await provide(page);
  },

  // Everything a test opens -- pages and the `request` fixture alike -- goes to this worker's app,
  // once its database is the one the test is meant to have.
  baseURL: async ({ workerApp, database }, provide) => {
    void database;
    await provide(workerApp.baseURL);
  },
});

export { expect };
