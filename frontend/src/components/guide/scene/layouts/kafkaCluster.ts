// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import * as THREE from 'three';
import type { GuideScene, SceneStep } from '../sceneContent';
import { v, type LabelFont, type V3 } from '../sceneKit';
import type { LegendMark, SceneLayout } from './index';
import {
  BASE, CAMERAS, CAPTIONS, CARD_W, CARD_Z, CONSUMER_GAP, CTRL_X, CTRL_Y, CTRL_Z, FRONT, GROUPS, MARKS, PAL, PRODUCER,
  RACK_X, RECORD_COLOURS, RH, ROW_Y, WhatIsKafka, css, isBroker, partIds, readData, type Data,
} from './whatIsKafka';

/** One broker fails, and one partition it led gets another Leader. */
interface Failover { broker: number; partition: number; newLeader: number }
interface ClusterData extends Data { coordinator: number; failover: Failover }

const KINDS = ['replication', 'produce', 'consume', 'commit', 'heartbeat'] as const;
type Kind = typeof KINDS[number];
/** What the overview draws. Offset commits wait for their own step. */
const OVERVIEW: Kind[] = ['replication', 'produce', 'consume', 'heartbeat'];

/** `show`: the arrows drawn. `down`: the broker has failed. `elected`: its partition has a new Leader. */
interface State { show?: Kind[]; down?: boolean; elected?: boolean }
const STATE_KEYS = ['show', 'down', 'elected'];

const DOWN = PAL.bezel.clone().lerp(new THREE.Color(PAL.floor), 0.6);
const OFFSETS_Y = 1.26;

interface Route { kind: Kind; partition?: number; broker?: number; objects: THREE.Object3D[] }

function readCluster(raw: Record<string, unknown>): ClusterData | null {
  const base = readData(raw, 1);
  const { coordinator, failover: f } = raw as unknown as Partial<ClusterData>;
  if (!base || !isBroker(coordinator) || !f || !isBroker(f.newLeader)) return null;
  // Only an end broker: the copying drawn between the other two then stays true.
  if (f.broker !== 1 && f.broker !== RACK_X.length) return null;
  // One consumer per partition, and nothing else may be lost with the broker.
  if (base.leaders[f.partition] !== f.broker || base.leaders.filter((b) => b === f.broker).length !== 1) return null;
  if (f.newLeader === f.broker || coordinator === f.broker || base.groups[0].consumers !== ROW_Y.length) return null;
  return { ...base, coordinator: coordinator!, failover: f };
}

/** Chapter 2's cluster opened up: the metadata log, broker heartbeats, committed offsets and a failover. */
class KafkaCluster extends WhatIsKafka {
  private routes: Route[] = [];
  private state: State = {};

  constructor(c: HTMLElement, f: LabelFont, s: (id: string | null) => void, cap: Record<string, string>, private cluster: ClusterData) {
    super(c, f, s, cap, cluster);
  }

  protected controllers() {
    super.controllers();
    CTRL_X.forEach((x) => {
      for (let k = 0; k < 5; k += 1) {
        const cube = this.solid(new THREE.BoxGeometry(0.2, 0.2, 0.2), PAL.violet.clone(), v(x - 0.52 + k * 0.26, CTRL_Y - 0.31, CTRL_Z + 0.72), { metalness: 0.2 });
        this.pick(cube, 'metadata-log');
      }
    });
    const name = this.label(this.cap.metadata, v(4.3, CTRL_Y - 0.85, CTRL_Z + 0.95), 'accent', { strong: true });
    name.center.set(1, 0.5);
    this.short(name, this.cap.metadata, '');
  }

