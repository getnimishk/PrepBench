// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HomePage } from './HomePage';
import { getSubjectCapabilities, UNASSIGNED_CAPABILITIES } from '../services/capabilities';
import type { Subject } from '../types/subject';
import type { SubjectCapabilityProfile } from '../types/capabilities';

// API mocks
const mockGetSubjects = vi.fn();
const mockGetHomeSummary = vi.fn();
const mockGetOtherPreparation = vi.fn();
const mockGetFocusTopics = vi.fn();
const mockGetDailyGoals = vi.fn();
const mockGetRoadmaps = vi.fn();
const mockGetRoles = vi.fn();
const mockGetRole = vi.fn();
const mockGetEvidence = vi.fn();
const mockGetRoadmap = vi.fn();

vi.mock('../services/api', () => ({
  getSubjects: (...a: unknown[]) => mockGetSubjects(...a),
  getHomeSummary: (...a: unknown[]) => mockGetHomeSummary(...a),
  getOtherPreparation: (...a: unknown[]) => mockGetOtherPreparation(...a),
  getFocusTopics: (...a: unknown[]) => mockGetFocusTopics(...a),
  getDailyGoals: (...a: unknown[]) => mockGetDailyGoals(...a),
  getScopedRoadmaps: (...a: unknown[]) => mockGetRoadmaps(...a),
  getRoles: (...a: unknown[]) => mockGetRoles(...a),
  getRole: (...a: unknown[]) => mockGetRole(...a),
  getEvidence: (...a: unknown[]) => mockGetEvidence(...a),
  getRoadmap: (...a: unknown[]) => mockGetRoadmap(...a),
}));

// The learner's own roles: Home names a role only when one of its requirements is this preparation.
const ROLES = [
  { id: 11, name: 'Scrum Master', requirements: [{ subject_id: 1 }] },
  { id: 12, name: 'Data Platform Lead', requirements: [{ subject_id: 2 }, { subject_id: 6 }] },
];

// Preparation context mock
interface MockPrepContext {
  selectedId: number | null;
  selected: Subject | null;
  capabilities: SubjectCapabilityProfile;
  selectContext?: (ref: { kind: 'track' | 'domain'; id: number } | null) => void;
  loading: boolean;
  provided?: boolean;
}

const mockSelect = vi.fn();
const mockContext: MockPrepContext = {
  selectedId: 1,
  selected: null,
  capabilities: getSubjectCapabilities(1),
  selectContext: (...a: unknown[]) => mockSelect(...a),
  loading: false,
};

vi.mock('../context/PreparationContext', () => ({
  usePreparation: () => mockContext,
}));

// Test subjects fixtures
const PSM1_SUBJECT: Subject = {
  id: 1,
  name: 'Professional Scrum Master I',
  slug: 'psm-i',
  kind: 'certification',
  pass_mark: 85,
  exam_question_count: 80,
  exam_minutes: 60,
  question_count: 709,
  has_exam_profile: true,
  is_archived: false,
  display_order: 1,
  readiness: {
    state: 'almost_there',
    mock_count: 7,
    pass_mark: 85,
    recent_scores: [83.8, 71.2, 70.0, 82.5, 87.5, 92.5, 60.0],
    latest_taken_at: '2026-09-01T12:00:00Z',
    is_stale: false,
    domains: [
      { domain: 'Managing Products with Agility', state: 'developing', answered: 148, score_pct: 78.5 },
      { domain: 'Developing People and Teams', state: 'solid', answered: 162, score_pct: 88.0 },
    ],
    weakest_domain: 'Managing Products with Agility',
    points_per_mock: 2.1,
    blockers: [{ kind: 'below_pass', value: 82.5, target: 85, count: 1 }],
  },
};

const KAFKA_SUBJECT: Subject = {
  id: 4,
  name: 'Kafka CCDAK',
  slug: 'kafka-ccdak',
  kind: 'certification',
  pass_mark: 83,
  exam_question_count: 55,
  exam_minutes: 90,
  question_count: 0, // 0 loaded questions in DB!
  has_exam_profile: true,
  is_archived: false,
  display_order: 4,
  readiness: {
    state: 'needs_evaluation',
    mock_count: 0,
    pass_mark: 83,
    recent_scores: [],
    latest_taken_at: null,
    is_stale: false,
    domains: [],
    weakest_domain: null,
    blockers: [{ kind: 'no_exam_profile' }],
  },
};

const ADF_SUBJECT: Subject = {
  id: 6,
  name: 'Azure Data Factory',
  slug: 'azure-data-factory',
  kind: 'skill',
  pass_mark: null,
  exam_question_count: null,
  exam_minutes: null,
  question_count: 0,
  has_exam_profile: false,
  is_archived: false,
  display_order: 6,
  description: 'Enterprise data integration pipelines, orchestration, and monitoring',
  readiness: {
    state: 'needs_evaluation',
    mock_count: 0,
    pass_mark: null,
    recent_scores: [],
    latest_taken_at: null,
    is_stale: false,
    domains: [],
    weakest_domain: null,
    blockers: [],
  },
};

