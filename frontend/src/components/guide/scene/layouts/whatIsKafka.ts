// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { TOKENS } from '../../../../theme/tokens';
import type { GuideScene, SceneStep } from '../sceneContent';
import { SceneKit, v, type CameraView, type LabelFont, type V3 } from '../sceneKit';
import type { LegendMark, SceneLayout } from './index';

// ---------- palette (derived from the dark tokens) ----------
const D = TOKENS.dark;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
function shade(hex: string, dh = 0, ds = 0, dl = 0) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  c.setHSL((hsl.h + dh + 1) % 1, clamp01(hsl.s + ds), clamp01(hsl.l + dl), THREE.SRGBColorSpace);
  return c;
}
export const PAL = {
  bg: shade(D.accentSoft, 0, 0.1, -0.13),
  floor: shade(D.accentSoft, 0, 0.06, -0.1),
  grid: shade(D.accent, -0.09, 0, -0.42),
  metal: shade(D.track2, 0, 0.02, -0.12),
  unit: shade(D.track2, 0, 0.02, -0.04),
  bezel: shade(D.track2, 0, 0, -0.19),
  plate: shade(D.accentSoft, 0, 0.05, -0.06),
  topic: shade(D.accent, 0.05, -0.15, -0.5),
  leaderCard: shade(D.accentSoft, 0, 0.15, 0.0),
  followerCard: shade(D.track2, 0, 0, -0.17),
  blue: shade(D.accent),
  cyan: shade(D.accent, -0.12, 0.15, 0),
  teal: shade(D.success, 0.08, 0, -0.04),
  green: shade(D.success, -0.02, 0.1, -0.02),
  violet: shade(D.accent, 0.07, 0, -0.04),
  follower: shade(D.track2, 0, -0.05, 0.14),
  leaderBadge: shade(D.accent, 0, -0.1, -0.24),
  followerBadge: shade(D.track2, 0, 0, 0.06),
  ambient: shade(D.accent, 0, -0.4, 0.1),
};
export const RECORD_COLOURS = [PAL.blue, PAL.cyan, PAL.teal];
export const css = (c: THREE.Color) => c.getStyle();

// ---------- layout ----------
const PLAT_H = 0.3;
export const RACK_X = [-3.75, 0, 3.75];
export const RW = 3.0;
export const RH = 4.6;
const RD = 1.5;
export const BASE = PLAT_H + 0.1;
export const FRONT = RD / 2;
export const CARD_Z = FRONT + 0.05;
export const CARD_W = 2.7;
export const CARD_H = 0.5;
const HEADER_Y = 4.62;
const TOPIC_Y = 4.08;
export const ROW_Y = [3.48, 2.86, 2.24]; // P0, P1, P2
const BLOCKS = 4;
const BLOCK_X0 = 0.32;
const BLOCK_X1 = 1.18;
export const CTRL_X = [-2.75, 0, 2.75];
export const CTRL_Y = 7.15;
export const CTRL_Z = -0.5;
export const PRODUCER = v(-7.6, 0, 1.3);
export const GROUPS = [
  { at: v(8.0, 0, -1.4), colour: PAL.teal, labelAbove: true, role: 'success' },
  { at: v(8.1, 0, 1.75), colour: PAL.violet, labelAbove: false, role: 'accent' },
] as const;
export const CONSUMER_GAP = 0.95;

export interface GroupData { part: string; consumers: number }
export interface Data { leaders: number[]; activeController: number; groups: GroupData[] }

export const isBroker = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= RACK_X.length;

/** The figure's facts, or null when they aren't what this drawing can show. */
export function readData(raw: Record<string, unknown>, groupCount: number = GROUPS.length): Data | null {
  const { leaders, activeController, groups } = raw as unknown as Partial<Data>;
  if (!Array.isArray(leaders) || leaders.length !== ROW_Y.length || !leaders.every(isBroker)) return null;
  if (!isBroker(activeController)) return null;
  if (!Array.isArray(groups) || groups.length !== groupCount) return null;
  if (!groups.every((g) => typeof g?.part === 'string' && g.consumers >= 1 && g.consumers <= 3)) return null;
  return { leaders, activeController: activeController!, groups };
}