  /** Every broker stays in touch with the active controller. */
  protected controllerLinks() {
    const to = v(CTRL_X[this.cluster.activeController - 1], CTRL_Y - 0.55, CTRL_Z + 0.25);
    RACK_X.forEach((x, b) => {
      const curve = new THREE.LineCurve3(v(x, BASE + RH + 0.05, -0.1), to);
      const up = this.flow(curve, 2, 2.6 + b * 0.3, () => PAL.cyan, 0.1);
      this.route({ kind: 'heartbeat', broker: b + 1 }, this.tube(curve, PAL.cyan, 0.018, 0.55), this.cone(curve.getPoint(0.96), curve.getTangent(1), PAL.cyan, 0.075, 0.2), ...up);
    });
  }

  protected dataFlows() {
    const { leaders, failover, coordinator, groups } = this.cluster;
    const group = GROUPS[0];
    const consumer = (k: number, dx = 0) => group.at.clone().add(v((k - (groups[0].consumers - 1) / 2) * CONSUMER_GAP + dx, 0.9, 0.1));
    ROW_Y.forEach((_, p) => {
      this.partitionRoutes(p, leaders[p], consumer(p));
      if (p === failover.partition) this.partitionRoutes(p, failover.newLeader, consumer(p));
    });

    // the committed offsets, on the group's coordinator
    const x = RACK_X[coordinator - 1];
    const card = this.solid(new THREE.BoxGeometry(CARD_W, 0.46, 0.1), PAL.topic.clone(), v(x, OFFSETS_Y, FRONT + 0.1), { metalness: 0.2, roughness: 0.6 });
    this.pick(card, 'consumer-offsets');
    for (const s of [-1, 1]) this.glow(new THREE.BoxGeometry(CARD_W, 0.025, 0.025), PAL.violet, v(x, OFFSETS_Y + s * 0.23, FRONT + 0.15));
    this.short(this.label(this.cap.offsets, v(x, OFFSETS_Y, FRONT + 0.17), 'text', { strong: true }), this.cap.offsets, '');
    for (let k = 0; k < groups[0].consumers; k += 1) {
      const from = consumer(k, 0.12);
      const to = v(x + CARD_W / 2 + 0.06, OFFSETS_Y, CARD_Z + 0.08);
      const curve = new THREE.QuadraticBezierCurve3(from, v((from.x + to.x) / 2, 2.2 + k * 0.25, 0.6), to);
      this.route({ kind: 'commit' }, this.tube(curve, PAL.violet, 0.022, 0.7), this.cone(curve.getPoint(1), curve.getTangent(1), PAL.violet), ...this.flow(curve, 2, 2.8 + k * 0.4, () => PAL.violet, 0.13));
    }
  }

  /** The producer's way into a partition's Leader, and its consumer's way out. */
  private partitionRoutes(p: number, leader: number, consumer: V3) {
    const x = RACK_X[leader - 1];
    const colour = (i: number) => RECORD_COLOURS[(i + p) % RECORD_COLOURS.length];
    const from = PRODUCER.clone().add(v(1.0, 1.15, 0.3));
    const into = v(x - CARD_W / 2 - 0.06, ROW_Y[p], CARD_Z + 0.04);
    const write = new THREE.QuadraticBezierCurve3(from, v((from.x + into.x) / 2, 0.75, 3.3 + p * 0.25), into);
    this.route({ kind: 'produce', partition: p, broker: leader }, this.tube(write, PAL.blue, 0.022, 0.6), this.cone(write.getPoint(1), write.getTangent(1), PAL.blue), ...this.flow(write, 3, 3.2 + p * 0.5, colour));
    const out = v(x + CARD_W / 2 + 0.06, ROW_Y[p], CARD_Z + 0.04);
    const read = new THREE.QuadraticBezierCurve3(out, v((out.x + consumer.x) / 2, 2.6 + p * 0.3, 2.6), consumer);
    this.route({ kind: 'consume', partition: p, broker: leader }, this.tube(read, PAL.teal, 0.022, 0.6), this.cone(read.getPoint(1), read.getTangent(1), PAL.teal), ...this.flow(read, 2, 3.4 + p * 0.4, colour, 0.13));
  }

