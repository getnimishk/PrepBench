// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/** The one HTTP client: where the server is, and whether it answers. */

import axios from 'axios';
import { connection } from '../connection';
import { isUnreachable } from '../apiError';

export const API_BASE = '/api/v1';

export const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Every answer from the server says it is there; a request with no answer at
// all says it is not. See services/connection.
api.interceptors.response.use(
  (response) => {
    connection.report('online');
    return response;
  },
  (error) => {
    connection.report(isUnreachable(error) ? 'unreachable' : 'online');
    return Promise.reject(error);
  },
);

/** Whether the server answers now. Resolves either way; never throws. */
export const pingServer = async (): Promise<boolean> => {
  try {
    await api.get('/system/health', { timeout: 4000 });
    return true;
  } catch {
    return false;
  }
};
