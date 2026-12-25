// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { GuideScene } from './sceneContent';

const canvas = vi.hoisted(() => ({ props: [] as any[], fail: false }));
vi.mock('./SceneCanvas', async () => {
  const { useEffect } = await import('react');
  return {
    SceneCanvas: (props: any) => {
      canvas.props.push(props);
      const { onFail } = props;
      useEffect(() => { if (canvas.fail) onFail(); }, [onFail]);
      return <div data-testid="canvas">{props.step.title}</div>;
    },
  };
});

const SCENE: GuideScene = {
  id: 's', layout: 'l', title: 'A cluster', note: 'Colours are decoration.',
  fallback: { src: '/assets/x.svg', alt: 'The flat cluster' }, sources: '§1', data: {}, captions: {},
  cameras: [{ key: 'whole', label: 'Whole picture' }],
  parts: [{ id: 'b1', name: 'Broker 1', text: 'Leads P0.' }],
  steps: [
    { title: 'First', body: 'Body one.', sources: '§1', camera: 'whole' },
    { title: 'Second', body: 'Body two.', sources: '§2', camera: 'whole' },
  ],
};

/** A fresh module each time: whether the browser can draw 3D is asked once. */
async function show({ webgl, phone = false }: { webgl: boolean; phone?: boolean }) {
  vi.resetModules();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue((webgl ? { getExtension: () => null } : null) as any);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: phone && query.includes('max-width:599px'), media: query,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
  }));
  const { SceneFigure } = await import('./SceneFigure');
  return render(<SceneFigure scene={SCENE} />);
}

beforeEach(() => { canvas.props = []; canvas.fail = false; });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('SceneFigure', () => {
  it('opens in 3D on a computer, with the flat figure one button away', async () => {
    await show({ webgl: true });
    expect(await screen.findByTestId('canvas')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Flat figure' }));
    expect(screen.getByRole('img', { name: 'The flat cluster' })).toBeInTheDocument();
    expect(screen.queryByTestId('canvas')).toBeNull();
  });

  it('opens flat on a phone, and loads the 3D view only when asked', async () => {
    await show({ webgl: true, phone: true });
    expect(screen.getByRole('img', { name: 'The flat cluster' })).toBeInTheDocument();
    expect(canvas.props).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'View in 3D' }));
    expect(await screen.findByTestId('canvas')).toBeInTheDocument();
  });

  it('without 3D shows the flat figure and says so, and the steps and parts still work', async () => {
    await show({ webgl: false });
    expect(screen.getByText(/can't be shown in this browser/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View in 3D' })).toBeNull();
    expect(screen.getByText('Step 1 of 2')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Second' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
    expect(screen.getByRole('heading', { name: 'First' })).toBeInTheDocument();
    await userEvent.click(screen.getByText('Parts list'));
    await userEvent.click(screen.getByRole('button', { name: 'Broker 1' }));
    expect(screen.getByText('Leads P0.')).toBeInTheDocument();
    expect(within(screen.getAllByRole('list')[0]).getAllByRole('listitem')).toHaveLength(2);
  });

  it('falls back to the flat figure when the drawing fails', async () => {
    canvas.fail = true;
    await show({ webgl: true });
    expect(await screen.findByText(/can't be shown in this browser/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'The flat cluster' })).toBeInTheDocument();
  });

  it('keeps the same scene when the page redraws, so the 3D view is not built again', async () => {
    await show({ webgl: true });
    await screen.findByTestId('canvas');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(canvas.props.length).toBeGreaterThan(1);
    expect(new Set(canvas.props.map((p) => p.scene)).size).toBe(1);
  });
});
