// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

// The Learning Lab hub.
//
// Each sandbox in the Lab teaches a domain of professional metrics through
// the same loop: predict → manipulate → observe → explain. No flashcards,
// no MCQs -- you move a slider and read what changed.
//
// The hub page exists because the first sandbox a learner encounters should
// arrive with context. Jumping straight into "Agile Metrics Sandbox" leaves
// open the question of what kind of thing this is. The hub names the pattern
// (simulation), names the contract (one assumption at a time), and shows the
// other domains so a learner with an interview in data engineering or finance
// knows that instrument is on the way.
//
// Adding a new sandbox: add a card to SANDBOXES below, set live: true when the
// route exists, and add its NavKey + nav entry to navigation.ts.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Card, CardContent, Chip, Stack, Typography, alpha, useTheme } from '@mui/material';
import { Activity, Database, FlaskConical, Workflow } from 'lucide-react';
import { isNavKeySupported, type NavKey } from '../components/common/navigation';
import { LoadingState } from '../components/common/States';
import { Detail, PageHead, Eyebrow } from '../components/ui/primitives';
import { usePreparation } from '../context/PreparationContext';
import { usePrepLink } from '../context/usePrepLink';

interface SandboxCard {
  id: string;
  label: string;
  domain: string;
  description: string;
  metricFamilies: string[];
  /** What the chips under the description are. */
  familiesLabel?: string;
  path: string;
  live: boolean;
  icon: React.ReactNode;
  iconBgKey: 'primary' | 'warning' | 'success';
  /** Whose it is: a rail entry's own rule, or the guide it needs. Neither: no context's yet. */
  navKey?: NavKey;
  packId?: string;
}

const SANDBOXES: SandboxCard[] = [
  {
    id: 'agile',
    label: 'Agile Metrics',
    domain: 'Scrum & Kanban delivery',
    description:
      'Move one assumption — WIP limit, sprint length, defect rate — and watch how it ' +
      'ripples across 27 charts spanning flow, predictability, quality, team health and ' +
      'engineering performance. Guided path with learning challenges, or free exploration.',
    // 27 = count of ids in CHART_VIEWS in services/metrics/charts.ts:
    // flow(8) + predictability(5) + quality(3) + teamHealth(2) + dora(5) + reliability(4) = 27 across 6 families.
    metricFamilies: ['Flow', 'Predictability', 'Quality', 'Team health', 'DORA', 'Reliability'],
    path: '/chart-sandbox',
    navKey: 'agile-sandbox',
    live: true,
    icon: <Activity size={22} aria-hidden />,
    iconBgKey: 'primary',
  },
  {
    id: 'scenarios',
    label: 'Scenarios',
    domain: 'Incidents from real projects, practised in your role',
    description:
      'Fictional incidents and decisions from data projects, each practising one chapter of a guide in the ' +
      'Study Library: a quick check, a case to work through as a product owner, product manager, delivery ' +
      'manager or engineering manager, the debrief, and an honest interview answer. Shows the scenarios of the ' +
      'Skill preparation you are working in.',
    metricFamilies: ['Knowledge check', 'Fictional case', 'Role debrief', 'Interview answer'],
    familiesLabel: 'Each scenario',
    path: '/scenarios',
    navKey: 'scenarios',
    live: true,
    icon: <Workflow size={22} aria-hidden />,
    iconBgKey: 'primary',
  },
  {
    id: 'databricks',
    label: 'Lakehouse Lab',
    domain: 'Data platform migration',
    description:
      'Move data from ADF to ADLS to Delta Lake and watch an upstream choice become real rows in a real ' +
      'table. Then plan a 3,000-job migration and see where estimates by job count break.',
    metricFamilies: ['Delta Lake · real engine', 'ADF', 'ADLS', 'Migration waves', 'Reconciliation'],
    familiesLabel: 'Covers',
    path: '/databricks-sandbox',
    navKey: 'databricks-sandbox',
    live: true,
    icon: <Database size={22} aria-hidden />,
    iconBgKey: 'warning',
  },
  {
    // Databricks' lab is the Lakehouse Lab; this one is ADF's, and only ever called the Behaviour Lab.
    id: 'adf-behaviour',
    label: 'ADF Behaviour Lab',
    domain: 'Azure Data Factory pipeline behaviour',
    description:
      'Predict how a pipeline behaves, change it, and watch a teaching model respond: watermarks and failures, triggers, '
      + 'concurrency, copy performance and fault tolerance. Works in a preparation with the ADF guide attached.',
    metricFamilies: ['Watermark & failure', 'Triggers', 'Concurrency', 'Copy performance', 'Fault tolerance'],
    familiesLabel: 'Five experiments',
    path: '/lab/adf',
    packId: 'adf',
    live: true,
    icon: <FlaskConical size={22} aria-hidden />,
    iconBgKey: 'primary',
  },
  {
    id: 'kafka',
    label: 'Kafka Lab',
    domain: 'Apache Kafka, from zero',
    description:
      'For someone who has never seen Kafka run: predict what a small simulated cluster will do, change it, and watch. '
      + 'From what a log is to why an acknowledged write can be lost. Works in a preparation with the Apache Kafka guide attached.',
    metricFamilies: ['The log', 'Keys & order', 'Consumer groups', 'Commits & crashes', 'Copies & acks', 'Failures'],
    familiesLabel: 'Six experiments',
    path: '/lab/kafka',
    packId: 'kafka',
    live: true,
    icon: <FlaskConical size={22} aria-hidden />,
    iconBgKey: 'warning',
  },
  {
    // Beside the Lakehouse Lab, not instead of it: these six cover the exam topics its stations don't.
    id: 'databricks-lab',
    label: 'Databricks Lab',
    domain: 'Databricks, topic by topic',
    description:
      'Predict what a small model does, change it, and watch: table history and VACUUM, Auto Loader, streaming tables and '
      + 'materialized views, job retries and repair, skew, and Unity Catalog privileges. Works in a preparation with the '
      + 'Databricks guide attached.',
    metricFamilies: ['Retention & VACUUM', 'Auto Loader', 'Pipeline datasets', 'Jobs & repair', 'Skew & AQE', 'Privileges & drops'],
    familiesLabel: 'Six experiments',
    path: '/lab/databricks',
    packId: 'databricks',
    live: true,
    icon: <FlaskConical size={22} aria-hidden />,
    iconBgKey: 'primary',
  },
  {
    id: 'finance',
    label: 'Financial Learning',
    domain: 'Company financial modelling',
    description:
      'P&L, cash flow, unit economics and valuation multiples in a single model. ' +
      'Change a retention rate or gross margin and watch how it propagates through ' +
      "a company's financial statements and valuation — before any interview asks you to.",
    metricFamilies: ['Revenue & growth', 'Cost & margin', 'Cash flow', 'Unit economics', 'Valuation multiples'],
    path: '/financial-sandbox',
    live: false,
    icon: (
      <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
        <line x1="12" y1="1" x2="12" y2="23" />
        <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
      </svg>
    ),
    iconBgKey: 'success',
  },
];

