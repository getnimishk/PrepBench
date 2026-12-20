// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import React from 'react';
import { Panel, PanelHead, Section } from '../../ui/primitives';

/**
 * One of Domain Home's five section regions (plan §4, "Settled"): a `<section>` named by
 * its h2, there from the first paint, with `aria-busy` true while a read it depends on
 * is loading.
 */
export const DomainSection: React.FC<{
  id: string;
  title: string;
  eyebrow?: string;
  busy: boolean;
  aside?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ id, title, eyebrow, busy, aside, children }) => (
  <Section>
    <Panel component="section" aria-labelledby={`${id}-title`} aria-busy={busy}>
      <PanelHead eyebrow={eyebrow} title={title} titleId={`${id}-title`} titleComponent="h2" aside={aside} />
      {children}
    </Panel>
  </Section>
);
