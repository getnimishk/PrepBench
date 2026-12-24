// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import { usePrepLink } from '../../context/usePrepLink';
import { usePb } from '../../theme/usePb';
import type { RoadmapSummary } from '../../types/roadmap';
import type { Subject } from '../../types/subject';
import { Detail, Eyebrow, Grid, Panel, PanelHead, Pill } from '../ui/primitives';

/** Question 1, "What am I preparing for?": the preparation, the learner's roles for it, its curriculum. */
export const PreparingFor: React.FC<{
  subject: Subject;
  isCertification: boolean;
  /** Null until read, or when the read failed. */
  targetRoles: string[] | null;
  curriculumBaseline: string;
  roadmap: RoadmapSummary | null;
}> = ({ subject, isCertification, targetRoles, curriculumBaseline, roadmap }) => {
  const t = usePb();
  const prepLink = usePrepLink();
  const has0Questions = isCertification && subject.question_count === 0;
  return (
    <Panel component="section" aria-labelledby="home-focus-title" sx={{ mb: (t) => t.typography.pxToRem(24) }}>
      <PanelHead
        title="1. What am I preparing for?"
        titleId="home-focus-title"
        aside={
          <Pill tone={isCertification ? 'accent' : 'neutral'}>
            Active Focus · {isCertification ? 'Certification Track' : 'Professional Skill Track'}
          </Pill>
        }
      >
        <Detail>The core subject anchoring your certification and professional interview goals.</Detail>
      </PanelHead>
      <Grid columns={3}>
        <Box sx={{ p: (t) => t.typography.pxToRem(14), borderRadius: '8px', bgcolor: t.surface2, border: `1px solid ${t.line}` }}>
          <Eyebrow>{isCertification ? 'Subject & Certification' : 'Subject & Skill Track'}</Eyebrow>
          <Typography variant="h6" component="p" sx={{ fontWeight: 800, mt: '4px' }}>
            {`Focus Track: ${subject.name}`}
          </Typography>
          <Typography variant="body2" sx={{ color: t.muted, mt: '2px' }}>
            {subject.description || 'Professional capability preparation'}
          </Typography>
          <Detail sx={{ mt: (t) => t.typography.pxToRem(10) }}>
            {isCertification
              ? (has0Questions
                ? `Pass Mark: ${subject.pass_mark}% · 0 Questions loaded in current dataset`
                : `Pass Mark: ${subject.pass_mark}% · ${subject.question_count} Questions${subject.exam_minutes != null ? ` · ${subject.exam_minutes} Minutes` : ''}`)
              : 'Skill Track · Continuous competency evaluation (no exam pass mark)'}
          </Detail>
        </Box>
        <Box sx={{ p: (t) => t.typography.pxToRem(14), borderRadius: '8px', bgcolor: t.surface2, border: `1px solid ${t.line}` }}>
          <Eyebrow>Target Professional Roles</Eyebrow>
          <Typography variant="h6" component="p" sx={{ fontWeight: 800, mt: '4px' }}>
            {targetRoles === null ? '—' : targetRoles.length ? targetRoles.join(' · ') : 'No target role linked yet'}
          </Typography>
          <Detail sx={{ mt: (t) => t.typography.pxToRem(10) }}>
            {targetRoles?.length
              ? 'Your roles that use this preparation'
              : <Box component={RouterLink} to={prepLink('/preparations/roles/new')} sx={{ color: 'primary.main' }}>Add a role you are preparing for</Box>}
          </Detail>
        </Box>
        <Box sx={{ p: (t) => t.typography.pxToRem(14), borderRadius: '8px', bgcolor: t.surface2, border: `1px solid ${t.line}` }}>
          <Eyebrow>Curriculum Baseline</Eyebrow>
          <Typography variant="h6" component="p" sx={{ fontWeight: 800, mt: '4px' }}>
            {curriculumBaseline}
          </Typography>
          <Detail sx={{ mt: (t) => t.typography.pxToRem(10) }}>
            {roadmap ? roadmap.title : 'Link or import a roadmap on the Roadmaps screen'}
          </Detail>
        </Box>
      </Grid>
    </Panel>
  );
};