// The four steps every sandbox uses. Described once here so the strip and any
// future tooltip or onboarding flow derive from the same source.
const LOOP_STEPS = [
  { step: '1 · Predict',    desc: 'What do you think will change?' },
  { step: '2 · Manipulate', desc: 'Move one slider or toggle'      },
  { step: '3 · Observe',    desc: 'Watch the charts respond'       },
  { step: '4 · Explain',    desc: 'Why did it move that way?'      },
] as const;

export const LearningLabPage: React.FC = () => {
  const prepLink = usePrepLink();
  const { active, capabilities, loading: reading, provided } = usePreparation();
  const loading = provided && reading;
  // The labs of what the learner is working in; all of them while nothing is chosen.
  const sandboxes = active === null ? SANDBOXES : SANDBOXES.filter((sb) => (
    sb.packId !== undefined ? active.content_packs.some((p) => p.pack_id === sb.packId)
      : sb.navKey !== undefined && isNavKeySupported(sb.navKey, capabilities, active.track, active.ref.kind)));
  const theme = useTheme();

  // Icon box styling uses MUI alpha() to derive theme-safe backgrounds in both modes.
  const iconStyle = (key: SandboxCard['iconBgKey'], live: boolean) => ({
    bgcolor: alpha(theme.palette[key].main, live ? 0.12 : 0.08),
    color: live ? theme.palette[key].main : theme.palette.text.secondary,
  });

  return (
    <Box>
      <PageHead
        eyebrow="Learning Lab"
        title="Interactive Sandboxes"
        sub="Each sandbox teaches a domain of professional metrics through prediction and simulation. Change one assumption — watch what ripples, read what stayed still."
        sx={{ mb: '28px' }}
      />

      {/* The shared loop — set expectations before the learner picks a sandbox.
          Section has an explicit h2 eyebrow so heading levels never skip (h1 -> h2). */}
      <Box component="section" aria-labelledby="loop-heading" sx={{ mb: '28px' }}>
        <Eyebrow component="h2" id="loop-heading" sx={{ mb: 1 }}>
          The simulation loop
        </Eyebrow>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            border: 1,
            borderColor: 'divider',
            borderRadius: '10px',
            overflow: 'hidden',
          }}
        >
          {LOOP_STEPS.map(({ step, desc }, i) => (
            <Box
              key={step}
              sx={{
                flexBasis: { xs: '50%', sm: '25%' },
                flexGrow: 1,
                px: 2,
                py: 1.5,
                bgcolor: 'action.hover',
                borderRight: { sm: i < 3 ? 1 : 0 },
                borderBottom: { xs: i < 2 ? 1 : 0, sm: 0 },
                borderColor: 'divider',
              }}
            >
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary', display: 'block' }}>
                {step}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {desc}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>

      {/* Sandbox cards section with explicit h2 heading */}
      <Box component="section" aria-labelledby="sandboxes-heading">
        <Eyebrow component="h2" id="sandboxes-heading" sx={{ mb: 1.5 }}>
          Available sandboxes
        </Eyebrow>
        {loading && <LoadingState label="Loading your labs…" />}
        {!loading && active && (
          <Detail sx={{ mb: 1.5 }}>
            {sandboxes.length > 0 ? `The labs for ${active.name}.` : `${active.name} has no lab yet.`}
          </Detail>
        )}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(3, 1fr)' },
            gap: '20px',
          }}
        >
          {!loading && sandboxes.map((sb) => (
            <Card
              key={sb.id}
              variant="outlined"
              component="article"
              sx={{
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <CardContent sx={{ flexGrow: 1, p: '20px' }}>
                {/* Icon + title row */}
                <Stack direction="row" sx={{ alignItems: 'flex-start', gap: 1.5, mb: 1.5 }}>
                  <Box
                    sx={{
                      width: 44, height: 44, borderRadius: '10px',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      flexShrink: 0,
                      ...iconStyle(sb.iconBgKey, sb.live),
                    }}
                  >
                    {sb.icon}
                  </Box>
                  <Box>
                    <Stack direction="row" sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      {/* Heading level h3 sits under the section h2 "Available sandboxes" */}
                      <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
                        {sb.label}
                      </Typography>
                      {sb.live ? (
                        <Chip
                          label="Live"
                          size="small"
                          color="success"
                          variant="outlined"
                          sx={{ minHeight: 20, fontSize: (t) => t.typography.pxToRem(10), fontWeight: 700 }}
                        />
                      ) : (
                        <Chip
                          label="Coming soon"
                          size="small"
                          variant="outlined"
                          sx={{
                            minHeight: 20,
                            fontSize: (t) => t.typography.pxToRem(10),
                            fontWeight: 600,
                            color: 'text.primary',
                            borderColor: 'divider',
                          }}
                        />
                      )}
                    </Stack>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {sb.domain}
                    </Typography>
                  </Box>
                </Stack>

                {/* Description */}
                <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.6, mb: 1.5 }}>
                  {sb.description}
                </Typography>

                {/* Metric families */}
                <Eyebrow sx={{ mb: 0.75 }}>{sb.familiesLabel ?? 'Metric families'}</Eyebrow>
                <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5, mb: 2 }}>
                  {sb.metricFamilies.map((f) => (
                    <Chip
                      key={f}
                      label={f}
                      size="small"
                      variant="outlined"
                      sx={{ minHeight: 20, fontSize: (t) => t.typography.pxToRem(9.6), color: 'text.secondary', borderColor: 'divider' }}
                    />
                  ))}
                </Stack>

                {/* CTA */}
                {sb.live ? (
                  <Button
                    variant="contained"
                    component={RouterLink}
                    to={prepLink(sb.path)}
                    size="small"
                    // Starts with the visible text, so a voice-control user who
                    // says "click Open sandbox" reaches it (WCAG 2.5.3 Label in
                    // Name); the sandbox name keeps it unique once more than one
                    // is live. It read "Open the Agile Metrics sandbox", which
                    // never contains "Open sandbox" as a phrase.
                    aria-label={`Open sandbox: ${sb.label}`}
                  >
                    Open sandbox
                  </Button>
                ) : (
                  <Button
                    variant="outlined"
                    size="small"
                    disabled
                    aria-label={`${sb.label} is not yet available`}
                  >
                    Not yet available
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </Box>
      </Box>
    </Box>
  );
};