const DATABRICKS_SUBJECT: Subject = {
  id: 2,
  name: 'Databricks Lakehouse',
  slug: 'databricks',
  kind: 'skill',
  pass_mark: null,
  exam_question_count: null,
  exam_minutes: null,
  question_count: 0,
  has_exam_profile: false,
  is_archived: false,
  display_order: 2,
  description: 'Delta Lake lakehouse platform, Medallion architecture, and compute clusters',
  readiness: {
    state: 'needs_evaluation',
    mock_count: 0,
    pass_mark: null,
    recent_scores: [],
    latest_taken_at: null,
    is_stale: false,
    domains: [],
    weakest_domain: null,
    blockers: [],
  },
};

const SYSTEM_DESIGN_SUBJECT: Subject = {
  id: 3,
  name: 'System Design',
  slug: 'system-design',
  kind: 'skill',
  pass_mark: null,
  exam_question_count: null,
  exam_minutes: null,
  question_count: 0,
  has_exam_profile: false,
  is_archived: false,
  display_order: 3,
  description: 'Distributed architectures, scaling, consensus, and fault tolerance',
  readiness: {
    state: 'needs_evaluation',
    mock_count: 0,
    pass_mark: null,
    recent_scores: [],
    latest_taken_at: null,
    is_stale: false,
    domains: [],
    weakest_domain: null,
    blockers: [],
  },
};

const AGENTIC_AI_SUBJECT: Subject = {
  id: 5,
  name: 'Agentic AI',
  slug: 'agentic-ai',
  kind: 'skill',
  pass_mark: null,
  exam_question_count: null,
  exam_minutes: null,
  question_count: 0,
  has_exam_profile: false,
  is_archived: false,
  display_order: 5,
  description: 'Autonomous multi-agent architectures, tool use, and cognitive workflows',
  readiness: {
    state: 'needs_evaluation',
    mock_count: 0,
    pass_mark: null,
    recent_scores: [],
    latest_taken_at: null,
    is_stale: false,
    domains: [],
    weakest_domain: null,
    blockers: [],
  },
};

const ALL_SUBJECTS = [
  PSM1_SUBJECT,
  DATABRICKS_SUBJECT,
  SYSTEM_DESIGN_SUBJECT,
  KAFKA_SUBJECT,
  AGENTIC_AI_SUBJECT,
  ADF_SUBJECT,
];

const renderHomePage = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/preparations" element={<div>Preparations Workspace</div>} />
        <Route path="/exam-setup" element={<div>Exam Setup</div>} />
        <Route path="/lab" element={<div>Learning Lab</div>} />
        <Route path="/interview-practice" element={<div>Interview Practice</div>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mockSelect.mockReset();
  mockGetRoles.mockResolvedValue(ROLES.map(({ id, name }) => ({ id, name })));
  mockGetRole.mockImplementation((id: number) => Promise.resolve(ROLES.find((r) => r.id === id)));
  mockGetEvidence.mockResolvedValue({ items: [], counts: { activity: 0, completed: 0, demonstrated: 0, evidenced: 0 } });
  mockGetSubjects.mockResolvedValue(ALL_SUBJECTS);
  mockGetHomeSummary.mockResolvedValue({
    resumable: null,
    unreviewed_total: 0,
    due_for_review: 0,
    per_subject: [{ subject_id: 1, unreviewed: 0 }],
    mock_count: 7,
    mock_accuracy: 78.5,
    subjects_total: 6,
    subjects_ready: 0,
  });
  mockGetOtherPreparation.mockResolvedValue([]);
  mockGetFocusTopics.mockResolvedValue([]);
  mockGetRoadmaps.mockResolvedValue([]);
  mockGetDailyGoals.mockRejectedValue(new Error('no goals'));
});

/**
 * ADF's lab while any one experiment is not built: the registry derives INTEGRATION_PENDING
 * (services/adfLab/experiments.ts adfLabStatus). The pending Home must keep working for that case,
 * so these tests hold it explicitly; ADF with all five built is AVAILABLE (see Regression 4).
 */
const ADF_LAB_PENDING = () => ({ ...getSubjectCapabilities(6), learningLabStatus: 'INTEGRATION_PENDING' as const });