export const CAPTIONS = [
  'cluster', 'clusterShort', 'topic', 'broker', 'leader', 'follower', 'controller', 'active', 'standby', 'quorum',
  'producer', 'producerSub', 'controlPlane', 'controlPlaneText', 'dataPlane', 'dataPlaneText',
];
const FOCUS = [undefined, 'partitions', 'replication'];

interface Flow { mesh: THREE.Mesh; curve: THREE.Curve<V3>; phase: number; dur: number }
interface Block { mesh: THREE.Mesh; base: number; y: number; rx: number }
export type Label = ReturnType<SceneKit['label']>;

function roundedRect(w: number, d: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -d / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r);
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d);
  s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export const CAMERAS: Record<string, CameraView> = {
  whole: { pos: v(3.0, 8.1, 21.0), target: v(0.7, 4.15, 0.5), square: 2.45 },
  brokers: { pos: v(1.8, 6.4, 13.6), target: v(0.2, 3.1, 0.6), square: 1.5 },
  controllers: { pos: v(1.4, 10.4, 9.2), target: v(0, 6.6, -0.4), square: 1.5 },
  flow: { pos: v(1.2, 8.6, 21.2), target: v(0.8, 4.3, 1.0), square: 2.2 },
};

/** One broker's copy of one partition, as drawn. */
interface Copy { card: THREE.Mesh; frames: THREE.Mesh[]; tag: Label; badge: Label; blocks: THREE.Mesh[] }

export class WhatIsKafka extends SceneKit {
  protected cameras = CAMERAS;
  protected narrowMax = 1.85;