  private route(r: Omit<Route, 'objects'>, ...objects: THREE.Object3D[]) {
    this.routes.push({ ...r, objects });
  }

  protected applyStep(step: SceneStep) {
    super.applyStep(step);
    this.state = (step.state ?? {}) as State;
    const { show = OVERVIEW, down = false, elected = false } = this.state;
    const { leaders, failover } = this.cluster;
    const lost = (b: number) => down && b === failover.broker;
    const leaderOf = (p: number) => (elected && p === failover.partition ? failover.newLeader : leaders[p]);

    RACK_X.forEach((_, i) => {
      const name = `${this.cap.broker} ${i + 1}`;
      this.rename(this.brokerNames[i], lost(i + 1) ? `${name} (${this.cap.down})` : name, lost(i + 1) ? `B${i + 1} ${this.cap.down}` : `B${i + 1}`);
      (this.brokerBodies[i].material as THREE.MeshStandardMaterial).color.copy(lost(i + 1) ? DOWN : PAL.metal);
      ROW_Y.forEach((__, p) => {
        const copy = this.copies[p][i];
        this.paintCopy(p, i, leaderOf(p) === i + 1 && !lost(i + 1));
        if (lost(i + 1)) this.rename(copy.badge, this.cap.lost, '');
        for (const o of [...copy.frames, ...copy.blocks]) o.visible = !lost(i + 1);
      });
    });
    for (const r of this.routes) {
      const alive = r.broker === undefined || !lost(r.broker);
      const current = r.partition === undefined || r.broker === leaderOf(r.partition);
      for (const o of r.objects) o.visible = show.includes(r.kind) && alive && current;
    }
    for (const a of this.repArrows) {
      const touchesLost = lost(a.gap + 1) || lost(a.gap + 2);
      const away = a.dir === 0 || a.dir === (leaderOf(a.row) <= a.gap + 1 ? 1 : -1); // from the Leader outwards
      a.mesh.visible = show.includes('replication') && !touchesLost && away;
    }
  }
}

const CLUSTER_CAPTIONS = ['metadata', 'offsets', 'down', 'lost'];
const CLUSTER_MARKS: Record<string, LegendMark> = {
  ...MARKS,
  replication: { kind: 'arrow', colour: css(PAL.green) },
  consume: { kind: 'arrow', colour: css(PAL.teal) },
  commit: { kind: 'arrow', colour: css(PAL.violet) },
  heartbeat: { kind: 'arrow', colour: css(PAL.cyan) },
};
const knownState = (state: Record<string, unknown> = {}) => Object.keys(state).every((k) => STATE_KEYS.includes(k))
  && ((state as State).show ?? []).every((k) => KINDS.includes(k));

export const kafkaCluster: SceneLayout = {
  problem(scene: GuideScene) {
    const data = readCluster(scene.data);
    if (!data) return 'data';
    const g = data.groups[0].part;
    if ([...CAPTIONS, ...CLUSTER_CAPTIONS, g, `${g}Short`, `${g}Sub`].some((k) => !scene.captions[k])) return 'captions';
    if (scene.cameras.some((c) => !CAMERAS[c.key])) return 'cameras';
    if (scene.steps.some((s) => !knownState(s.state))) return 'state';
    if (scene.illustration?.legend.some((l) => !CLUSTER_MARKS[l.mark])) return 'legend';
    if ([...partIds(data), 'metadata-log', 'consumer-offsets'].sort().join() !== scene.parts.map((p) => p.id).sort().join()) return 'parts';
    return null;
  },
  background: css(PAL.bg),
  accent: css(PAL.cyan),
  marks: CLUSTER_MARKS,
  create(container, scene, font, onSelect) {
    const data = readCluster(scene.data);
    if (!data) throw new Error('scene data does not fit this layout');
    return new KafkaCluster(container, font, onSelect, scene.captions, data).start();
  },
};
