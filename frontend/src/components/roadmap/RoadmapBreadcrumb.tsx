// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Link } from '@mui/material';
import { usePrepLink } from '../../context/usePrepLink';

const Crumb: React.FC<{ to: string; children: React.ReactNode }> = ({ to, children }) => (
  <>
    <Link
      component={RouterLink}
      to={to}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        minHeight: '24px',
        color: 'inherit',
        textDecoration: 'none',
        '&:hover': { textDecoration: 'underline', color: 'text.primary' },
      }}
    >
      {children}
    </Link>
    <Box component="span" aria-hidden sx={{ opacity: 0.5 }}>›</Box>
  </>
);

/**
 * Roadmaps › the roadmap › the topic › this page: the trail above a topic's pages. With no
 * `topic`, the trail stops at the roadmap (the topic's own page, where `here` is its phase).
 */
export const RoadmapBreadcrumb: React.FC<{
  roadmap: { id: number; title: string };
  topic?: { id: number; title: string };
  here: string;
}> = ({ roadmap, topic, here }) => {
  const prepLink = usePrepLink();
  return (
    <Box
      component="nav"
      aria-label="Breadcrumb"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        mb: '8px',
        fontSize: (t) => t.typography.pxToRem(12),
        color: 'text.secondary',
        flexWrap: 'wrap',
      }}
    >
      <Crumb to={prepLink('/roadmaps')}>Roadmaps</Crumb>
      <Crumb to={prepLink(`/roadmaps/${roadmap.id}`)}>{roadmap.title}</Crumb>
      {topic && <Crumb to={prepLink(`/roadmaps/${roadmap.id}/topics/${topic.id}`)}>{topic.title}</Crumb>}
      <Box component="span">{here}</Box>
    </Box>
  );
};
