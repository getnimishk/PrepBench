// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { GuideScene } from '../sceneContent';
import type { LabelFont, SceneWorld } from '../sceneKit';
import { kafkaCluster } from './kafkaCluster';
import { whatIsKafka } from './whatIsKafka';

/** How a legend entry's mark is drawn. */
export interface LegendMark { kind: 'fill' | 'outline' | 'arrow' | 'double'; colour: string }

/** One hand-built drawing. It holds positions, colours and motion, and no visible text and no facts. */
export interface SceneLayout {
  /** Which field of the scene this drawing can't show, or null when it can. */
  problem: (scene: GuideScene) => string | null;
  background: string;
  accent: string;
  marks: Record<string, LegendMark>;
  create: (container: HTMLElement, scene: GuideScene, font: LabelFont, onSelect: (id: string | null) => void) => SceneWorld;
}

/** Every layout a guide may name in a scene's `layout`. */
export const LAYOUTS: Record<string, SceneLayout> = { 'what-is-kafka': whatIsKafka, 'kafka-cluster': kafkaCluster };