  protected composer?: EffectComposer;
  protected bloom?: UnrealBloomPass;
  protected flows: Flow[] = [];
  protected blocks: Block[] = [];
  protected leds: { mat: THREE.MeshBasicMaterial; phase: number; speed: number }[] = [];
  /** `gap` 0 is between brokers 1 and 2; `dir` is where an arrow head points, 0 for the line itself. */
  protected repArrows: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; gap: number; row: number; dir: number }[] = [];
  protected copies: Copy[][] = []; // [partition][broker - 1]
  protected brokerNames: Label[] = [];
  protected brokerBodies: THREE.Mesh[] = [];
  protected cardFrames: THREE.MeshBasicMaterial[] = [];
  protected shortLabels: { obj: Label; long: string; short: string }[] = [];
  protected compact: boolean | null = null;
  protected callouts: Label[] = [];
  protected partitionTags: Label[] = [];
  protected view = 'whole';
  protected time = 0;
  protected focus: string | null = null;

  constructor(c: HTMLElement, f: LabelFont, s: (id: string | null) => void, protected cap: Record<string, string>, protected data: Data) {
    super(c, D, f, s); // always drawn on the dark palette
  }

  // ---------- renderer ----------
  protected configure(r: THREE.WebGLRenderer) {
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.15;
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 288), 0.55, 0.45, 0.62);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  protected draw(r: THREE.WebGLRenderer) {
    if (this.composer) this.composer.render();
    else r.render(this.scene, this.camera);
  }

  protected onResize(w: number, h: number) {
    const compact = w < 600;
    if (compact !== this.compact) {
      this.compact = compact;
      for (const l of this.shortLabels) this.showShort(l);
      this.showLabels();
    }
    if (!this.composer) return;
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.composer.setSize(w, h);
  }

  dispose() {
    super.dispose();
    this.composer?.dispose();
  }

  // ---------- small builders ----------
  protected solid(geo: THREE.BufferGeometry, colour: THREE.Color, at: V3, opts: THREE.MeshStandardMaterialParameters = {}) {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: colour, roughness: 0.45, metalness: 0.55, ...opts }));
    m.position.copy(at);
    m.castShadow = true;
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  protected glow(geo: THREE.BufferGeometry, colour: THREE.Color, at: V3, opacity = 1) {
    const mat = new THREE.MeshBasicMaterial({ color: colour, transparent: opacity < 1, opacity, toneMapped: false });
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(at);
    this.scene.add(m);
    return m;
  }

  protected tube(curve: THREE.Curve<V3>, colour: THREE.Color, radius = 0.02, opacity = 0.55, closed = false) {
    return this.glow(new THREE.TubeGeometry(curve, closed ? 160 : 48, radius, 6, closed), colour, v(0, 0, 0), opacity);
  }

  protected cone(at: V3, dir: V3, colour: THREE.Color, r = 0.09, len = 0.26, opacity = 0.9) {
    const c = this.glow(new THREE.ConeGeometry(r, len, 12), colour, at, opacity);
    c.quaternion.setFromUnitVectors(v(0, 1, 0), dir.clone().normalize());
    return c;
  }

  protected led(at: V3, colour: THREE.Color) {
    const m = this.glow(new THREE.BoxGeometry(0.06, 0.05, 0.02), colour, at);
    const mat = m.material as THREE.MeshBasicMaterial;
    mat.transparent = true;
    this.leds.push({ mat, phase: Math.random() * 6, speed: 1.5 + Math.random() * 3 });
  }

  /** A rounded slab with a glowing outline round its top. */
  protected slab(w: number, d: number, h: number, at: V3, colour: THREE.Color, edge: THREE.Color, r = 0.4) {
    const shape = roundedRect(w, d, r);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const m = this.solid(geo, colour, at, { metalness: 0.6, roughness: 0.4 });
    m.castShadow = false;
    const pts = shape.getPoints(24).map((p) => v(at.x + p.x, at.y + h + 0.01, at.z - p.y));
    this.tube(new THREE.CatmullRomCurve3(pts, true), edge, 0.025, 0.9, true);
    return m;
  }

  protected flow(curve: THREE.Curve<V3>, count: number, dur: number, colourAt: (i: number) => THREE.Color, size = 0.15) {
    const meshes: THREE.Mesh[] = [];
    for (let i = 0; i < count; i += 1) {
      const c = colourAt(i);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(size, size, size),
        new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.1, roughness: 0.3, metalness: 0.1, toneMapped: false }),
      );
      this.scene.add(mesh);
      meshes.push(mesh);
      this.flows.push({ mesh, curve, phase: i / count, dur });
    }
    return meshes;
  }

  /** A label with a shorter text for a narrow picture; an empty one hides it there. */
  protected short(obj: Label, long: string, short: string) {
    this.shortLabels.push({ obj, long, short });
    return obj;
  }

  protected rename(obj: Label, long: string, short: string) {
    const entry = this.shortLabels.find((l) => l.obj === obj)!;
    Object.assign(entry, { long, short });
    this.showShort(entry);
  }

  protected showShort({ obj, long, short }: { obj: Label; long: string; short: string }) {
    const el = obj.element as HTMLDivElement;
    const text = this.compact ? short : long;
    obj.visible = !!text; // CSS2DRenderer owns style.display, so hide through the object
    if (text && !el.dataset.rich) el.textContent = text;
  }

  /** A pill-shaped badge label: dark text on a coloured fill, anchored at its left end. */
  protected badge(text: string, at: V3, fill: THREE.Color) {
    const obj = this.label(text, at, 'text', { strong: true });
    Object.assign((obj.element as HTMLDivElement).style, { background: css(fill), padding: '0 8px', borderRadius: '999px', lineHeight: '1.5' });
    obj.center.set(0, 0.5);
    return obj;
  }

  /** A boxed note in the scene: a title and a line of text. Hidden on a narrow screen. */
  protected callout(title: string, body: string, at: V3, edge: THREE.Color) {
    const obj = this.label(title, at, 'text', { strong: true });
    const el = obj.element as HTMLDivElement;
    el.dataset.rich = '1';
    el.textContent = '';
    const t = document.createElement('div');
    t.textContent = title;
    Object.assign(t.style, { fontSize: '1.2em', fontWeight: '800' });
    const b = document.createElement('div');
    b.textContent = body;
    Object.assign(b.style, { fontWeight: '500', color: D.muted, marginTop: '3px', lineHeight: '1.4' });
    el.append(t, b);
    Object.assign(el.style, {
      whiteSpace: 'normal', width: '15em', padding: '8px 10px', borderRadius: '10px',
      border: `1px solid color-mix(in srgb, ${css(edge)} 55%, transparent)`,
      background: `color-mix(in srgb, ${css(PAL.bg)} 82%, transparent)`,
    });
    this.callouts.push(obj);
  }

  /** Notes belong to the overview, and not on a narrow screen; there, P0-P2 fit only close up. */
  protected showLabels() {
    for (const c of this.callouts) c.visible = this.view === 'whole' && !this.compact;
    for (const t of this.partitionTags) t.visible = this.view === 'brokers' || !this.compact;
  }

  setCamera(key: string) {
    this.view = key;
    this.showLabels();
    super.setCamera(key);
  }

  // ---------- the scene ----------
  protected build() {
    this.camera.fov = 32;
    this.camera.updateProjectionMatrix();
    this.scene.background = PAL.bg;
    this.scene.fog = new THREE.Fog(PAL.bg, 30, 60);
    this.lights();
    this.floor();
    this.slab(11.6, 3.6, PLAT_H, v(0, 0, 0.45), PAL.bezel, PAL.cyan, 0.5);
    this.short(this.label(this.cap.cluster, v(0, 0.05, 3.2), 'accent', { strong: true, large: true }), this.cap.cluster, this.cap.clusterShort);
    RACK_X.forEach((x, b) => this.rack(x, b));
    this.replication();
    this.controllers();
    this.producer();
    this.data.groups.forEach((g, i) => this.group(g, i));
    this.dataFlows();
    this.callout(this.cap.controlPlane, this.cap.controlPlaneText, v(-7.3, CTRL_Y - 0.3, CTRL_Z), PAL.violet);
    this.callout(this.cap.dataPlane, this.cap.dataPlaneText, v(-7.7, 4.15, 0.6), PAL.cyan);
  }

  protected lights() {
    for (const o of this.scene.children) {
      if (o instanceof THREE.AmbientLight) { o.intensity = 0.7; o.color.copy(PAL.ambient); }
      if (o instanceof THREE.DirectionalLight) {
        o.intensity = 1.5;
        o.position.set(-5, 14, 9);
        o.castShadow = true;
        o.shadow.mapSize.set(1024, 1024);
        Object.assign(o.shadow.camera, { left: -14, right: 14, top: 11, bottom: -8, near: 1, far: 40 });
        o.shadow.bias = -0.0005;
      }
    }
    const point = (colour: THREE.Color, at: V3, intensity: number) => {
      const l = new THREE.PointLight(colour, intensity, 0, 2);
      l.position.copy(at);
      this.scene.add(l);
    };
    point(PAL.cyan, v(-7, 5, 5), 38);
    point(PAL.blue, v(7, 6, 5), 38);
    point(PAL.violet, v(0, 9, 3), 26);
    const rim = new THREE.DirectionalLight(PAL.blue, 0.9);
    rim.position.set(3, 6, -10);
    this.scene.add(rim);
  }

  protected floor() {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(80, 50), new THREE.MeshStandardMaterial({ color: PAL.floor, roughness: 0.8, metalness: 0.25 }));
    plane.rotation.x = -Math.PI / 2;
    plane.receiveShadow = true;
    this.scene.add(plane);
    const grid = new THREE.GridHelper(60, 60, PAL.grid, PAL.grid);
    const gm = grid.material as THREE.LineBasicMaterial;
    gm.transparent = true;
    gm.opacity = 0.3;
    grid.position.y = 0.005;
    this.scene.add(grid);
  }

  protected rack(rx: number, b: number) {
    const cy = BASE + RH / 2;
    this.solid(new THREE.BoxGeometry(RW + 0.2, 0.1, RD + 0.2), PAL.bezel, v(rx, PLAT_H + 0.05, 0));
    const body = this.solid(new THREE.BoxGeometry(RW, RH, RD), PAL.metal.clone(), v(rx, cy, 0), { metalness: 0.7, roughness: 0.35 });
    this.pick(body, `broker-${b + 1}`);
    this.brokerBodies.push(body);
    // neon trim: the top edge and the two front corners
    this.glow(new THREE.BoxGeometry(RW + 0.02, 0.04, 0.04), PAL.cyan, v(rx, BASE + RH, FRONT));
    for (const s of [-1, 1]) this.glow(new THREE.BoxGeometry(0.035, RH, 0.035), PAL.blue, v(rx + s * (RW / 2), cy, FRONT), 0.85);
    // header plate with the broker's name, then the topic bar
    this.solid(new THREE.BoxGeometry(CARD_W, 0.5, 0.06), PAL.plate, v(rx, HEADER_Y, FRONT + 0.03), { metalness: 0.3, roughness: 0.6 });
    const name = `${this.cap.broker} ${b + 1}`;
    this.brokerNames.push(this.short(this.label(name, v(rx, HEADER_Y, CARD_Z + 0.02), 'text', { strong: true, large: true }), name, `B${b + 1}`));
    this.solid(new THREE.BoxGeometry(CARD_W, 0.34, 0.05), PAL.topic, v(rx, TOPIC_Y, FRONT + 0.03), { metalness: 0.2, roughness: 0.6, emissive: PAL.violet, emissiveIntensity: 0.25 });
    this.glow(new THREE.BoxGeometry(CARD_W, 0.02, 0.02), PAL.violet, v(rx, TOPIC_Y - 0.17, FRONT + 0.07), 0.9);
    this.short(this.label(this.cap.topic, v(rx, TOPIC_Y, CARD_Z + 0.02), 'text', { strong: true }), this.cap.topic, '');
    // server units with blinking lights, below the partitions
    for (const y of [0.66, 0.9, 1.14, 1.38, 1.62]) {
      this.solid(new THREE.BoxGeometry(CARD_W, 0.17, 0.06), PAL.unit, v(rx, y, FRONT + 0.03), { metalness: 0.6, roughness: 0.4 });
      for (let k = 0; k < 5; k += 1) this.led(v(rx + 0.6 + k * 0.14, y, FRONT + 0.07), RECORD_COLOURS[(k + b) % 3]);
      for (let k = 0; k < 4; k += 1) this.solid(new THREE.BoxGeometry(0.26, 0.02, 0.01), PAL.bezel, v(rx - 1.05 + k * 0.32, y, FRONT + 0.065));
    }

    ROW_Y.forEach((y, p) => {
      // the partition card: a green outline (one copy of a replicated partition), a badge, records
      const card = this.solid(new THREE.BoxGeometry(CARD_W, CARD_H, 0.06), PAL.followerCard, v(rx, y, FRONT + 0.03), { metalness: 0.3, roughness: 0.6 });
      const frames = ([[CARD_W, 0.025, 0, CARD_H / 2], [CARD_W, 0.025, 0, -CARD_H / 2], [0.025, CARD_H, -CARD_W / 2, 0], [0.025, CARD_H, CARD_W / 2, 0]] as const).map(([w, h, dx, dy]) => {
        const f = this.glow(new THREE.BoxGeometry(w, h, 0.025), PAL.green, v(rx + dx, y + dy, FRONT + 0.07), 0.9);
        this.cardFrames.push(f.material as THREE.MeshBasicMaterial);
        return f;
      });
      const tag = this.label(`P${p}`, v(rx - CARD_W / 2 + 0.12, y, CARD_Z + 0.03), 'muted', { strong: true });
      tag.center.set(0, 0.5);
      this.partitionTags.push(tag);
      const badge = this.short(this.badge(this.cap.follower, v(rx - CARD_W / 2 + 0.5, y, CARD_Z + 0.03), PAL.followerBadge), this.cap.follower, '');
      const blocks = Array.from({ length: BLOCKS }, (_, i) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.16), new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }));
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.blocks.push({ mesh, base: i / BLOCKS, y, rx });
        return mesh;
      });
      (this.copies[p] ??= [])[b] = { card, frames, tag, badge, blocks };
      this.paintCopy(p, b, this.data.leaders[p] === b + 1);
      const proxy = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, CARD_H, 0.3), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      proxy.position.set(rx, y, CARD_Z);
      this.scene.add(proxy);
      this.pick(proxy, `partition-${p}`);
    });
  }

  /** Draw a copy as its partition's Leader or as a follower. */
  protected paintCopy(p: number, b: number, leader: boolean) {
    const { card, tag, badge, blocks } = this.copies[p][b];
    (card.material as THREE.MeshStandardMaterial).color.copy(leader ? PAL.leaderCard : PAL.followerCard);
    this.relabel(tag, `P${p}`, leader ? 'accent' : 'muted');
    this.rename(badge, leader ? this.cap.leader : this.cap.follower, '');
    (badge.element as HTMLDivElement).style.background = css(leader ? PAL.leaderBadge : PAL.followerBadge);
    blocks.forEach((mesh, i) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const c = leader ? RECORD_COLOURS[(i + p) % RECORD_COLOURS.length] : PAL.follower;
      mat.color.copy(c);
      mat.emissive.copy(leader ? c : PAL.cyan);
      mat.emissiveIntensity = leader ? 0.45 : 0.05;
    });
  }

  protected replication() {
    // two-way arrows between neighbouring brokers, one per partition row
    for (let g = 0; g < 2; g += 1) {
      const x0 = RACK_X[g] + RW / 2 + 0.07;
      const x1 = RACK_X[g + 1] - RW / 2 - 0.07;
      ROW_Y.forEach((y, p) => {
        const z = FRONT + 0.1;
        const t = this.tube(new THREE.LineCurve3(v(x0 + 0.12, y, z), v(x1 - 0.12, y, z)), PAL.green, 0.028, 0.95);
        this.repArrows.push({ mesh: t, mat: t.material as THREE.MeshBasicMaterial, phase: g * 1.3 + p * 0.7, gap: g, row: p, dir: 0 });
        for (const [x, dir] of [[x0 + 0.08, -1], [x1 - 0.08, 1]] as const) {
          const c = this.cone(v(x, y, z), v(dir, 0, 0), PAL.green, 0.075, 0.17, 0.95);
          this.repArrows.push({ mesh: c, mat: c.material as THREE.MeshBasicMaterial, phase: g * 1.3 + p * 0.7, gap: g, row: p, dir });
        }
      });
    }
  }

  protected controllers() {
    this.slab(8.8, 1.9, 0.08, v(0, CTRL_Y - 0.5, CTRL_Z), PAL.bezel, PAL.violet, 0.35);
    CTRL_X.forEach((x, i) => {
      const active = i + 1 === this.data.activeController;
      const unit = this.solid(new THREE.BoxGeometry(1.9, 0.75, 0.95), PAL.metal.clone(), v(x, CTRL_Y - 0.1, CTRL_Z), { metalness: 0.7, roughness: 0.35 });
      this.pick(unit, `controller-${i + 1}`);
      this.glow(new THREE.BoxGeometry(1.92, 0.035, 0.035), active ? PAL.violet : PAL.cyan, v(x, CTRL_Y + 0.28, CTRL_Z + 0.48));
      this.glow(new THREE.BoxGeometry(1.4, 0.04, 0.02), active ? PAL.violet : PAL.teal, v(x, CTRL_Y - 0.33, CTRL_Z + 0.48));
      for (let k = 0; k < 4; k += 1) this.led(v(x - 0.6 + k * 0.13, CTRL_Y - 0.2, CTRL_Z + 0.48), RECORD_COLOURS[k % 3]);
      const long = `${this.cap.controller} ${i + 1}\n${active ? this.cap.active : this.cap.standby}`;
      const name = this.label(long, v(x, CTRL_Y + 0.02, CTRL_Z + 0.5), active ? 'accent' : 'text', { strong: true });
      Object.assign((name.element as HTMLDivElement).style, { whiteSpace: 'pre', textAlign: 'center', lineHeight: '1.2' });
      this.short(name, long, `C${i + 1}`);
    });
    this.controllerLinks();
    // two-way links between the controllers: one quorum
    for (const [i, j] of [[0, 1], [1, 2]]) {
      const a = v(CTRL_X[i] + 1.02, CTRL_Y - 0.1, CTRL_Z + 0.1);
      const c = v(CTRL_X[j] - 1.02, CTRL_Y - 0.1, CTRL_Z + 0.1);
      this.tube(new THREE.LineCurve3(a.clone().add(v(0.14, 0, 0)), c.clone().add(v(-0.14, 0, 0))), PAL.cyan, 0.026, 0.9);
      this.cone(a.clone().add(v(0.08, 0, 0)), v(-1, 0, 0), PAL.cyan, 0.075, 0.17);
      this.cone(c.clone().add(v(-0.08, 0, 0)), v(1, 0, 0), PAL.cyan, 0.075, 0.17);
    }
    this.short(this.label(this.cap.quorum, v(0, CTRL_Y + 0.85, CTRL_Z - 0.4), 'text', { strong: true, large: true }), this.cap.quorum, '');
  }

  /** A solid link down to the broker below (no direction: the controllers manage, the brokers stay in touch). */
  protected controllerLinks() {
    CTRL_X.forEach((x, i) => {
      const top = v(x, CTRL_Y - 0.5, CTRL_Z + 0.25);
      const bottom = v(RACK_X[i], BASE + RH + 0.02, -0.1);
      this.tube(new THREE.LineCurve3(top, bottom), PAL.cyan, 0.022, 0.75);
      for (const p of [top, bottom]) this.glow(new THREE.SphereGeometry(0.06, 12, 8), PAL.cyan, p);
    });
  }

  protected appBox(at: V3, w: number, h: number, d: number, colour: THREE.Color, part: string) {
    const box = this.solid(new THREE.BoxGeometry(w, h, d), PAL.metal.clone(), at.clone().add(v(0, h / 2 + 0.06, 0)), { metalness: 0.65, roughness: 0.35 });
    this.pick(box, part);
    this.glow(new THREE.PlaneGeometry(w * 0.78, h * 0.5), PAL.plate, at.clone().add(v(0, h * 0.62 + 0.06, d / 2 + 0.005)));
    for (let k = 0; k < 3; k += 1) {
      this.glow(new THREE.PlaneGeometry(w * (0.55 - k * 0.12), 0.035), colour, at.clone().add(v(-w * 0.1 + k * w * 0.05, h * 0.75 + 0.06 - k * h * 0.12, d / 2 + 0.01)), 0.9);
    }
    this.glow(new THREE.BoxGeometry(w + 0.02, 0.03, 0.03), colour, at.clone().add(v(0, h + 0.06, d / 2)));
  }

  protected producer() {
    this.slab(2.6, 2.2, 0.1, PRODUCER.clone(), PAL.bezel, PAL.blue, 0.4);
    this.appBox(PRODUCER.clone().add(v(0, 0.04, 0)), 1.8, 1.9, 1.3, PAL.blue, 'producer');
    this.label(this.cap.producer, PRODUCER.clone().add(v(0, 2.55, 0)), 'accent', { strong: true, large: true });
    this.label(this.cap.producerSub, PRODUCER.clone().add(v(0, 2.22, 0)), 'muted', { small: true });
  }

  protected group(data: GroupData, i: number) {
    const g = GROUPS[i];
    this.slab(3.2, 1.7, 0.1, g.at.clone(), PAL.bezel, g.colour, 0.35);
    for (let k = 0; k < data.consumers; k += 1) {
      const dx = (k - (data.consumers - 1) / 2) * CONSUMER_GAP;
      this.appBox(g.at.clone().add(v(dx, 0.04, 0)), 0.72, 0.78, 0.7, g.colour, data.part);
    }
    const at = g.labelAbove ? g.at.clone().add(v(0, 1.75, 0)) : g.at.clone().add(v(-0.2, 0.05, 1.75));
    const long = this.cap[data.part];
    const name = this.label(long, at, g.role, { strong: true, large: true });
    this.short(name, long, this.cap[`${data.part}Short`]);
    this.label(this.cap[`${data.part}Sub`], at.clone().add(v(0, -0.36, 0)), 'muted', { small: true });
  }

  protected dataFlows() {
    const from = PRODUCER.clone().add(v(1.0, 1.15, 0.3));
    for (let p = 0; p < 3; p += 1) {
      const rx = RACK_X[this.data.leaders[p] - 1];
      const to = v(rx - CARD_W / 2 - 0.06, ROW_Y[p], CARD_Z + 0.04);
      const curve = new THREE.QuadraticBezierCurve3(from, v((from.x + to.x) / 2, 0.75, 3.3 + p * 0.25), to);
      this.tube(curve, PAL.blue, 0.022, 0.6);
      this.cone(curve.getPoint(1), curve.getTangent(1), PAL.blue);
      this.flow(curve, 3, 3.2 + p * 0.5, (i) => RECORD_COLOURS[(i + p) % RECORD_COLOURS.length]);
      for (const [gi, g] of GROUPS.entries()) {
        const start = v(rx + CARD_W / 2 + 0.06, ROW_Y[p], CARD_Z + 0.04);
        const end = g.at.clone().add(v(-1.7, 0.55, 0));
        const out = new THREE.QuadraticBezierCurve3(start, v((start.x + end.x) / 2 + 1, 0.6, 3.1 + gi * 0.4 + p * 0.15), end);
        this.tube(out, g.colour, 0.016, 0.38);
        this.cone(out.getPoint(1), out.getTangent(1), g.colour);
        this.flow(out, 2, 3.4 + p * 0.4 + gi * 0.3, (i) => RECORD_COLOURS[(i + p + gi) % RECORD_COLOURS.length], 0.13);
      }
    }
  }

  // ---------- steps and motion ----------
  protected applyStep(step: SceneStep) {
    this.focus = (step.state?.focus as string | undefined) ?? null;
    if (this.bloom) this.bloom.strength = this.focus ? 0.7 : 0.55;
  }

  protected onFrame(dt: number) {
    if (!this.reduceMotion) this.time += dt;
    const t = this.time;
    for (const f of this.flows) {
      const u = (f.phase + t / f.dur) % 1;
      f.mesh.position.copy(f.curve.getPoint(u));
      f.mesh.scale.setScalar(Math.sin(Math.PI * u) * 0.6 + 0.4); // grow in, shrink out
    }
    for (const b of this.blocks) {
      const u = (b.base + t / 8) % 1;
      b.mesh.position.set(b.rx + BLOCK_X0 + u * (BLOCK_X1 - BLOCK_X0), b.y, CARD_Z + 0.06);
      b.mesh.scale.setScalar(Math.min(1, Math.min(u, 1 - u) * 10 + 0.15));
    }
    for (const l of this.leds) l.mat.opacity = this.reduceMotion ? 1 : 0.35 + 0.65 * (Math.sin(t * l.speed + l.phase) > -0.2 ? 1 : 0);
    const repBoost = this.focus === 'replication';
    for (const a of this.repArrows) a.mat.opacity = this.reduceMotion ? 0.95 : (repBoost ? 0.75 : 0.55) + 0.25 * Math.sin(t * 3 + a.phase);
    const cardBoost = this.focus === 'partitions' ? 1 : 0.85;
    for (const m of this.cardFrames) m.opacity = cardBoost;
  }
}

