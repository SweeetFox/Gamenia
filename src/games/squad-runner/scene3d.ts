import * as THREE from 'three';
import { memberOffsets, squadY, WEAPONS, type Ent, type Run } from './engine';

/*
 * Three.js scene for Squad Runner (rendered through expo-gl on iOS, a WebGL canvas on web).
 *
 * Performance model (60 fps on iPhone):
 *  - Every repeated thing is an InstancedMesh: each soldier body part (per team), barrels, hoops,
 *    bullets, explosion puffs, lane dashes, curb blocks and text glyphs. That's ~30 draw calls total,
 *    however many soldiers are on screen.
 *  - Text (barrel counters, gate values, squad count, floating +N) is drawn with instanced
 *    seven-segment glyph boxes, so there are no textures, no canvas and no per-frame React work.
 *  - Lambert materials, no shadows, fog hides spawn pop-in.
 *
 * Engine world: x 0..100 across the bridge, y grows toward the squad. 3D: x → X, y → Z (toward the
 * camera), the squad stands at Z = 0.
 */

export const S = 0.1;
/** Same world height the balance sim uses, so what you play is what `sim-squad` verified. */
export const WORLD_H = 170;

const MAX_SQUAD = 40;
const MAX_FOES = 90;
const MAX_BARRELS = 16;
const MAX_BULLETS = 420;
const MAX_BURSTS = 16;
const MAX_GLYPHS = 2600;
const GATE_POOL = 3;
const PICKUP_POOL = 6;
const LABEL_TILT = 0.5; // labels lean back to face the camera

const X3 = (x: number) => (x - 50) * S;

/* ------------------------------------------------------------------ */
/* Seven-segment glyphs                                                 */
/* ------------------------------------------------------------------ */

type Seg = { x: number; y: number; len: number; rot: number; dot?: boolean };
const W = 0.6;
const T = 0.17;
const SEGS: Record<string, Seg> = {
  a: { x: 0, y: 0.5 - T / 2, len: W, rot: 0 },
  b: { x: W / 2 - T / 2, y: 0.25, len: 0.5, rot: Math.PI / 2 },
  c: { x: W / 2 - T / 2, y: -0.25, len: 0.5, rot: Math.PI / 2 },
  d: { x: 0, y: -0.5 + T / 2, len: W, rot: 0 },
  e: { x: -W / 2 + T / 2, y: -0.25, len: 0.5, rot: Math.PI / 2 },
  f: { x: -W / 2 + T / 2, y: 0.25, len: 0.5, rot: Math.PI / 2 },
  g: { x: 0, y: 0, len: W, rot: 0 },
};
const DIGITS: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
};
function glyphSegs(ch: string): Seg[] {
  if (DIGITS[ch]) return [...DIGITS[ch]].map((k) => SEGS[k]);
  switch (ch) {
    case '+':
      return [SEGS.g, { x: 0, y: 0, len: W, rot: Math.PI / 2 }];
    case '-':
    case '−':
      return [SEGS.g];
    case '×':
    case 'x':
      return [
        { x: 0, y: 0, len: 0.66, rot: Math.PI / 4 },
        { x: 0, y: 0, len: 0.66, rot: -Math.PI / 4 },
      ];
    case '÷':
    case '/':
      return [SEGS.g, { x: 0, y: 0.27, len: T, rot: 0, dot: true }, { x: 0, y: -0.27, len: T, rot: 0, dot: true }];
    default:
      return [];
  }
}
/** Text the glyph font can draw (numbers and math signs). */
export const isGlyphText = (s: string) => /^[0-9+\-−×÷x/]+$/.test(s);

