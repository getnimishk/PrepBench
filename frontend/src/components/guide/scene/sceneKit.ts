// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/**
 * The shared kit of a guide's 3D figures: everything except a figure's own layout.
 * A layout extends SceneKit, places objects in build() and changes them in applyStep().
 * Colours come only from the tokens; labels are DOM elements in the app's font, sized with
 * pxToRem, so dark mode and Large text work. No visible text here or in a layout: every
 * word comes from the scene written in the guide (docs/implementation/STUDY-GUIDE-3D-SCENES.md).
 *
 * Loaded only with SceneCanvas, so Three.js stays out of every screen without a figure.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Tokens } from '../../../theme/tokens';
import type { SceneStep } from './sceneContent';

export type Role = keyof Tokens;
export type V3 = THREE.Vector3;
export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Plain white light; the colours come from the materials. */
const WHITE = new THREE.Color(1, 1, 1);

export interface CameraView {
  pos: V3;
  target: V3;
  /** How many times further back to stand when the picture is about square (a phone). */
  square?: number;
}

export interface LabelFont {
  size: string;
  family: string;
}

export interface SceneWorld {
  setTokens(t: Tokens): void;
  setLabelFont(f: LabelFont): void;
  setLayers(l: Record<string, boolean>): void;
  setStep(s: SceneStep): void;
  setSelected(id: string | null): void;
  setReduceMotion(r: boolean): void;
  setCamera(key: string): void;
  rotate(deg: number): void;
  zoom(factor: number): void;
  dispose(): void;
}

interface Tinted {
  mat: { color: THREE.Color };
  role: Role;
}

interface Packet {
  mesh: THREE.Mesh;
  from: V3;
  to: V3;
  t: number;
  dur: number;
}

export abstract class SceneKit implements SceneWorld {
  protected scene = new THREE.Scene();
  protected camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  protected controls: OrbitControls;
  protected tokens: Tokens;
  protected reduceMotion = false;
  protected layers: Record<string, boolean> = {};
  protected prevStep: SceneStep | null = null;
  protected abstract cameras: Record<string, CameraView>;

  private renderer: THREE.WebGLRenderer;
  private labels: CSS2DRenderer;
  private tinted: Tinted[] = [];
  private labelEls: { el: HTMLDivElement; role: Role }[] = [];
  private pickables: THREE.Mesh[] = [];
  private layerGroups: Record<string, THREE.Object3D[]> = {};
  private highlight = new Set<string>();
  private selected: string | null = null;
  private camGoal: CameraView | null = null;
  private packets: Packet[] = [];
  private movers = new Set<THREE.Object3D>();
  private clock = new THREE.Clock();
  private resizeObserver: ResizeObserver;
  private onScreen: IntersectionObserver;
  private downAt: { x: number; y: number } | null = null;

