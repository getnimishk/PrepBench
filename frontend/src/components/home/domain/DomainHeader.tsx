// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button } from '@mui/material';
import { usePrepLink } from '../../../context/usePrepLink';
import { Actions, Detail, Note, PageHead } from '../../ui/primitives';
import { ChangeOrderButton } from './ChangeOrderDialog';
import type { HeaderCounts } from '../../../services/domainHome/types';
import type { LearningDomain } from '../../../types/subject';

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The Domain's name, what it holds (active preparations only, D3/D15), Change order and Domain settings. */
export const DomainHeader: React.FC<{
  domain: LearningDomain;
  header: HeaderCounts;
  refresh: () => Promise<void>;
}> = ({ domain, header, refresh }) => {
  const prepLink = usePrepLink();
  const showOrder = header.preparations > 0 && domain.tracks.length >= 2;
  return (
    <>
      <PageHead
        eyebrow="Domain"
        title={domain.name}
        sub={domain.description || 'No description yet'}
        actions={(
          <Actions>
            {showOrder && <ChangeOrderButton domainId={domain.id} tracks={domain.tracks} refresh={refresh} />}
            <Button variant="outlined" component={RouterLink} to={prepLink(`/domains#domain-${domain.id}`, null)}>
              Domain settings
            </Button>
          </Actions>
        )}
      />
      <Detail sx={{ mb: '16px' }}>
        {counted(header.preparations, 'preparation', 'preparations')} · {counted(header.guides, 'guide', 'guides')} ·{' '}
        {header.roadmaps === null ? '… roadmaps' : counted(header.roadmaps, 'roadmap', 'roadmaps')} in use
      </Detail>
      {domain.deleted_at && <Note sx={{ mb: '16px' }}>This Domain was deleted. Its history is kept, read-only.</Note>}
    </>
  );
};
