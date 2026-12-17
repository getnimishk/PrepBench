// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Link, Typography } from '@mui/material';
import { usePrepLink } from '../../../context/usePrepLink';
import { DATABRICKS_LAB } from '../../../services/databricksLab/lab';
import { KAFKA_LAB } from '../../../services/kafkaLab/lab';
import { Detail, Pill } from '../../ui/primitives';
import { DomainSection } from './DomainSection';
import { StudyChecklistView } from './SetupChecklist';
import type { DomainHomeModel } from '../../../services/domainHome/types';
import type { SubjectCapabilityProfile } from '../../../types/capabilities';
import type { LearningDomain } from '../../../types/subject';

/** The labs the Domain's own guides open, by the Domain's lab status (today's rule). */
function labLinks(domain: LearningDomain, caps: SubjectCapabilityProfile): { to: string; label: string }[] {
  if (caps.learningLabStatus !== 'AVAILABLE') return [];
  const ids = new Set((domain.content_packs ?? []).map((p) => p.pack_id));
  const out: { to: string; label: string }[] = [];
  if (ids.has('adf')) out.push({ to: '/lab/adf', label: 'Behaviour Lab' });
  if (ids.has('kafka')) out.push({ to: KAFKA_LAB.basePath, label: 'Kafka Lab' });
  if (ids.has('databricks')) out.push({ to: DATABRICKS_LAB.basePath, label: 'Databricks Lab' });
  return out;
}

/** Study: the guides in effect, their chapter marks in the pinned version, scenarios, labs and gaps (D8). */
export const StudySection: React.FC<{
  domain: LearningDomain;
  model: DomainHomeModel;
  capabilities: SubjectCapabilityProfile;
  busy: boolean;
}> = ({ domain, model, capabilities, busy }) => {
  const prepLink = usePrepLink();
  const labs = labLinks(domain, capabilities);
  const empty = model.study.length === 0 && model.gaps.length === 0 && !model.studyChecklist && labs.length === 0;
  if (empty && !busy) return null;
  return (
    <DomainSection id="domain-study" title="Study" eyebrow="Guides in effect" busy={busy}>
      {model.studyChecklist && <StudyChecklistView checklist={model.studyChecklist} />}
      {model.study.length > 0 && (
        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: '10px' }}>
          {model.study.map((g) => (
            <Box component="li" key={g.key}>
              <Typography variant="subtitle1" component="h3" sx={{ m: 0 }}>
                <Link component={RouterLink} to={prepLink(g.to, g.prepId)}>{g.title}</Link>
              </Typography>
              <Detail>
                {g.owner ? `Pinned by ${g.owner}` : `Pinned by ${domain.name}`} · v{g.version}
                {g.chapters > 0 && (g.read === null
                  ? ' · chapter marks not read yet'
                  : ` · ${g.read} of ${g.chapters} chapters marked read in v${g.version}`)}
                {g.scenarios > 0 && ` · ${g.scenarios} written ${g.scenarios === 1 ? 'scenario' : 'scenarios'}`}
              </Detail>
              {g.preview && (
                <Detail><Link component={RouterLink} to={prepLink(g.preview.to, g.preview.prepId)}>{g.preview.label}</Link></Detail>
              )}
            </Box>
          ))}
        </Box>
      )}
      {(capabilities.scenarios || labs.length > 0) && (
        <Box sx={{ display: 'flex', gap: '6px', flexWrap: 'wrap', mt: '10px' }}>
          {capabilities.scenarios && <Button size="small" variant="outlined" component={RouterLink} to={prepLink('/scenarios', null)}>Scenarios</Button>}
          {labs.map((l) => <Button key={l.to} size="small" variant="outlined" component={RouterLink} to={prepLink(l.to, null)}>{l.label}</Button>)}
        </Box>
      )}
      {model.gaps.length > 0 && (
        <Box component="ul" aria-label="Gaps" sx={{ m: 0, mt: '10px', pl: '18px' }}>
          {model.gaps.map((gap) => (
            <li key={gap.text}>
              <Pill tone={gap.level === 'Needed' ? 'warning' : 'neutral'}>{gap.level}:</Pill>{' '}
              <Link component={RouterLink} to={prepLink(gap.to, gap.prepId)}>{gap.text}</Link>
            </li>
          ))}
        </Box>
      )}
    </DomainSection>
  );
};