/** Every part this drawing makes clickable. */
export const partIds = (d: Data) => [
  ...RACK_X.map((_, i) => `broker-${i + 1}`), ...CTRL_X.map((_, i) => `controller-${i + 1}`),
  ...ROW_Y.map((_, i) => `partition-${i}`), 'producer', ...d.groups.map((g) => g.part),
];

export const MARKS: Record<string, LegendMark> = {
  leader: { kind: 'fill', colour: css(PAL.leaderBadge) },
  follower: { kind: 'fill', colour: css(PAL.followerBadge) },
  copy: { kind: 'outline', colour: css(PAL.green) },
  flow: { kind: 'arrow', colour: css(PAL.blue) },
  replication: { kind: 'double', colour: css(PAL.green) },
};

/**
 * A small Kafka cluster: three brokers holding one topic, KRaft controllers above them, a producer
 * on the left and two consumer groups on the right. An illustration with its own look: always dark,
 * in colours derived from the dark tokens. It draws the scene's data and words and states nothing itself.
 */
export const whatIsKafka: SceneLayout = {
  problem(scene: GuideScene) {
    const data = readData(scene.data);
    if (!data) return 'data';
    const captions = [...CAPTIONS, ...data.groups.flatMap((g) => [g.part, `${g.part}Short`, `${g.part}Sub`])];
    if (captions.some((k) => !scene.captions[k])) return 'captions';
    if (scene.cameras.some((c) => !CAMERAS[c.key])) return 'cameras';
    if (scene.steps.some((s) => !FOCUS.includes(s.state?.focus as string | undefined))) return 'state';
    if (scene.illustration?.legend.some((l) => !MARKS[l.mark])) return 'legend';
    if ([...partIds(data)].sort().join() !== scene.parts.map((p) => p.id).sort().join()) return 'parts';
    return null;
  },
  background: css(PAL.bg),
  accent: css(PAL.cyan),
  marks: MARKS,
  create(container, scene, font, onSelect) {
    const data = readData(scene.data);
    if (!data) throw new Error('scene data does not fit this layout');
    return new WhatIsKafka(container, font, onSelect, scene.captions, data).start();
  },
};
