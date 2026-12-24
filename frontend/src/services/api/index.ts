// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

// Every call to the backend, by subject. Import from 'services/api', never from a file in it:
// that is the one path tests mock.
export { scopeParams, type ContextRef, type Scope } from '../scope';
export * from './client';
export * from './questions';
export * from './exams';
export * from './analytics';
export * from './imports';
export * from './system';
export * from './llm';
export * from './systemDesign';
export * from './recordings';
export * from './interview';
export * from './learning';
export * from './roadmaps';
export * from './designReviews';
export * from './subjects';
export * from './contentPacks';
export * from './learningDomains';
export * from './home';
export * from './review';
export * from './roles';
export * from './lakehouse';
