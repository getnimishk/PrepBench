// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button } from '@mui/material';
import { usePrepLink } from '../../context/usePrepLink';
import { DATABRICKS_LAB } from '../../services/databricksLab/lab';
import type { SubjectCapabilityProfile } from '../../types/capabilities';
import type { Subject } from '../../types/subject';
import { Detail, Panel, PanelHead, Pill, Row } from '../ui/primitives';
import type { HomeLab } from './homeLab';

/** Question 4, "What can I practice?": only what this preparation really has. */
export const WhatToPractise: React.FC<{
  subject: Subject;
  isCertification: boolean;
  capabilities: SubjectCapabilityProfile;
  lab: HomeLab;
}> = ({ subject, isCertification, capabilities, lab }) => {
  const prepLink = usePrepLink();
  const { hasLakehouse, hasKafkaLab, hasDatabricksLab, labIsDatabricks, labPath, labOpen, isLabAvailable } = lab;
  const has0Questions = isCertification && subject.question_count === 0;
  return (
    <Panel component="section" aria-labelledby="home-practice-title">
      <PanelHead title="4. What can I practice?" titleId="home-practice-title">
        <Detail>Active recall, exam simulator, and formative evaluation options.</Detail>
      </PanelHead>
      <Box sx={{ display: 'grid', gap: '10px' }}>
        {isCertification && (
          <>
            <Row
              title={`Question Bank (${subject.question_count} Questions)`}
              detail={`All ${subject.question_count} real questions with option breakdowns and explanations`}
              middle={<Pill tone="accent">{subject.question_count} Qs</Pill>}
              action={
                <Button size="small" variant="contained" component={RouterLink} to={prepLink('/question-bank')}>
                  Open Bank
                </Button>
              }
            />
            <Row
              title="Full Mock Exam Simulator"
              detail={subject.exam_question_count != null && subject.exam_minutes != null
                ? `${subject.exam_question_count} questions · ${subject.exam_minutes} mins · ${subject.pass_mark}% pass threshold`
                : 'No exam format set for this preparation'}
              action={
                has0Questions ? (
                  <Button size="small" variant="outlined" disabled>
                    0 Qs Loaded
                  </Button>
                ) : (
                  <Button size="small" variant="outlined" component={RouterLink} to={prepLink(`/exam-setup`, subject.id)}>
                    Start Mock
                  </Button>
                )
              }
            />
            <Row
              title="Spaced Repetition Queue"
              detail="Review misses and spaced repetition cards powered by SuperMemo SM-2 algorithm"
              action={
                <Button size="small" variant="outlined" component={RouterLink} to={prepLink('/review')}>
                  Review Queue
                </Button>
              }
            />
          </>
        )}

        {capabilities.learningLab && (
          isLabAvailable ? (
            <>
              <Row
                title={hasLakehouse ? 'Lakehouse Simulation Lab' : hasKafkaLab ? 'Kafka Lab' : labIsDatabricks ? 'Databricks Lab' : 'ADF Behaviour Labs'}
                detail={hasLakehouse
                  ? 'Interactive Delta Lake & ADLS Gen2 pipeline sandbox'
                  : hasKafkaLab
                    ? 'Predict what a small simulated Kafka cluster does, change it, and watch: from the log to acks and failures'
                    : labIsDatabricks
                      ? 'Predict, change and watch: table history, Auto Loader, pipeline datasets, jobs, skew and privileges'
                      : 'Manipulate pipeline parameters, inject transient faults, and observe mechanistic causality'}
                action={
                  <Button size="small" variant="contained" component={RouterLink} to={prepLink(labPath)}>
                    {labOpen}
                  </Button>
                }
              />
              {hasLakehouse && hasDatabricksLab && (
                <Row
                  title="Databricks Lab"
                  detail="Six experiments on the exam topics: table history, Auto Loader, pipeline datasets, jobs, skew and privileges"
                  action={
                    <Button size="small" variant="outlined" component={RouterLink} to={prepLink(DATABRICKS_LAB.basePath)}>
                      Open Databricks Lab
                    </Button>
                  }
                />
              )}
            </>
          ) : (
            <Row
              title="ADF Behaviour Labs"
              detail="Interactive pipeline simulation & fault injection (Scheduled for Phase 5)"
              middle={<Pill tone="warning">Phase 5</Pill>}
              action={
                <Button size="small" variant="outlined" disabled aria-disabled="true">
                  Integration Pending
                </Button>
              }
            />
          )
        )}

        {capabilities.scenarios && (
          <Row
            title="Enterprise Production Scenarios"
            detail="Real incident case studies: RACI bridges, SLA breaches, and production triage"
            action={
              <Button size="small" variant="outlined" component={RouterLink} to={prepLink('/scenarios')}>
                Explore Scenarios
              </Button>
            }
          />
        )}

        {capabilities.interview && (
          <>
            <Row
              title="System Design Studio"
              detail="Interactive architecture prompts: ingestion, partitioning, and service boundaries"
              action={
                <Button size="small" variant="outlined" component={RouterLink} to={prepLink('/system-design')}>
                  Open Studio
                </Button>
              }
            />
            <Row
              title="Verbal Interview Practice"
              detail="Speech-recorded diagnostic questions with automated AI rubric analysis"
              action={
                <Button size="small" variant="outlined" component={RouterLink} to={prepLink('/interview-practice')}>
                  Practice Rounds
                </Button>
              }
            />
          </>
        )}
      </Box>
    </Panel>
  );
};
