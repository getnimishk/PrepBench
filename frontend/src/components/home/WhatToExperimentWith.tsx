// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Stack, Typography } from '@mui/material';
import { FlaskConical } from 'lucide-react';
import { usePrepLink } from '../../context/usePrepLink';
import { DATABRICKS_LAB } from '../../services/databricksLab/lab';
import { KAFKA_LAB } from '../../services/kafkaLab/lab';
import { usePb } from '../../theme/usePb';
import type { SubjectCapabilityProfile } from '../../types/capabilities';
import type { Subject } from '../../types/subject';
import { Actions, Detail, Grid, Panel, PanelHead, Pill } from '../ui/primitives';
import type { HomeLab } from './homeLab';

/** Question 5, "What can I experiment with?": the preparation's Learning Lab, or why it has none. */
export const WhatToExperimentWith: React.FC<{
  subject: Subject;
  isCertification: boolean;
  capabilities: SubjectCapabilityProfile;
  lab: HomeLab;
}> = ({ subject, isCertification, capabilities, lab }) => {
  const t = usePb();
  const prepLink = usePrepLink();
  const {
    hasLakehouse, hasKafkaLab, hasDatabricksLab, labIsDatabricks, labPath, isLabAvailable, isLabPending,
  } = lab;
  return (
    <Panel component="section" aria-labelledby="home-lab-title" sx={{ mb: (t) => t.typography.pxToRem(24) }}>
      <PanelHead
        title="5. What can I experiment with? (Learning Lab)"
        titleId="home-lab-title"
        aside={
          isLabAvailable ? (
            <Button
              variant="outlined"
              size="small"
              component={RouterLink}
              to={prepLink(labPath)}
            >
              {hasLakehouse ? 'Lakehouse Sandbox' : hasKafkaLab || labIsDatabricks ? 'All six experiments' : 'All five experiments'}
            </Button>
          ) : isLabPending ? (
            <Pill tone="warning">Integration Pending (Phase 5)</Pill>
          ) : (
            <Pill tone="neutral">Lab Unavailable</Pill>
          )
        }
      >
        <Detail>
          The understanding engine of PrepBench: manipulate system variables, observe causality, formulate mechanistic explanations, and save artifacts.
        </Detail>
      </PanelHead>
      {!capabilities.learningLab ? (
        <Box sx={{ p: (t) => t.typography.pxToRem(24), textAlign: 'center', bgcolor: t.surface2, borderRadius: '8px', border: `1px solid ${t.line}` }}>
          <FlaskConical size={32} color={t.muted} style={{ margin: '0 auto 8px' }} />
          <Typography variant="subtitle1" component="p" sx={{ fontWeight: 800 }}>
            Learning Lab Not Configured for {subject.name}
          </Typography>
          <Typography variant="body2" sx={{ color: t.muted, mt: '6px', maxWidth: 600, mx: 'auto' }}>
            Interactive behavioural simulations and fault injection sandboxes are currently available for <b>Azure Data Factory</b>, <b>Apache Kafka</b> and <b>Databricks Lakehouse</b>. Preparation for {subject.name} is driven by its supported capabilities.
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ mt: (t) => t.typography.pxToRem(16), justifyContent: 'center' }}>
            {isCertification && (
              <Button variant="contained" component={RouterLink} to={prepLink('/question-bank')}>
                Open Question Bank
              </Button>
            )}
            {capabilities.interview && (
              <Button variant="outlined" component={RouterLink} to={prepLink('/interview-practice')}>
                Interview Practice
              </Button>
            )}
          </Stack>
        </Box>
      ) : isLabPending ? (
        <Box sx={{ p: (t) => t.typography.pxToRem(20), bgcolor: t.surface2, borderRadius: '8px', border: `1px solid ${t.line}` }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
            <Pill tone="warning">Integration Pending · Phase 5</Pill>
            <Typography variant="caption" sx={{ color: t.muted, fontWeight: 600 }}>
              Planned Architectural Capability
            </Typography>
          </Box>
          <Typography variant="subtitle1" component="p" sx={{ fontWeight: 800 }}>
            ADF Behaviour Labs — Scheduled for Phase 5 Integration
          </Typography>
          <Typography variant="body2" sx={{ color: t.muted, mt: '6px', maxWidth: 720 }}>
            ADF Behaviour Labs teach pipeline causality through structured experimentation (Predict &rarr; Manipulate &rarr; Observe &rarr; Explain). The following behavioural experiments are part of the target capability and will be integrated in Phase 5:
          </Typography>
          <Grid columns={2} sx={{ mt: 2 }}>
            <Box sx={{ p: (t) => t.typography.pxToRem(14), borderRadius: '8px', border: `1px solid ${t.line}`, bgcolor: t.surface }}>
              <Typography variant="subtitle2" component="p" sx={{ fontWeight: 700 }}>
                Concurrency &amp; Parallelism Budget (Phase 5)
              </Typography>
              <Typography variant="body2" sx={{ color: t.muted, mt: '4px' }}>
                Manipulate ForEach batchCount, parallelCopies, and DIUs against source connection pool limits to observe throttling.
              </Typography>
              <Actions sx={{ mt: (t) => t.typography.pxToRem(12) }}>
                <Button size="small" variant="outlined" disabled aria-disabled="true">
                  Scheduled for Phase 5
                </Button>
              </Actions>
            </Box>
            <Box sx={{ p: (t) => t.typography.pxToRem(14), borderRadius: '8px', border: `1px solid ${t.line}`, bgcolor: t.surface }}>
              <Typography variant="subtitle2" component="p" sx={{ fontWeight: 700 }}>
                Watermark CDC &amp; Fault Tolerance (Phase 5)
              </Typography>
              <Typography variant="body2" sx={{ color: t.muted, mt: '4px' }}>
                Inject transient failures mid-copy. Compare updating watermark on completion vs success with Append vs Upsert sink.
              </Typography>
              <Actions sx={{ mt: (t) => t.typography.pxToRem(12) }}>
                <Button size="small" variant="outlined" disabled aria-disabled="true">
                  Scheduled for Phase 5
                </Button>
              </Actions>
            </Box>
          </Grid>
        </Box>
      ) : (
        <Grid columns={3}>
          {hasLakehouse ? (
            <Box sx={{ p: (t) => t.typography.pxToRem(14), borderRadius: '8px', border: `1px solid ${t.line}`, bgcolor: t.surface2 }}>
              <Pill tone="accent">Lakehouse System Lab</Pill>
              <Typography variant="subtitle1" component="p" sx={{ fontWeight: 800, mt: '8px' }}>
                End-to-End Lakehouse Migration
              </Typography>
              <Typography variant="body2" sx={{ color: t.muted, mt: '4px' }}>
                Compose Station A (Ingestion) &rarr; Station B (Storage) &rarr; Station C (Delta Lake ACID engine) with telemetry.
              </Typography>
              <Actions sx={{ mt: (t) => t.typography.pxToRem(12) }}>
                <Button size="small" variant="contained" component={RouterLink} to={prepLink('/databricks-sandbox')}>
                  Open Lakehouse Lab
                </Button>
              </Actions>
            </Box>
          ) : null}
          {(hasLakehouse && hasDatabricksLab) || labIsDatabricks ? (
            DATABRICKS_LAB.experiments.slice(0, hasLakehouse ? 2 : 3).map((e) => (
              <Box key={e.slug} sx={{ p: (t) => t.typography.pxToRem(14), borderRadius: '8px', border: `1px solid ${t.line}`, bgcolor: t.surface2 }}>
                <Pill tone="accent">Databricks Lab</Pill>
                <Typography variant="subtitle1" component="p" sx={{ fontWeight: 800, mt: '8px' }}>
                  {e.title}
                </Typography>
                <Typography variant="body2" sx={{ color: t.muted, mt: '4px' }}>
                  {e.purpose}
                </Typography>
                <Actions sx={{ mt: (t) => t.typography.pxToRem(12) }}>
                  <Button size="small" variant="contained" component={RouterLink} to={prepLink(`${DATABRICKS_LAB.basePath}/${e.slug}`)} aria-label={`Launch ${e.title}`}>
                    Launch Experiment
                  </Button>
                </Actions>
              </Box>
            ))
          ) : null}
          {hasLakehouse || labIsDatabricks ? null : hasKafkaLab ? (
            <>
              {KAFKA_LAB.experiments.slice(0, 2).map((e) => (
                <Box key={e.slug} sx={{ p: (t) => t.typography.pxToRem(14), borderRadius: '8px', border: `1px solid ${t.line}`, bgcolor: t.surface2 }}>
                  <Pill tone="accent">Kafka Lab</Pill>
                  <Typography variant="subtitle1" component="p" sx={{ fontWeight: 800, mt: '8px' }}>
                    {e.title}
                  </Typography>
                  <Typography variant="body2" sx={{ color: t.muted, mt: '4px' }}>
                    {e.purpose}
                  </Typography>
                  <Actions sx={{ mt: (t) => t.typography.pxToRem(12) }}>
                    <Button size="small" variant="contained" component={RouterLink} to={prepLink(`${KAFKA_LAB.basePath}/${e.slug}`)} aria-label={`Launch ${e.title}`}>
                      Launch Experiment
                    </Button>
                  </Actions>
                </Box>
              ))}
            </>
          ) : (
            <>
              <Box sx={{ p: (t) => t.typography.pxToRem(14), borderRadius: '8px', border: `1px solid ${t.line}`, bgcolor: t.surface2 }}>
                <Pill tone="accent">ADF Behaviour Lab</Pill>
                <Typography variant="subtitle1" component="p" sx={{ fontWeight: 800, mt: '8px' }}>
                  Concurrency &amp; Parallelism Budget
                </Typography>
                <Typography variant="body2" sx={{ color: t.muted, mt: '4px' }}>
                  Manipulate ForEach batchCount, parallelCopies, and DIUs against source connection pool limits to observe throttling.
                </Typography>
                <Actions sx={{ mt: (t) => t.typography.pxToRem(12) }}>
                  <Button size="small" variant="contained" component={RouterLink} to={prepLink('/lab/adf/concurrency')} aria-label="Launch Concurrency Budget">
                    Launch Experiment
                  </Button>
                </Actions>
              </Box>
              <Box sx={{ p: (t) => t.typography.pxToRem(14), borderRadius: '8px', border: `1px solid ${t.line}`, bgcolor: t.surface2 }}>
                <Pill tone="accent">ADF Behaviour Lab</Pill>
                <Typography variant="subtitle1" component="p" sx={{ fontWeight: 800, mt: '8px' }}>
                  Watermark &amp; Transient Failure
                </Typography>
                <Typography variant="body2" sx={{ color: t.muted, mt: '4px' }}>
                  Inject transient failures mid-copy. Compare updating watermark on completion vs success with Append vs Upsert sink.
                </Typography>
                <Actions sx={{ mt: (t) => t.typography.pxToRem(12) }}>
                  <Button size="small" variant="contained" component={RouterLink} to={prepLink('/lab/adf/watermark')} aria-label="Launch Watermark & Transient Failure">
                    Launch Experiment
                  </Button>
                </Actions>
              </Box>
            </>
          )}
        </Grid>
      )}
    </Panel>
  );
};