describe('Phase 3 — Unified Home & Certification Readiness Integration', () => {
  it('correctly renders PSM I: separates formal verdict (NOT READY) from coaching note (Almost there)', async () => {
    mockContext.selectedId = 1;
    mockContext.selected = PSM1_SUBJECT;
    mockContext.capabilities = getSubjectCapabilities(1);

    renderHomePage();

    // Subject context in eyebrow and section 1
    expect(await screen.findByRole('heading', { name: 'Almost there' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Professional Scrum Master I' })).toBeInTheDocument();

    // Section 1: What am I preparing for?
    const panel1 = screen.getByRole('region', { name: '1. What am I preparing for?' });
    expect(within(panel1).getByText('Active Focus · Certification Track')).toBeInTheDocument();
    expect(within(panel1).getByText(/Pass Mark:\s*85%/)).toBeInTheDocument();
    // Target roles are the learner's own roles that name this preparation -- never a list made up for it.
    expect(await within(panel1).findByText('Scrum Master')).toBeInTheDocument();
    expect(within(panel1).queryByText(/Data Platform Lead/)).not.toBeInTheDocument();

    // Section 2: Am I ready? Formal Verdict vs Coaching Note
    const panel2 = screen.getByRole('region', { name: '2. Am I ready?' });
    expect(within(panel2).getByText('Verdict: NOT READY')).toBeInTheDocument();
    expect(within(panel2).getByText(/Coaching Note:\s*Almost there/)).toBeInTheDocument();

    // Sourced from real production readiness engine:
    expect(within(panel2).getByText('Managing Products with Agility (148 questions answered)')).toBeInTheDocument();
    expect(within(panel2).getByText(/79%\s*· Developing/)).toBeInTheDocument();
    expect(within(panel2).getByText('Developing People and Teams (162 questions answered)')).toBeInTheDocument();

    // Section 4: What can I practice?
    const panel4 = screen.getByRole('region', { name: '4. What can I practice?' });
    expect(within(panel4).getByRole('link', { name: 'Start Mock' })).toBeInTheDocument();
    expect(within(panel4).getByRole('link', { name: 'Open Bank' })).toBeInTheDocument();

    // Section 5: Learning Lab informative fallback for PSM I
    const panel5 = screen.getByRole('region', { name: '5. What can I experiment with? (Learning Lab)' });
    expect(within(panel5).getByText('Learning Lab Not Configured for Professional Scrum Master I')).toBeInTheDocument();
  });

  it('correctly renders Kafka CCDAK: formal verdict DATA NOT AVAILABLE, mock button disabled with 0 Qs alert', async () => {
    mockContext.selectedId = 4;
    mockContext.selected = KAFKA_SUBJECT;
    mockContext.capabilities = getSubjectCapabilities(4);

    renderHomePage();

    // Section 1: Kafka details
    const panel1 = await screen.findByRole('region', { name: '1. What am I preparing for?' });
    expect(within(panel1).getByText(/Kafka CCDAK/)).toBeInTheDocument();
    expect(within(panel1).getByText(/0 Questions loaded in current dataset/)).toBeInTheDocument();

    // Section 2: Formal verdict DATA NOT AVAILABLE
    const panel2 = screen.getByRole('region', { name: '2. Am I ready?' });
    expect(within(panel2).getByText('Verdict: DATA NOT AVAILABLE')).toBeInTheDocument();

    // Section 4: Mock exam CTA is disabled because bank is empty
    const panel4 = screen.getByRole('region', { name: '4. What can I practice?' });
    const mockBtn = within(panel4).getByRole('button', { name: '0 Qs Loaded' });
    expect(mockBtn).toBeDisabled();

    // Top primary CTA is disabled
    const topDisabledBtn = screen.getByRole('button', { name: '0 Questions Loaded' });
    expect(topDisabledBtn).toBeDisabled();
  });

  it('correctly renders ADF: Skill track with SKILL COMPETENCY TRACKING, pending lab state, and no exam simulator', async () => {
    mockContext.selectedId = 6;
    mockContext.selected = ADF_SUBJECT;
    mockContext.capabilities = ADF_LAB_PENDING();

    renderHomePage();

    // Section 1: ADF is a Skill Track
    const panel1 = await screen.findByRole('region', { name: '1. What am I preparing for?' });
    expect(within(panel1).getByText(/Azure Data Factory/)).toBeInTheDocument();
    expect(within(panel1).getByText('Active Focus · Professional Skill Track')).toBeInTheDocument();
    expect(within(panel1).getByText(/Skill Track · Continuous competency evaluation/)).toBeInTheDocument();

    // Section 2: Status is SKILL COMPETENCY TRACKING
    const panel2 = screen.getByRole('region', { name: '2. Am I ready?' });
    expect(within(panel2).getByText('Status: SKILL COMPETENCY TRACKING')).toBeInTheDocument();
    expect(within(panel2).queryByText(/Verdict: READY/)).not.toBeInTheDocument();

    // Top CTA is disabled pending integration
    const topCta = screen.getByRole('button', { name: 'Behaviour Lab (Integration Pending)' });
    expect(topCta).toBeDisabled();

    // Section 4: Practice formats include Scenarios and pending Behaviour Labs, but NO mock exam simulator
    const panel4 = screen.getByRole('region', { name: '4. What can I practice?' });
    expect(within(panel4).getByRole('button', { name: 'Integration Pending' })).toBeDisabled();
    expect(within(panel4).getByRole('link', { name: 'Explore Scenarios' })).toHaveAttribute('href', '/scenarios');
    expect(within(panel4).queryByRole('button', { name: 'Start Mock' })).not.toBeInTheDocument();

    // Section 5: Learning Lab informative integration pending view
    const panel5 = screen.getByRole('region', { name: '5. What can I experiment with? (Learning Lab)' });
    expect(within(panel5).getByText('ADF Behaviour Labs — Scheduled for Phase 5 Integration')).toBeInTheDocument();
    expect(within(panel5).getByText('Concurrency & Parallelism Budget (Phase 5)')).toBeInTheDocument();
    expect(within(panel5).getByText('Watermark CDC & Fault Tolerance (Phase 5)')).toBeInTheDocument();
  });

  it('correctly renders Databricks Lakehouse: Lakehouse Lab CTA, System Lab experiment, no cert exam', async () => {
    mockContext.selectedId = 2;
    mockContext.selected = DATABRICKS_SUBJECT;
    mockContext.capabilities = getSubjectCapabilities(2);

    renderHomePage();

    // Top CTA opens Lakehouse Lab (never Behaviour Lab)
    const labLinks = await screen.findAllByRole('link', { name: 'Open Lakehouse Lab' });
    expect(labLinks[0]).toHaveAttribute('href', '/databricks-sandbox');
    expect(screen.queryByRole('link', { name: 'Open Behaviour Lab' })).not.toBeInTheDocument();

    // Section 1: Databricks details
    const panel1 = screen.getByRole('region', { name: '1. What am I preparing for?' });
    expect(within(panel1).getByText(/Databricks Lakehouse/)).toBeInTheDocument();
    expect(await within(panel1).findByText('Data Platform Lead')).toBeInTheDocument();
    expect(within(panel1).queryByText(/Scrum Master/)).not.toBeInTheDocument();

    // Section 5: End-to-End Lakehouse Migration
    const panel5 = screen.getByRole('region', { name: '5. What can I experiment with? (Learning Lab)' });
    expect(within(panel5).getByText('End-to-End Lakehouse Migration')).toBeInTheDocument();
    expect(within(panel5).getByRole('link', { name: 'Open Lakehouse Lab' })).toHaveAttribute('href', '/databricks-sandbox');
  });

  it('correctly renders System Design: Interview CTAs, System Design studio, and no cert exam', async () => {
    mockContext.selectedId = 3;
    mockContext.selected = SYSTEM_DESIGN_SUBJECT;
    mockContext.capabilities = getSubjectCapabilities(3);

    renderHomePage();

    // Top CTA is Practice Interview
    const interviewLink = await screen.findByRole('link', { name: 'Practice Interview' });
    expect(interviewLink).toHaveAttribute('href', '/interview-practice');

    // Section 4: Practice includes System Design Studio & Verbal Interview
    const panel4 = screen.getByRole('region', { name: '4. What can I practice?' });
    expect(within(panel4).getByRole('link', { name: 'Open Studio' })).toHaveAttribute('href', '/system-design');
    expect(within(panel4).getByRole('link', { name: 'Practice Rounds' })).toHaveAttribute('href', '/interview-practice');
    expect(within(panel4).queryByRole('button', { name: 'Start Mock' })).not.toBeInTheDocument();
  });

  it('correctly renders Agentic AI: Skill track with Roadmap curriculum', async () => {
    mockContext.selectedId = 5;
    mockContext.selected = AGENTIC_AI_SUBJECT;
    mockContext.capabilities = getSubjectCapabilities(5);

    renderHomePage();

    const panel1 = await screen.findByRole('region', { name: '1. What am I preparing for?' });
    expect(within(panel1).getByText(/Focus Track:\s*Agentic AI/)).toBeInTheDocument();
    // No role of the learner's names Agentic AI: Home says so and offers to add one.
    expect(await within(panel1).findByText('No target role linked yet')).toBeInTheDocument();
    expect(within(panel1).queryByText(/AI Systems Engineer/)).not.toBeInTheDocument();
  });

  it('leaves the target roles unsaid when they could not be read', async () => {
    mockContext.selectedId = 5;
    mockContext.selected = AGENTIC_AI_SUBJECT;
    mockContext.capabilities = getSubjectCapabilities(5);
    mockGetRoles.mockRejectedValue(new Error('offline'));

    renderHomePage();

    const panel1 = await screen.findByRole('region', { name: '1. What am I preparing for?' });
    await waitFor(() => expect(mockGetRoles).toHaveBeenCalled());
    expect(within(panel1).queryByText('No target role linked yet')).not.toBeInTheDocument();
  });

  it('correctly renders Unassigned state when selectedId is null, without defaulting silently to PSM I or ADF', async () => {
    mockContext.selectedId = null;
    mockContext.selected = null;
    mockContext.capabilities = UNASSIGNED_CAPABILITIES;

    renderHomePage();

    // Renders the dedicated Unassigned view
    expect(await screen.findByRole('heading', { name: 'Choose Your Focus Area' })).toBeInTheDocument();
    expect(screen.getByText('Registered Subjects & Skill Tracks')).toBeInTheDocument();

    // Lists all subjects with direct selection action
    expect(screen.getByText('Select Professional Scrum Master I')).toBeInTheDocument();
    expect(screen.getByText('Select Azure Data Factory')).toBeInTheDocument();
    expect(screen.getByText('Select Databricks Lakehouse')).toBeInTheDocument();

    // Choosing one makes it where the learner works (Phase 1: the header's choice, Home's list)
    fireEvent.click(screen.getByText('Select Azure Data Factory'));
    expect(mockSelect).toHaveBeenCalledWith({ kind: 'track', id: 6 });
  });

  it('gives a chosen Domain its own Home, never the unassigned view or a Track’s (Domains spec §7)', async () => {
    const ctx = mockContext as MockPrepContext & Record<string, unknown>;
    const selectContext = vi.fn();
    const openPreparation = vi.fn();
    Object.assign(ctx, {
      selectedId: null, selected: null, capabilities: UNASSIGNED_CAPABILITIES, selectContext, openPreparation,
      domain: {
        id: 3, name: 'Azure Data Engineering', description: null, display_order: 0, created_at: '2026-12-01T00:00:00',
        deleted_at: null, tracks: [], pack_count: 0, roadmap_count: 0, content_packs: [], saved_answer_count: 0,
      },
    });
    mockGetSubjects.mockResolvedValue(ALL_SUBJECTS.map((s) => (s.id === 6 ? { ...s, learning_domain_id: 3 } : s)));
    try {
      renderHomePage();
      expect(await screen.findByRole('heading', { name: 'Azure Data Engineering', level: 1 })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Choose Your Focus Area' })).toBeNull();
      const tracks = screen.getByRole('region', { name: 'Each as itself' });
      expect(within(tracks).getByRole('heading', { name: 'Azure Data Factory', level: 3 })).toBeInTheDocument();
      expect(within(tracks).queryByRole('heading', { name: 'Professional Scrum Master I' })).toBeNull();
      // Its own roadmaps are asked for as the Domain; no Track's figures are read for it.
      await waitFor(() => expect(mockGetRoadmaps).toHaveBeenCalledWith({ kind: 'domain', id: 3 }));
      expect(mockGetFocusTopics).not.toHaveBeenCalled();
      expect(mockGetEvidence).not.toHaveBeenCalled();

      fireEvent.click(within(tracks).getByRole('button', { name: 'Open Azure Data Factory' }));
      // Navigation design §5.1: opening goes through openPreparation, which never changes the header.
      expect(openPreparation).toHaveBeenCalledWith(6);
      expect(selectContext).not.toHaveBeenCalled();
    } finally {
      delete ctx.domain;
      ctx.selectContext = (...a: unknown[]) => mockSelect(...a);
      delete ctx.openPreparation;
    }
  });

  it('opens a Domain certification’s mock exam as that certification, never as the Domain', async () => {
    const ctx = mockContext as MockPrepContext & Record<string, unknown>;
    const selectContext = vi.fn();
    const openPreparation = vi.fn();
    Object.assign(ctx, {
      selectedId: null, selected: null, capabilities: UNASSIGNED_CAPABILITIES, selectContext, openPreparation,
      domain: {
        id: 4, name: 'Agile', description: null, display_order: 0, created_at: '2026-12-10T00:00:00',
        deleted_at: null, tracks: [], pack_count: 0, roadmap_count: 0, content_packs: [], saved_answer_count: 0,
      },
    });
    mockGetSubjects.mockResolvedValue(ALL_SUBJECTS.map((s) => (s.id === 1 ? { ...s, learning_domain_id: 4 } : s)));
    try {
      renderHomePage();
      const card = await screen.findByRole('article', { name: 'Professional Scrum Master I' });
      expect(within(card).getByText('709 questions · 7 mocks sat')).toBeInTheDocument();
      fireEvent.click(within(card).getByRole('button', { name: 'Mock exam, opens Professional Scrum Master I' }));
      // The page opens for the certification by its address (?prep), never by switching the header.
      expect(openPreparation).toHaveBeenCalledWith(1, '/exam-setup');
      expect(selectContext).not.toHaveBeenCalled();
    } finally {
      delete ctx.domain;
      ctx.selectContext = (...a: unknown[]) => mockSelect(...a);
      delete ctx.openPreparation;
    }
  });

  it('Preparation Home links the question bank with its preparation (navigation design §5.3)', async () => {
    const ctx = mockContext as MockPrepContext & Record<string, unknown>;
    Object.assign(ctx, {
      selectedId: 1, selected: PSM1_SUBJECT, capabilities: getSubjectCapabilities(1), prepState: 'ok',
      context: { kind: 'domain', id: 4 },
    });
    try {
      renderHomePage();
      expect(await screen.findByRole('heading', { name: 'Almost there' })).toBeInTheDocument();
      const bankLinks = screen.getAllByRole('link', { name: /Open Bank|Open Question Bank/ });
      expect(bankLinks.length).toBeGreaterThan(0);
      for (const link of bankLinks) expect(link).toHaveAttribute('href', '/question-bank?prep=1');
    } finally {
      delete ctx.context;
      delete ctx.prepState;
    }
  });

  // Final review, Important 2: an address's preparation isn't shown before the provider has checked it.
  it('waits for a loading provider even when the address names a preparation', async () => {
    const ctx = mockContext as MockPrepContext & Record<string, unknown>;
    Object.assign(ctx, {
      selectedId: 1, selected: null, capabilities: getSubjectCapabilities(1), provided: true, loading: true,
    });
    try {
      renderHomePage();
      expect(await screen.findByText('Loading your progress…')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Almost there' })).toBeNull();
      expect(mockGetFocusTopics).not.toHaveBeenCalled();
    } finally {
      ctx.loading = false;
      delete ctx.provided;
    }
  });

  it('Home shows only the prompt when the address names a preparation elsewhere', async () => {
    const ctx = mockContext as MockPrepContext & Record<string, unknown>;
    const domain = {
      id: 4, name: 'Agile', description: null, display_order: 0, created_at: '2026-12-10T00:00:00',
      deleted_at: null, tracks: [], pack_count: 0, roadmap_count: 0, content_packs: [], saved_answer_count: 0,
    };
    Object.assign(ctx, {
      selectedId: null, selected: null, capabilities: UNASSIGNED_CAPABILITIES, domain: { ...domain, id: 3, name: 'Azure' },
      prepState: 'elsewhere', elsewhere: { prep: PSM1_SUBJECT, domain }, confirmElsewhere: vi.fn(),
    });
    try {
      renderHomePage();
      expect(await screen.findByText('This page is for Professional Scrum Master I, in Agile.')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Azure', level: 1 })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Choose Your Focus Area' })).toBeNull();
    } finally {
      delete ctx.domain;
      delete ctx.prepState;
      delete ctx.elsewhere;
      delete ctx.confirmElsewhere;
    }
  });

  it('gives a chosen Domain its own Home even with no preparations at all', async () => {
    const ctx = mockContext as MockPrepContext & Record<string, unknown>;
    Object.assign(ctx, {
      selectedId: null, selected: null, capabilities: UNASSIGNED_CAPABILITIES, selectContext: vi.fn(),
      domain: {
        id: 3, name: 'Azure Data Engineering', description: null, display_order: 0, created_at: '2026-12-01T00:00:00',
        deleted_at: null, tracks: [], pack_count: 0, roadmap_count: 0, content_packs: [], saved_answer_count: 0,
      },
    });
    mockGetSubjects.mockResolvedValue([]);
    try {
      renderHomePage();
      expect(await screen.findByRole('heading', { name: 'Azure Data Engineering', level: 1 })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Nothing to measure yet' })).toBeNull();
    } finally {
      delete ctx.domain;
      ctx.selectContext = (...a: unknown[]) => mockSelect(...a);
    }
  });

  it('waits for a loading preparation provider instead of showing PSM I (Phase 8)', async () => {
    // Nothing stored, the provider still loading, Home's own subjects already read:
    // this used to fall through to the first certification and render PSM I.
    Object.assign(mockContext, {
      selectedId: null, selected: null, capabilities: UNASSIGNED_CAPABILITIES, loading: true, provided: true,
    });
    try {
      const view = renderHomePage();
      await waitFor(() => expect(mockGetSubjects).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 30));
      expect(screen.getByText('Loading your progress…')).toBeInTheDocument();
      expect(screen.queryByText(/Professional Scrum Master I/)).not.toBeInTheDocument();
      expect(mockGetEvidence).not.toHaveBeenCalled();
      expect(mockGetFocusTopics).not.toHaveBeenCalled();

      // Loaded with nothing chosen: the unassigned view, still never PSM I.
      mockContext.loading = false;
      view.rerender(
        <MemoryRouter initialEntries={['/']}>
          <Routes><Route path="/" element={<HomePage />} /></Routes>
        </MemoryRouter>,
      );
      expect(await screen.findByRole('heading', { name: 'Choose Your Focus Area' })).toBeInTheDocument();
      expect(mockGetEvidence).not.toHaveBeenCalled();
    } finally {
      Object.assign(mockContext, { loading: false, provided: undefined });
    }
  });

  describe('Phase 3 Learning Lab Production Availability Hardening (Phase Gate Invariants)', () => {
    it('Regression 1: while any experiment is not built, the ADF Learning Lab is not presented as AVAILABLE', async () => {
      mockContext.selectedId = 6;
      mockContext.selected = ADF_SUBJECT;
      mockContext.capabilities = ADF_LAB_PENDING();

      renderHomePage();

      // Target capability exists in registry, but production availability is INTEGRATION_PENDING
      expect(mockContext.capabilities.learningLab).toBe(true);
      expect(mockContext.capabilities.learningLabStatus).toBe('INTEGRATION_PENDING');

      // Section 5: Must show explicit integration pending state, not claiming experiments are live
      const panel5 = await screen.findByRole('region', { name: '5. What can I experiment with? (Learning Lab)' });
      expect(within(panel5).getByText('ADF Behaviour Labs — Scheduled for Phase 5 Integration')).toBeInTheDocument();
      expect(within(panel5).getByText('Integration Pending · Phase 5')).toBeInTheDocument();
      expect(within(panel5).getByText('Integration Pending (Phase 5)')).toBeInTheDocument();

      // No active "Launch Experiment" or "Open Behaviour Lab" links
      expect(within(panel5).queryByRole('link', { name: 'Launch Experiment' })).not.toBeInTheDocument();
      expect(within(panel5).queryByRole('link', { name: 'Open Behaviour Lab' })).not.toBeInTheDocument();

      // Section 4 Practice: Shows pending status
      const panel4 = screen.getByRole('region', { name: '4. What can I practice?' });
      expect(within(panel4).getByText('Phase 5')).toBeInTheDocument();
      const practiceLabBtn = within(panel4).getByRole('button', { name: 'Integration Pending' });
      expect(practiceLabBtn).toBeDisabled();
    });

    it('Regression 2: while any experiment is not built, the ADF Home CTA does not launch one', async () => {
      mockContext.selectedId = 6;
      mockContext.selected = ADF_SUBJECT;
      mockContext.capabilities = ADF_LAB_PENDING();

      renderHomePage();

      // Top Primary CTA must be disabled and indicate integration pending
      const topCta = await screen.findByRole('button', { name: 'Behaviour Lab (Integration Pending)' });
      expect(topCta).toBeInTheDocument();
      expect(topCta).toBeDisabled();
      expect(topCta).toHaveAttribute('aria-disabled', 'true');
      expect(topCta).toHaveAttribute('title', 'ADF Behaviour Lab integration pending (Phase 5)');

      // Must not have an href pointing to /lab or launch any unavailable experiment
      expect(topCta).not.toHaveAttribute('href');
      expect(screen.queryByRole('link', { name: 'Open Behaviour Lab' })).not.toBeInTheDocument();
    });

    it('Regression 3: Databricks Learning Lab remains AVAILABLE', async () => {
      mockContext.selectedId = 2;
      mockContext.selected = DATABRICKS_SUBJECT;
      mockContext.capabilities = getSubjectCapabilities(2);

      renderHomePage();

      // Databricks has genuine current production availability
      expect(mockContext.capabilities.learningLab).toBe(true);
      expect(mockContext.capabilities.learningLabStatus).toBe('AVAILABLE');

      // Top Primary CTA is active and navigates directly to the Lakehouse sandbox
      const topCtas = await screen.findAllByRole('link', { name: 'Open Lakehouse Lab' });
      const topCta = topCtas[0];
      expect(topCta).toBeInTheDocument();
      expect(topCta).toHaveAttribute('href', '/databricks-sandbox');

      // Regression: Databricks MUST NOT be called "Behaviour Lab"
      expect(screen.queryByRole('link', { name: 'Open Behaviour Lab' })).not.toBeInTheDocument();

      // Section 4 practice row is active
      const panel4 = screen.getByRole('region', { name: '4. What can I practice?' });
      expect(within(panel4).getByRole('link', { name: 'Open Lakehouse Lab' })).toHaveAttribute('href', '/databricks-sandbox');

      // Section 5 experiment card is active
      const panel5 = screen.getByRole('region', { name: '5. What can I experiment with? (Learning Lab)' });
      expect(within(panel5).getByText('End-to-End Lakehouse Migration')).toBeInTheDocument();
      expect(within(panel5).getByRole('link', { name: 'Open Lakehouse Lab' })).toHaveAttribute('href', '/databricks-sandbox');
      expect(within(panel5).getByRole('link', { name: 'Lakehouse Sandbox' })).toHaveAttribute('href', '/databricks-sandbox');
    });

    it('Regression 4: with all five experiments built, ADF is AVAILABLE and Home opens the Behaviour Lab without a redesign', async () => {
      mockContext.selectedId = 6;
      mockContext.selected = ADF_SUBJECT;
      // The real state now: the registry has all five experiments built.
      mockContext.capabilities = getSubjectCapabilities(6);
      expect(mockContext.capabilities.learningLabStatus).toBe('AVAILABLE');

      renderHomePage();

      // 1. Top primary CTA is an active link to the Behaviour Lab
      const topCtas = await screen.findAllByRole('link', { name: 'Open Behaviour Lab' });
      expect(topCtas[0]).toHaveAttribute('href', '/lab/adf');
      expect(screen.queryByRole('button', { name: 'Behaviour Lab (Integration Pending)' })).not.toBeInTheDocument();

      // 2. Section 4 Practice opens the Behaviour Lab
      const panel4 = screen.getByRole('region', { name: '4. What can I practice?' });
      expect(within(panel4).getByRole('link', { name: 'Open Behaviour Lab' })).toHaveAttribute('href', '/lab/adf');

      // 3. Section 5: each experiment card launches its own experiment; nothing says "Phase 5" any more
      const panel5 = screen.getByRole('region', { name: '5. What can I experiment with? (Learning Lab)' });
      expect(within(panel5).getByRole('link', { name: 'Launch Concurrency Budget' })).toHaveAttribute('href', '/lab/adf/concurrency');
      expect(within(panel5).getByRole('link', { name: 'Launch Watermark & Transient Failure' })).toHaveAttribute('href', '/lab/adf/watermark');
      expect(within(panel5).getByRole('link', { name: 'All five experiments' })).toHaveAttribute('href', '/lab/adf');
      expect(within(panel5).queryByText(/Phase 5/)).not.toBeInTheDocument();
    });
  });
});

describe('Home for a skill track is led by its roadmap, never by mocks (rule 12)', () => {
  const ADF_ROADMAP = {
    id: 6, title: 'ADF Master Roadmap', associated_subject_ids: [6], status_here: 'active', enrolment_id: 60, phase_count: 2,
    updated_at: '2026-10-01T00:00:00', source_filename: null,
    progress: { total_topics: 3, completed_count: 1, in_progress_count: 1, not_started_count: 1, total_estimated_hours: 6 },
  };
  const ADF_DETAIL = {
    ...ADF_ROADMAP,
    phases: [
      { id: 1, name: '1. ADF Foundations', order_index: 0, topics: [
        { id: 278, title: 'What Azure Data Factory Is', status: 'completed' },
        { id: 279, title: 'ADF Mental Model', status: 'not_started' },
      ] },
      { id: 2, name: '7. Incremental Loading', order_index: 1, topics: [
        { id: 313, title: 'Watermark Patterns', status: 'in_progress' },
      ] },
    ],
  };

  beforeEach(() => {
    mockContext.selectedId = 6;
    mockContext.selected = ADF_SUBJECT;
    mockContext.capabilities = getSubjectCapabilities(ADF_SUBJECT);
    mockGetRoadmaps.mockResolvedValue([ADF_ROADMAP]);
    mockGetRoadmap.mockResolvedValue(ADF_DETAIL);
    // The server sends a certification goal for every preparation; a skill must not show it.
    mockGetDailyGoals.mockResolvedValue({
      certification: {
        subject_id: 6, subject_name: 'ADF', target: 0, done: 0, remaining: 0, due_for_review: 0,
        queued_beyond_today: 0, daily_cap: 20, state: 'nothing_due', weakest_area: null,
      },
      interview: {
        target: 1, done: 0, remaining: 1, recorded_today: 0, state: 'not_started',
        latest_content_signal: null, latest_delivery_signal: null,
        longest_since_round: 'hiring_manager', longest_since_round_never_practised: true,
      },
    });
  });

  it('shows no mock goal, mock evidence or question import, and names the roadmap\'s next topic', async () => {
    renderHomePage();

    const next = await screen.findByRole('region', { name: '3. What should I learn next?' });
    expect(await within(next).findByRole('heading', { name: 'Watermark Patterns', level: 3 })).toBeInTheDocument();
    expect(within(next).getByRole('link', { name: 'Resume learning' })).toHaveAttribute('href', '/roadmaps/6/topics/313');
    // Read as ADF sees it: its own progress (Domains, phase B).
    expect(mockGetRoadmap).toHaveBeenCalledWith(6, 6);
    expect(mockGetRoadmaps).toHaveBeenCalledWith(6);

    expect(screen.getByRole('heading', { name: 'Skill track', level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: /Interview practice/ })).toBeInTheDocument();
    expect(screen.queryByText('Certification practice')).not.toBeInTheDocument();
    expect(screen.queryByText(/Readiness is read from full mocks/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Import questions' })).not.toBeInTheDocument();
    expect(screen.queryByText(/certification readiness and interview readiness/)).not.toBeInTheDocument();

    const progress = screen.getByRole('region', { name: 'Roadmap progress' });
    expect(within(progress).getByText('1 / 3')).toBeInTheDocument();
  });

  it('says the roadmap could not be read rather than naming a topic', async () => {
    mockGetRoadmap.mockRejectedValue(new Error('down'));
    renderHomePage();
    const next = await screen.findByRole('region', { name: '3. What should I learn next?' });
    expect(await within(next).findByText(/could not be read/)).toBeInTheDocument();
    expect(within(next).queryByRole('link', { name: /Resume learning|Start next topic/ })).not.toBeInTheDocument();
  });

  it('points to the roadmaps when the skill has none', async () => {
    mockGetRoadmaps.mockResolvedValue([]);
    renderHomePage();
    const next = await screen.findByRole('region', { name: '3. What should I learn next?' });
    expect(within(next).getByRole('link', { name: 'Open roadmaps' })).toHaveAttribute('href', '/roadmaps');
    expect(mockGetRoadmap).not.toHaveBeenCalled();
  });
});