  constructor(
    private container: HTMLElement,
    tokens: Tokens,
    private labelFont: LabelFont,
    private onSelect: (id: string | null) => void,
  ) {
    this.tokens = tokens;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(this.renderer.domElement);
    this.labels = new CSS2DRenderer();
    Object.assign(this.labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    this.labels.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(this.labels.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    // The figure sits in a long page: the wheel and an up-down swipe keep scrolling the page.
    // Zoom has its own buttons.
    this.controls.enableZoom = false;
    this.renderer.domElement.style.touchAction = 'pan-y';
    this.controls.minDistance = 3;
    this.controls.maxDistance = 40;
    this.controls.listenToKeyEvents(container);
    this.scene.add(new THREE.AmbientLight(WHITE, 1.6));
    const sun = new THREE.DirectionalLight(WHITE, 1.6);
    sun.position.set(4, 10, 6);
    this.scene.add(sun);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    // Drawn only while it can be seen: a chapter is much longer than its figure.
    this.onScreen = new IntersectionObserver(([entry]) => {
      this.renderer.setAnimationLoop(entry.isIntersecting ? () => this.frame() : null);
    });
  }

  /** Called once, after the subclass's own fields exist. */
  start(): this {
    this.configure(this.renderer);
    this.build();
    this.applyTokens();
    const first = this.cameras[Object.keys(this.cameras)[0]];
    this.camera.position.copy(first.pos);
    this.controls.target.copy(first.target);
    this.renderer.domElement.addEventListener('pointerdown', this.onDown);
    this.renderer.domElement.addEventListener('pointerup', this.onUp);
    this.renderer.domElement.addEventListener('pointermove', this.onMove);
    this.resizeObserver.observe(this.container);
    this.resize();
    this.onScreen.observe(this.container);
    return this;
  }

  protected abstract build(): void;
  protected abstract applyStep(step: SceneStep, prev: SceneStep | null): void;
  protected onLayers(): void { /* optional */ }
  protected onFrame(_dt: number): void { /* optional */ }
  /** Optional: renderer settings (shadows, tone mapping) before build(). */
  protected configure(_r: THREE.WebGLRenderer): void { /* optional */ }
  /** Optional: draw the frame another way (post-processing). */
  protected draw(r: THREE.WebGLRenderer): void { r.render(this.scene, this.camera); }
  /** Optional: told the new size in CSS pixels. */
  protected onResize(_w: number, _h: number): void { /* optional */ }

  // ---------- building helpers ----------

  protected mat(role: Role, opts: THREE.MeshStandardMaterialParameters = {}) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.05, ...opts });
    this.tinted.push({ mat: m, role });
    return m;
  }

  protected lineMat(role: Role, dashed = false) {
    const m = dashed ? new THREE.LineDashedMaterial({ dashSize: 0.14, gapSize: 0.1 }) : new THREE.LineBasicMaterial();
    this.tinted.push({ mat: m, role });
    return m;
  }

  /** Change a material's colour role (it stays right when the theme changes). */
  protected retint(mat: { color: THREE.Color }, role: Role) {
    const entry = this.tinted.find((x) => x.mat === mat);
    if (entry) entry.role = role;
    else this.tinted.push({ mat, role });
    mat.color.set(this.tokens[role]);
  }

  protected box(w: number, h: number, d: number, fill: Role, edge: Role, at: V3, part?: string, fillOpts?: THREE.MeshStandardMaterialParameters) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, this.mat(fill, fillOpts));
    mesh.position.copy(at);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), this.lineMat(edge));
    edges.name = 'edges';
    mesh.add(edges);
    if (part) this.pick(mesh, part);
    this.scene.add(mesh);
    return mesh;
  }

  protected edgesOf(mesh: THREE.Mesh) {
    return (mesh.getObjectByName('edges') as THREE.LineSegments).material as THREE.LineBasicMaterial;
  }

  protected wire(w: number, h: number, d: number, role: Role, at: V3, dashed = true) {
    const seg = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), this.lineMat(role, dashed));
    if (dashed) seg.computeLineDistances();
    seg.position.copy(at);
    this.scene.add(seg);
    return seg;
  }

  protected pick(mesh: THREE.Mesh, part: string) {
    mesh.userData.part = part;
    this.pickables.push(mesh);
  }

  protected label(text: string, at: V3, role: Role = 'text', opts: { strong?: boolean; small?: boolean; large?: boolean; parent?: THREE.Object3D } = {}) {
    const el = document.createElement('div');
    el.textContent = text;
    el.style.whiteSpace = 'nowrap';
    el.style.fontWeight = opts.strong ? '700' : '600';
    el.dataset.small = opts.small ? '1' : '';
    el.dataset.large = opts.large ? '1' : '';
    const obj = new CSS2DObject(el);
    obj.position.copy(at);
    (opts.parent ?? this.scene).add(obj);
    this.labelEls.push({ el, role });
    this.styleLabel(el, role);
    return obj;
  }

  protected relabel(obj: CSS2DObject, text: string, role?: Role) {
    obj.element.textContent = text;
    if (role) {
      const entry = this.labelEls.find((x) => x.el === obj.element);
      if (entry) entry.role = role;
      this.styleLabel(obj.element as HTMLDivElement, role);
    }
  }

  protected line(a: V3, b: V3, role: Role, dashed = false) {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    const l = new THREE.Line(geo, this.lineMat(role, dashed));
    if (dashed) l.computeLineDistances();
    this.scene.add(l);
    return l;
  }

  protected inLayer(key: string, ...objs: THREE.Object3D[]) {
    (this.layerGroups[key] ??= []).push(...objs);
    return objs[0];
  }

  /** Glide an object to a position (and scale), or jump there when motion is reduced. */
  protected moveTo(obj: THREE.Object3D, pos?: V3, scale?: V3) {
    if (pos) obj.userData.goalPos = pos.clone();
    if (scale) obj.userData.goalScale = scale.clone();
    if (this.reduceMotion) {
      if (pos) obj.position.copy(pos);
      if (scale) obj.scale.copy(scale);
    } else {
      this.movers.add(obj);
    }
  }

  protected packet(from: V3, to: V3, role: Role = 'accent', dur = 0.9) {
    if (this.reduceMotion) return;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), new THREE.MeshBasicMaterial({ color: this.tokens[role] }));
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.packets.push({ mesh, from: from.clone(), to: to.clone(), t: 0, dur });
  }

  /** Is this scene's `layer` switched on? (absent means on) */
  protected layerOn(key: string) {
    return this.layers[key] !== false;
  }

  // ---------- colours and labels ----------

  protected get narrow() {
    return this.container.clientWidth < 600;
  }

  private styleLabel(el: HTMLDivElement, role: Role) {
    const t = this.tokens;
    el.style.color = t[role];
    el.style.fontFamily = this.labelFont.family;
    el.style.fontSize = el.dataset.small ? `calc(${this.labelFont.size} * 0.86)` : el.dataset.large && !this.narrow ? `calc(${this.labelFont.size} * 1.3)` : this.labelFont.size;
    el.style.textShadow = `0 0 3px ${t.bg}, 0 0 3px ${t.bg}, 0 0 6px ${t.bg}`;
  }

  private applyTokens() {
    for (const { mat, role } of this.tinted) mat.color.set(this.tokens[role]);
    for (const { el, role } of this.labelEls) this.styleLabel(el, role);
    this.applyHighlight();
  }

  setTokens(tokens: Tokens) { this.tokens = tokens; this.applyTokens(); }
  setLabelFont(font: LabelFont) { this.labelFont = font; this.applyTokens(); }

  private applyHighlight() {
    const glow = new THREE.Color(this.tokens.accent);
    for (const m of this.pickables) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!mat.emissive) continue;
      const part = m.userData.part as string;
      mat.emissive.copy(glow);
      mat.emissiveIntensity = part === this.selected ? 0.55 : this.highlight.has(part) ? 0.35 : 0;
    }
  }

  setSelected(id: string | null) { this.selected = id; this.applyHighlight(); }

  setLayers(l: Record<string, boolean>) {
    this.layers = { ...l };
    for (const [key, objs] of Object.entries(this.layerGroups)) for (const o of objs) o.visible = this.layerOn(key);
    this.onLayers();
  }

  setReduceMotion(r: boolean) { this.reduceMotion = r; this.controls.enableDamping = !r; }

  setStep(step: SceneStep) {
    this.highlight = new Set(step.highlight);
    this.applyHighlight();
    this.applyStep(step, this.prevStep);
    this.prevStep = step;
    this.setCamera(step.camera);
  }

  // ---------- camera ----------

  /** How far a narrow screen may pull the camera back; wide scenes raise it. */
  protected narrowMax = 1.45;

  setCamera(key: string) {
    const c = this.cameras[key] ?? this.cameras[Object.keys(this.cameras)[0]];
    const fit = THREE.MathUtils.clamp(1.75 / this.camera.aspect, 1, this.narrowMax);
    const back = c.square && this.camera.aspect < 1.3 ? c.square : fit;
    const pos = c.target.clone().add(c.pos.clone().sub(c.target).multiplyScalar(back));
    this.goCamera({ pos, target: c.target.clone() });
  }

  private goCamera(goal: CameraView) {
    if (this.reduceMotion) {
      this.camera.position.copy(goal.pos);
      this.controls.target.copy(goal.target);
      this.camGoal = null;
    } else {
      this.camGoal = goal;
    }
  }

  rotate(deg: number) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
    this.goCamera({ pos: this.controls.target.clone().add(offset), target: this.controls.target.clone() });
  }

  zoom(factor: number) {
    const offset = this.camera.position.clone().sub(this.controls.target).multiplyScalar(factor);
    offset.setLength(THREE.MathUtils.clamp(offset.length(), this.controls.minDistance, this.controls.maxDistance));
    this.goCamera({ pos: this.controls.target.clone().add(offset), target: this.controls.target.clone() });
  }

  // ---------- picking ----------

  private onDown = (e: PointerEvent) => { this.downAt = { x: e.clientX, y: e.clientY }; };

  private isShown(o: THREE.Object3D | null): boolean {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  }

  private hit(e: PointerEvent): string | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = ray.intersectObjects(this.pickables.filter((m) => this.isShown(m)), false)[0];
    return hit ? (hit.object.userData.part as string) : null;
  }

  private onUp = (e: PointerEvent) => {
    if (!this.downAt) return;
    const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
    this.downAt = null;
    if (moved <= 5) this.onSelect(this.hit(e));
  };

  private onMove = (e: PointerEvent) => {
    if (e.buttons) return;
    this.renderer.domElement.style.cursor = this.hit(e) ? 'pointer' : 'grab';
  };

  // ---------- loop ----------

  private resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.onResize(w, h);
    // On a narrow picture labels collide: the small ones go, and the large ones shrink.
    for (const { el, role } of this.labelEls) {
      if (el.dataset.small) el.style.visibility = this.narrow ? 'hidden' : '';
      this.styleLabel(el, role);
    }
  }

  private frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const k = 1 - Math.exp(-dt * 6);
    if (this.camGoal) {
      this.camera.position.lerp(this.camGoal.pos, k);
      this.controls.target.lerp(this.camGoal.target, k);
      if (this.camera.position.distanceTo(this.camGoal.pos) < 0.02) this.camGoal = null;
    }
    for (const o of this.movers) {
      const gp = o.userData.goalPos as V3 | undefined;
      const gs = o.userData.goalScale as V3 | undefined;
      if (gp) o.position.lerp(gp, k);
      if (gs) o.scale.lerp(gs, k);
      const done = (!gp || o.position.distanceTo(gp) < 0.002) && (!gs || o.scale.distanceTo(gs) < 0.002);
      if (done) this.movers.delete(o);
    }
    this.packets = this.packets.filter((p) => {
      p.t += dt / p.dur;
      p.mesh.position.lerpVectors(p.from, p.to, Math.min(p.t, 1));
      if (p.t < 1) return true;
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
      return false;
    });
    this.onFrame(dt);
    this.controls.update();
    this.draw(this.renderer);
    this.labels.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.onScreen.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('pointerdown', this.onDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onUp);
    this.renderer.domElement.removeEventListener('pointermove', this.onMove);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose?.();
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m?.dispose?.();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // browsers allow only a few 3D contexts at once
    this.renderer.domElement.remove();
    this.labels.domElement.remove();
  }
}
