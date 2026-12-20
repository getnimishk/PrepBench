// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Box } from '@mui/material';
import { DomainSection } from './DomainSection';
import { PathChecklistView } from './SetupChecklist';
import { StepCard, type StepHandlers } from './StepCard';
import type { DomainHomeInput, DomainHomeModel } from '../../../services/domainHome/types';

/** Your path: one step per active preparation, in the learner's order, each with its one next action. */
export const PathSection: React.FC<{
  model: DomainHomeModel;
  input: DomainHomeInput;
  busy: boolean;
} & StepHandlers> = ({ model, input, busy, ...handlers }) => (
  <DomainSection id="domain-path" title="Your path" eyebrow="One next step each" busy={busy}>
    {model.pathChecklist ? (
      <PathChecklistView checklist={model.pathChecklist} />
    ) : (
      <Box sx={{ display: 'grid', gap: '12px' }}>
        {model.steps.map((step) => {
          const member = step.kind === 'domain-roadmap' ? null : input.members.find((m) => m.id === step.id) ?? null;
          return (
            <StepCard
              key={`${step.kind}-${step.id}`}
              step={step}
              member={member}
              sittings={member ? input.reads[member.id]?.sittings : undefined}
              {...handlers}
            />
          );
        })}
      </Box>
    )}
  </DomainSection>
);
