// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { buildDomainHome } from '../../../services/domainHome/model';
import { NOW, TODAY, cert, input, skill } from '../../../services/domainHome/fixtures';
import { ProvenSection } from './ProvenSection';
import { RecentSection } from './RecentSection';
import { StudyChecklistView } from './SetupChecklist';
import type { DomainHomeInput } from '../../../services/domainHome/types';

const model = (over: Partial<DomainHomeInput> & { members: DomainHomeInput['members'] }) =>
  buildDomainHome(input(over), TODAY, NOW);
const inRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('Domain Home sections say what they could not read (deferred findings)', () => {
  // Audit M5: Proven used to vanish when the evidence read failed.
  it('Proven stays and names whose evidence could not be read', () => {
    const m = model({ members: [cert(4, 'CCDAK')], reads: { 4: { evidence: 'failed' } } });
    inRouter(<ProvenSection model={m} busy={false} />);
    expect(screen.getByRole('heading', { name: 'Proven' })).toBeInTheDocument();
    expect(screen.getByText("Couldn't read the evidence of CCDAK, so this list may be missing some.")).toBeInTheDocument();
  });

  it('Recent stays and names whose recent work could not be read', () => {
    const m = model({ members: [skill(6, 'ADF')], reads: { 6: { sayIt: 'failed' } } });
    inRouter(<RecentSection model={m} busy={false} />);
    expect(screen.getByText("Couldn't read everything of ADF, so this list may be missing some.")).toBeInTheDocument();
  });

  // Audit M6: "Couldn't read" while the catalogue was only loading.
  it("the Study checklist says it is reading the guides while they load, and couldn't read them only on failure", () => {
    const loading = model({ members: [cert(4, 'CCDAK')], catalogue: undefined }).studyChecklist!;
    const view = inRouter(<StudyChecklistView checklist={loading} />);
    expect(screen.getByText("Reading PrepBench's guides…")).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't read/)).toBeNull();
    view.unmount();
    inRouter(<StudyChecklistView checklist={model({ members: [cert(4, 'CCDAK')], catalogue: 'failed' }).studyChecklist!} />);
    expect(screen.getByText("Couldn't read PrepBench's guides.")).toBeInTheDocument();
  });
});