class GlyphWriter {
  mesh: THREE.InstancedMesh;
  n = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private qz = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private c = new THREE.Color();
  private tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -LABEL_TILT);
  private right = new THREE.Vector3(1, 0, 0);
  private up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.tilt);
  private normal = new THREE.Vector3(0, 0, 1).applyQuaternion(this.tilt);
  private zAxis = new THREE.Vector3(0, 0, 1);

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_GLYPHS);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  }
  begin() {
    this.n = 0;
  }
  /** Writes `text` centred on (x, y, z), `size` = glyph height, with a dark outline. */
  text(text: string, x: number, y: number, z: number, size: number, color: number, outline = 0x10182e) {
    const adv = (W + 0.2) * size;
    const start = -((text.length - 1) * adv) / 2;
    for (let i = 0; i < text.length; i++) {
      const segs = glyphSegs(text[i]);
      for (const pass of [0, 1]) {
        const grow = pass === 0 ? 0.13 : 0;
        this.c.setHex(pass === 0 ? outline : color);
        for (const sg of segs) {
          if (this.n >= MAX_GLYPHS) return;
          const lx = start + i * adv + sg.x * size;
          const ly = sg.y * size;
          this.p
            .set(x, y, z)
            .addScaledVector(this.right, lx)
            .addScaledVector(this.up, ly)
            .addScaledVector(this.normal, pass === 0 ? -0.015 : 0.015);
          this.qz.setFromAxisAngle(this.zAxis, sg.rot);
          this.q.copy(this.tilt).multiply(this.qz);
          const len = sg.dot ? T * size + grow * size : (sg.len + grow) * size;
          this.sc.set(len, (T + grow) * size, 0.03 * size);
          this.m.compose(this.p, this.q, this.sc);
          this.mesh.setMatrixAt(this.n, this.m);
          this.mesh.setColorAt(this.n, this.c);
          this.n++;
        }
      }
    }
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/* Chibi soldiers (one InstancedMesh per body part per team)            */
/* ------------------------------------------------------------------ */

type Part = { mesh: THREE.InstancedMesh; local: THREE.Vector3; swing: number };

class Troopers {
  parts: Part[] = [];
  n = 0;
  private base = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private out = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene, max: number, colors: { uniform: number; helmet: number; skin: number; boots: number }) {
    const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    const box = (w: number, h: number, d: number, top: boolean) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (top) g.translate(0, -h / 2, 0); // pivot at the top (hip / shoulder)
      return g;
    };
    const helmetGeo = new THREE.SphereGeometry(0.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const gunGeo = new THREE.BoxGeometry(0.07, 0.08, 0.42);
    gunGeo.translate(0, 0, -0.2);
    const defs: [THREE.BufferGeometry, number, [number, number, number], number][] = [
      [box(0.14, 0.32, 0.15, true), colors.boots, [-0.1, 0.33, 0], 1], // left leg
      [box(0.14, 0.32, 0.15, true), colors.boots, [0.1, 0.33, 0], -1], // right leg
      [new THREE.BoxGeometry(0.38, 0.34, 0.26), colors.uniform, [0, 0.5, 0], 0], // torso
      [box(0.11, 0.28, 0.11, true), colors.uniform, [-0.25, 0.64, 0], -0.8], // left arm
      [box(0.11, 0.28, 0.11, true), colors.uniform, [0.25, 0.64, 0], 0.25], // right arm (holds gun)
      [new THREE.SphereGeometry(0.18, 10, 8), colors.skin, [0, 0.84, 0], 0], // head
      [helmetGeo, colors.helmet, [0, 0.87, 0], 0], // helmet dome
      [gunGeo, 0x22252c, [0.17, 0.56, -0.05], 0], // rifle
    ];
    for (const [geo, color, pos, swing] of defs) {
      const mesh = new THREE.InstancedMesh(geo, mat(color), max);
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      this.parts.push({ mesh, local: new THREE.Vector3(...pos), swing });
    }
  }
  begin() {
    this.n = 0;
  }
  /** facing: 0 = toward −Z (up the road), π = toward the camera. */
  add(x: number, z: number, scale: number, facing: number, phase: number, y = 0) {
    const i = this.n++;
    if (i >= this.parts[0].mesh.instanceMatrix.count) return;
    const bob = Math.abs(Math.sin(phase)) * 0.06 * scale;
    this.q.setFromAxisAngle(this.up, facing);
    this.base.compose(this.p.set(x, y + bob, z), this.q, this.s.set(scale, scale, scale));
    const sw = Math.sin(phase);
    for (const part of this.parts) {
      this.local.makeRotationX(part.swing * sw * 0.75);
      this.local.setPosition(part.local);
      this.out.multiplyMatrices(this.base, this.local);
      part.mesh.setMatrixAt(i, this.out);
    }
  }
  end() {
    const n = Math.min(this.n, this.parts[0].mesh.instanceMatrix.count);
    for (const part of this.parts) {
      part.mesh.count = n;
      part.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

type GateObj = { group: THREE.Group; left: THREE.Mesh; right: THREE.Mesh; mats: THREE.MeshBasicMaterial[]; posts: THREE.MeshLambertMaterial[] };
type PickupObj = { group: THREE.Group; gem: THREE.Mesh; gun: THREE.Group; ring: THREE.Mesh; gunMat: THREE.MeshLambertMaterial; gemMat: THREE.MeshBasicMaterial };
export type Fx = { shake: number; sx: number; sy: number };

export class SquadScene {
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  private squad: Troopers;
  private foes: Troopers;
  private glyphs = new GlyphWriter();
  private barrels: THREE.InstancedMesh;
  private hoops: THREE.InstancedMesh;
  private bullets: THREE.InstancedMesh;
  private bulletMat: THREE.MeshBasicMaterial;
  private bursts: THREE.InstancedMesh;
  private dashes: THREE.InstancedMesh;
  private curbs: THREE.InstancedMesh;
  private gates: GateObj[] = [];
  private pickups: PickupObj[] = [];
  private bossBar: THREE.Group;
  private bossFill: THREE.Mesh;
  private badge: THREE.Mesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private dashCount = 0;

  constructor(aspect: number) {
    const sc = this.scene;
    sc.background = new THREE.Color(0x8fd8ff);
    sc.fog = new THREE.Fog(0x8fd8ff, 16, 30);
    this.camera = new THREE.PerspectiveCamera(52, aspect, 0.1, 80);
    this.camera.position.set(0, 6.4, 6.6);
    this.camera.lookAt(0, 0, -6);

    sc.add(new THREE.HemisphereLight(0xffffff, 0x6a7fa8, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-4, 10, 6);
    sc.add(sun);

    // Sea, deck, edge lines (static).
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshBasicMaterial({ color: 0x1da8e8 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -1.2, -20);
    sc.add(sea);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.5, 70), new THREE.MeshLambertMaterial({ color: 0x5a6680 }));
    deck.position.set(0, -0.25, -22);
    sc.add(deck);
    const side = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.9, 70), new THREE.MeshLambertMaterial({ color: 0xe9eef5 }));
    side.position.set(0, -0.75, -22);
    sc.add(side);
    for (const x of [-4.4, 4.4]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 70), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
      line.position.set(x, 0.01, -22);
      sc.add(line);
    }

    // Scrolling lane dashes and red/white curb blocks.
    this.dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.02, 1.1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 80);
    this.curbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.3, 1.2), new THREE.MeshLambertMaterial({ color: 0xffffff }), 140);
    this.curbs.setColorAt(0, new THREE.Color(1, 1, 1));
    for (const im of [this.dashes, this.curbs]) {
      im.frustumCulled = false;
      sc.add(im);
    }

    this.squad = new Troopers(sc, MAX_SQUAD, { uniform: 0x2c4270, helmet: 0x3b8cff, skin: 0xf1c7a0, boots: 0x1d2640 });
    this.foes = new Troopers(sc, MAX_FOES + 1, { uniform: 0x6e2a22, helmet: 0xe5483b, skin: 0xf1c7a0, boots: 0x3a1410 });

    // Barrels + hoops.
    this.barrels = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.62, 0.58, 1.3, 14), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), MAX_BARRELS);
    this.barrels.setColorAt(0, new THREE.Color(1, 1, 1));
    this.hoops = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.65, 0.65, 0.09, 14), new THREE.MeshLambertMaterial({ color: 0x9aa3b0 }), MAX_BARRELS * 2);
    for (const im of [this.barrels, this.hoops]) {
      im.frustumCulled = false;
      im.count = 0;
      sc.add(im);
    }

    // Bullets (bright tracers) and additive explosion puffs.
    this.bulletMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    this.bullets = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 0.55), this.bulletMat, MAX_BULLETS);
    this.bursts = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      MAX_BURSTS,
    );
    this.bursts.setColorAt(0, new THREE.Color(1, 1, 1));
    for (const im of [this.bullets, this.bursts]) {
      im.frustumCulled = false;
      im.count = 0;
      sc.add(im);
    }

    // Gate pool: two translucent glowing panels + chunky posts.
    for (let i = 0; i < GATE_POOL; i++) {
      const group = new THREE.Group();
      const mats = [0, 1].map(() => new THREE.MeshBasicMaterial({ color: 0x3fa9ff, transparent: true, opacity: 0.5, depthWrite: false }));
      const posts = [0, 1, 2].map(() => new THREE.MeshLambertMaterial({ color: 0x1f7bff }));
      const panelGeo = new THREE.BoxGeometry(4.45, 1.9, 0.1);
      const left = new THREE.Mesh(panelGeo, mats[0]);
      left.position.set(-2.32, 0.95, 0);
      const right = new THREE.Mesh(panelGeo, mats[1]);
      right.position.set(2.32, 0.95, 0);
      group.add(left, right);
      [-4.6, 0, 4.6].forEach((x, k) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 0.25), posts[k]);
        post.position.set(x, 1.1, 0);
        group.add(post);
      });
      group.visible = false;
      sc.add(group);
      this.gates.push({ group, left, right, mats, posts });
    }

    // Pickup pool: floating gun model or blue crystal over a glow ring.
    for (let i = 0; i < PICKUP_POOL; i++) {
      const group = new THREE.Group();
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xfff27a, transparent: true, opacity: 0.55, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.8, 24), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      const gemMat = new THREE.MeshBasicMaterial({ color: 0x5cc8ff });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.38), gemMat);
      const gunMat = new THREE.MeshLambertMaterial({ color: 0x7cff9e, emissive: 0x224422 });
      const gun = new THREE.Group();
      const parts: [number, number, number, number, number, number][] = [
        [1.1, 0.2, 0.2, 0, 0, 0], // barrel/body
        [0.35, 0.32, 0.18, -0.35, -0.2, 0], // grip
        [0.3, 0.14, 0.16, -0.62, 0.02, 0], // stock
        [0.2, 0.3, 0.14, 0.12, -0.22, 0], // magazine
      ];
      for (const [w, h, d, x, y, z] of parts) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gunMat);
        b.position.set(x, y, z);
        gun.add(b);
      }
      group.add(ring, gem, gun);
      group.visible = false;
      sc.add(group);
      this.pickups.push({ group, gem, gun, ring, gunMat, gemMat });
    }

    // Boss health bar.
    this.bossBar = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.BoxGeometry(4, 0.28, 0.05), new THREE.MeshBasicMaterial({ color: 0x2a0a0a }));
    this.bossFill = new THREE.Mesh(new THREE.BoxGeometry(4, 0.22, 0.06), new THREE.MeshBasicMaterial({ color: 0xff4b4b }));
    this.bossFill.geometry.translate(2, 0, 0);
    this.bossFill.position.x = -2;
    this.bossBar.add(bg, this.bossFill);
    this.bossBar.rotation.x = -LABEL_TILT;
    this.bossBar.visible = false;
    sc.add(this.bossBar);

    // Squad-count plate (digits drawn on top by the glyph writer).
    this.badge = new THREE.Mesh(new THREE.BoxGeometry(1, 0.62, 0.04), new THREE.MeshBasicMaterial({ color: 0x2f7bea }));
    this.badge.rotation.x = -LABEL_TILT;
    sc.add(this.badge);

    sc.add(this.glyphs.mesh);
    this.resize(aspect);
  }

  /** Camera distance from the squad, fitted so the whole bridge width is visible at any aspect. */
  private camDist = 9;

  resize(aspect: number) {
    const vfov = aspect < 1 ? 58 : 50;
    this.camera.fov = vfov;
    this.camera.aspect = aspect;
    // Half-width ~5.6 units (deck + curbs) must fit the horizontal field of view at the squad.
    const hHalf = Math.atan(Math.tan(((vfov / 2) * Math.PI) / 180) * aspect);
    this.camDist = Math.max(9, 5.6 / Math.tan(hHalf));
    const fog = this.scene.fog as THREE.Fog;
    fog.near = this.camDist + 8;
    fog.far = this.camDist + 26;
    this.camera.far = this.camDist + 40;
    this.camera.updateProjectionMatrix();
  }

  update(r: Run, fx: Fx) {
    const t = r.t;
    const sy = squadY(r);
    const Z = (y: number) => (y - sy) * S;
    const g = this.glyphs;
    g.begin();

    // Camera follows the squad a little and shakes on impacts.
    // Camera sits behind/above the squad at a 40° elevation, looking a little up the road.
    const cx = X3(r.squadX) * 0.3;
    const elev = 0.7;
    this.camera.position.set(cx + fx.sx * 0.02, Math.sin(elev) * this.camDist + fx.sy * 0.02, Math.cos(elev) * this.camDist - 1.5);
    this.camera.lookAt(cx * 0.7, 0, -5.5);

    // Road markings scroll toward the camera.
    const period = 2.4;
    const off = (r.scroll * S) % period;
    let d = 0;
    let c = 0;
    for (let k = -3; k < 20; k++) {
      const z = 4 - k * period + off;
      for (const x of [-1.4, 1.4]) {
        this.m.makeTranslation(x, 0.02, z);
        this.dashes.setMatrixAt(d++, this.m);
      }
      for (const x of [-4.95, 4.95]) {
        for (const half of [0, 1]) {
          this.m.makeTranslation(x, -0.1, z - half * 1.2);
          this.curbs.setMatrixAt(c, this.m);
          this.curbs.setColorAt(c, this.c.setHex(half ? 0xe53935 : 0xffffff));
          c++;
        }
      }
    }
    this.dashCount = d;
    this.dashes.count = d;
    this.curbs.count = c;
    this.dashes.instanceMatrix.needsUpdate = true;
    this.curbs.instanceMatrix.needsUpdate = true;
    if (this.curbs.instanceColor) this.curbs.instanceColor.needsUpdate = true;

    // Squad: chibi soldiers in formation, legs pumping.
    this.squad.begin();
    const offs = memberOffsets(r.squad, MAX_SQUAD);
    const phase = t * 14;
    for (let i = offs.length - 1; i >= 0; i--) {
      const o = offs[i];
      this.squad.add(X3(r.squadX + o.x * 1.3), o.y * S * 1.3, 1.1, 0, phase + i * 0.9);
    }
    this.squad.end();
    this.badge.position.set(X3(r.squadX), 1.75, 0.3);
    this.badge.scale.x = 0.7 + String(r.squad).length * 0.32;
    g.text(String(r.squad), X3(r.squadX), 1.75, 0.33, 0.42, 0xffffff, 0x1d4fa8);

    // Entities.
    this.foes.begin();
    let barrels = 0;
    let gateI = 0;
    let pickI = 0;
    let boss: Extract<Ent, { kind: 'boss' }> | undefined;
    for (const e of r.ents) {
      const base = e.y + e.h;
      const z = Z(base);
      const cxw = X3(e.x + e.w / 2);
      const hit = 'hitT' in e && t - e.hitT < 0.06;
      if (e.kind === 'enemy') {
        this.foes.add(cxw, z - 0.3, 1.1, Math.PI, t * 15 + e.id);
      } else if (e.kind === 'boss') {
        boss = e;
        this.foes.add(cxw, z - 1.2, 3.4, Math.PI, t * 6);
      } else if (e.kind === 'barrel' && barrels < MAX_BARRELS) {
        const k = e.w / 14;
        const squash = hit ? 1.08 : 1;
        this.m.compose(this.p.set(cxw, 0.65 * k, z - 0.7 * k), this.q.identity(), this.s.set(k * squash, k / squash, k * squash));
        this.barrels.setMatrixAt(barrels, this.m);
        this.barrels.setColorAt(barrels, this.c.setHex(hit ? 0xffe9c8 : 0xb9733a));
        for (const hy of [0.28, 1.0]) {
          this.m.compose(this.p.set(cxw, hy * k, z - 0.7 * k), this.q, this.s.set(k, k, k));
          this.hoops.setMatrixAt(barrels * 2 + (hy > 0.5 ? 1 : 0), this.m);
        }
        barrels++;
        g.text(String(e.hp), cxw, 0.75 * k, z - 0.05, 0.5 * k, 0xffffff, 0x3a1c06);
        if (e.reward.type === 'squad') g.text(`+${e.reward.n}`, cxw, 1.75 * k, z - 0.7 * k, 0.42 * k, 0x7cffb2, 0x0b3d24);
        else if (e.reward.type === 'weapon') {
          // A weapon crate shows a spinning preview gem above it.
          const pk = this.pickups[pickI++];
          if (pk) this.placePickup(pk, cxw, 1.9 * k, z - 0.7 * k, t, 'weapon', Math.min(WEAPONS.length - 1, r.weapon + 1), 0.7, false);
        }
      } else if (e.kind === 'gate' && gateI < GATE_POOL) {
        const go = this.gates[gateI++];
        go.group.visible = true;
        go.group.position.set(0, 0, z);
        [e.left, e.right].forEach((side, k) => {
          const good = side.op === 'x' || (side.op === '+' && side.v >= 0);
          go.mats[k].color.setHex(good ? 0x3fa9ff : 0xff4b4b);
          go.mats[k].opacity = e.used ? 0.15 : 0.5 + 0.08 * Math.sin(t * 6);
          const label = side.op === 'x' ? `×${side.v}` : side.op === '/' ? `÷${side.v}` : `${side.v >= 0 ? '+' : '−'}${Math.abs(side.v)}`;
          if (!e.used) g.text(label, k ? 2.32 : -2.32, 1.0, z + 0.12, 0.9, 0xffffff, good ? 0x0b3e86 : 0x7a1414);
        });
        const goodL = e.left.op === 'x' || (e.left.op === '+' && e.left.v >= 0);
        const goodR = e.right.op === 'x' || (e.right.op === '+' && e.right.v >= 0);
        go.posts[0].color.setHex(goodL ? 0x1f7bff : 0xd32f2f);
        go.posts[1].color.setHex(0xe9eef5);
        go.posts[2].color.setHex(goodR ? 0x1f7bff : 0xd32f2f);
      } else if (e.kind === 'pickup') {
        const pk = this.pickups[pickI++];
        if (pk) {
          const age = Math.min(1, (t - e.born) / 0.25);
          this.placePickup(pk, cxw, 0.9, z - 0.6, t, e.item.type, e.item.type === 'weapon' ? e.item.w : 0, age, true);
          if (e.item.type === 'squad') g.text(`+${e.item.n}`, cxw, 1.75, z - 0.6, 0.45, 0x7cffb2, 0x0b3d24);
        }
      }
    }
    this.foes.end();
    for (let i = gateI; i < GATE_POOL; i++) this.gates[i].group.visible = false;
    for (let i = pickI; i < PICKUP_POOL; i++) this.pickups[i].group.visible = false;
    this.barrels.count = barrels;
    this.hoops.count = barrels * 2;
    this.barrels.instanceMatrix.needsUpdate = true;
    this.hoops.instanceMatrix.needsUpdate = true;
    if (this.barrels.instanceColor) this.barrels.instanceColor.needsUpdate = true;

    // Boss health bar + HP.
    if (boss) {
      const bz = Z(boss.y + boss.h) - 1.2;
      const bx = X3(boss.x + boss.w / 2);
      this.bossBar.visible = true;
      this.bossBar.position.set(bx, 4.4, bz);
      this.bossFill.scale.x = Math.max(0.001, boss.hp / boss.max);
      g.text(String(Math.max(0, Math.ceil(boss.hp))), bx, 5.0, bz, 0.5, 0xffffff, 0x2a0a0a);
    } else this.bossBar.visible = false;

    // Bullets.
    this.bulletMat.color.setStyle(WEAPONS[r.weapon].color);
    let b = 0;
    for (const bl of r.bullets) {
      if (b >= MAX_BULLETS) break;
      this.q.setFromAxisAngle(this.p.set(0, 1, 0), Math.atan2(-bl.vx, -bl.vy));
      this.m.compose(this.p.set(X3(bl.x), 0.55, Z(bl.y)), this.q, this.s.set(1, 1, 1));
      this.bullets.setMatrixAt(b++, this.m);
    }
    this.bullets.count = b;
    this.bullets.instanceMatrix.needsUpdate = true;

    // Explosion puffs (additive; fade by darkening the instance colour).
    let n = 0;
    for (const bu of r.bursts) {
      if (n >= MAX_BURSTS) break;
      const age = (t - bu.t) / 0.45;
      const rad = bu.r * S * (0.35 + age);
      this.m.compose(this.p.set(X3(bu.x), 0.6, Z(bu.y)), this.q.identity(), this.s.set(rad, rad * 0.8, rad));
      this.bursts.setMatrixAt(n, this.m);
      this.bursts.setColorAt(n, this.c.setStyle(bu.color).multiplyScalar(Math.max(0, 1 - age) * 0.9));
      n++;
    }
    this.bursts.count = n;
    this.bursts.instanceMatrix.needsUpdate = true;
    if (this.bursts.instanceColor) this.bursts.instanceColor.needsUpdate = true;

    // Numeric floaters (+8, ×2, −3 …) rise and shrink away.
    for (const f of r.floaters) {
      if (!isGlyphText(f.text)) continue;
      const k = (t - f.t) / 0.9;
      const pop = f.big ? 1 + Math.max(0, 1 - k * 6) * 0.6 : 1;
      const size = (f.big ? 0.75 : 0.5) * pop * (1 - k * 0.5);
      const col = new THREE.Color(f.color).getHex();
      g.text(f.text, X3(f.x), 2.2 + k * 2.2, Z(f.y), size, col);
    }

    g.end();
  }

  private placePickup(pk: PickupObj, x: number, y: number, z: number, t: number, type: 'weapon' | 'squad', tier: number, scale: number, ring: boolean) {
    pk.group.visible = true;
    pk.group.position.set(x, 0, z);
    pk.group.scale.setScalar(Math.max(0.01, scale));
    const bob = Math.sin(t * 5) * 0.12;
    pk.gun.visible = type === 'weapon';
    pk.gem.visible = type === 'squad';
    pk.ring.visible = ring;
    pk.gun.position.y = y + bob;
    pk.gun.rotation.y = t * 2.4;
    pk.gem.position.y = y + bob;
    pk.gem.rotation.y = t * 3;
    const glow = ['#FFE066', '#7CFF9E', '#FFB347', '#5CE1FF', '#FF6AD5'][tier] ?? '#FFE066';
    pk.gunMat.color.setStyle(glow);
    pk.gunMat.emissive.setStyle(glow).multiplyScalar(0.35);
  }

  /** Visible lane-dash count (handy for debugging). */
  get debugCounts() {
    return { dashes: this.dashCount };
  }

  dispose() {
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
  }
}
