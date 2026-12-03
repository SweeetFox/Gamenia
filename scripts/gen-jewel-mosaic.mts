// Generates src/games/jewel-pile/levels.ts — the Jewel Mosaic (`jmosaic`) artworks — as static,
// JSON-like level data. Run with: npx --yes tsx scripts/gen-jewel-mosaic.mts
//
// Each illustration is painted with simple vector shapes in "design units", mapped onto a square grid
// (32–40 cells). A finishing pass gives every material region 3 shades (light toward the top-left, dark
// toward the bottom-right) and wraps the silhouette in a 1-cell ink outline. All art is original.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MATERIALS: Record<string, [string, string, string]> = {
  red: ['#FF8E9C', '#F04E64', '#B52B47'],
  orange: ['#FFC27E', '#FF9A3D', '#D0651F'],
  yellow: ['#FFF0A0', '#FFD447', '#D9A21E'],
  lime: ['#E2F7A0', '#B4E254', '#7CAB2C'],
  green: ['#A6EA90', '#55C26B', '#2A8550'],
  teal: ['#9FEFE0', '#3CC8B4', '#1E8786'],
  sky: ['#BFE6FF', '#6CC2F5', '#3489C4'],
  blue: ['#A9CBFF', '#4F8BF0', '#2D55B0'],
  purple: ['#DABBFF', '#A576EE', '#6B45B0'],
  pink: ['#FFC9E1', '#FF86B9', '#D14E8B'],
  brown: ['#DBA77C', '#A86E43', '#6C4329'],
  cream: ['#FFF7E8', '#F8DCB6', '#D6AB80'],
  gray: ['#F1F4F9', '#BCC5D3', '#7F889C'],
  slate: ['#9AA3C6', '#636C98', '#414870'],
  white: ['#FFFFFF', '#EDF1F9', '#CDD5E3'],
};
const MAT_NAMES: Record<string, string> = {
  red: 'Red', orange: 'Orange', yellow: 'Yellow', lime: 'Lime', green: 'Green', teal: 'Teal', sky: 'Sky', blue: 'Blue',
  purple: 'Purple', pink: 'Pink', brown: 'Brown', cream: 'Cream', gray: 'Grey', slate: 'Slate', white: 'White',
};
const INK = 'ink';
const INK_HEX = '#2E2440';

type P = (x: number, y: number) => boolean;
const ell = (cx: number, cy: number, rx: number, ry: number): P => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const rell = (cx: number, cy: number, rx: number, ry: number, deg: number): P => {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const u = dx * c + dy * s;
    const v = -dx * s + dy * c;
    return (u / rx) ** 2 + (v / ry) ** 2 <= 1;
  };
};
const circ = (cx: number, cy: number, r: number) => ell(cx, cy, r, r);
const dot = (x: number, y: number, r = 0.75) => circ(x + 0.5, y + 0.5, r);
const rect = (x0: number, y0: number, x1: number, y1: number): P => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const and = (...ps: P[]): P => (x, y) => ps.every((p) => p(x, y));
const or = (...ps: P[]): P => (x, y) => ps.some((p) => p(x, y));
const not = (p: P): P => (x, y) => !p(x, y);
const mirror = (p: P, w: number): P => (x, y) => p(w - x, y);
function poly(...pts: number[]): P {
  return (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
      const xi = pts[i], yi = pts[i + 1], xj = pts[j], yj = pts[j + 1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
}
function seg(x0: number, y0: number, x1: number, y1: number, r: number): P {
  return (x, y) => {
    const dx = x1 - x0, dy = y1 - y0;
    const L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L));
    return Math.hypot(x - (x0 + t * dx), y - (y0 + t * dy)) <= r;
  };
}
const plus = (x: number, y: number, r = 1.4): P => or(seg(x - r, y, x + r, y, 0.62), seg(x, y - r, x, y + r, 0.62));

/** A square grid of `size` cells showing a design of `dw × dh` units, centred with a 1-cell margin. */
class Art {
  mat: (string | null)[];
  shade: number[];
  k: number;
  ox: number;
  oy: number;
  constructor(public size: number, dw: number, dh: number) {
    this.mat = new Array(size * size).fill(null);
    this.shade = new Array(size * size).fill(-1);
    this.k = (size - 2.4) / Math.max(dw, dh);
    this.ox = (size - dw * this.k) / 2;
    this.oy = (size - dh * this.k) / 2;
  }
  paint(p: P, m: string | null, s = -1) {
    for (let y = 0; y < this.size; y++)
      for (let x = 0; x < this.size; x++) {
        const u = (x + 0.5 - this.ox) / this.k;
        const v = (y + 0.5 - this.oy) / this.k;
        if (!p(u, v)) continue;
        const i = y * this.size + x;
        this.mat[i] = m;
        this.shade[i] = m === INK ? 9 : s;
      }
    return this;
  }
  finish(): (string | null)[] {
    const n = this.size;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= n || y >= n ? null : this.mat[y * n + x]);
    const run = (x: number, y: number, dx: number, dy: number) => {
      const m = at(x, y);
      let k = 1;
      while (at(x + dx * k, y + dy * k) === m) k++;
      return k;
    };
    const out: (string | null)[] = new Array(n * n).fill(null);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const m = this.mat[i];
        if (m === null) continue;
        if (m === INK) { out[i] = INK; continue; }
        let s = this.shade[i];
        if (s < 0) {
          const a = Math.min(run(x, y, 0, -1), run(x, y, -1, 0));
          const b = Math.min(run(x, y, 0, 1), run(x, y, 1, 0));
          const span = a + b - 1;
          const band = Math.max(1, Math.min(3, Math.round(span * 0.2)));
          if (span < 3) s = 1;
          else if (a <= band && a < b) s = 0;
          else if (b <= band && b < a) s = 2;
          else s = 1;
        }
        out[i] = `${m}${s}`;
      }
    const filled = out.map((c) => c !== null);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (filled[y * n + x]) continue;
        let touch = false;
        for (let dy = -1; dy <= 1 && !touch; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < n && yy < n && filled[yy * n + xx]) { touch = true; break; }
          }
        if (touch) out[y * n + x] = INK;
      }
    return out;
  }
}

/* ------------------------------------------------------------------ */
/* Illustrations                                                       */
/* ------------------------------------------------------------------ */

type Fig = { id: string; name: string; size: number; draw: () => Art };

const FIGS: Fig[] = [
  {
    id: 'strawberry', name: 'Sweet Strawberry', size: 32,
    draw() {
      const a = new Art(32, 24, 26);
      a.paint(or(ell(12, 13, 9, 6.6), poly(3.4, 12.5, 20.6, 12.5, 14.5, 23, 9.5, 23), circ(12, 21.6, 2.4)), 'red');
      for (const [x, y] of [[8, 11], [12, 10], [16, 11], [5.6, 14], [10, 13.4], [14, 13.4], [18.2, 14], [8, 16.4], [12, 16.6], [16, 16.4], [10, 19.4], [14, 19.4], [12, 22]])
        a.paint(dot(x, y, 0.62), 'yellow', 0);
      a.paint(or(ell(12, 6.4, 6.6, 2), ell(7.2, 7.6, 3, 1.5), ell(16.8, 7.6, 3, 1.5), ell(12, 8.2, 1.8, 2.2), poly(5, 6.5, 12, 3.6, 19, 6.5, 12, 8.5)), 'green');
      a.paint(rect(11.2, 1, 12.8, 4.6), 'brown');
      a.paint(ell(6.4, 12, 0.8, 1.4), 'white', 0);
      return a;
    },
  },
  {
    id: 'flower', name: 'Potted Flower', size: 32,
    draw() {
      const a = new Art(32, 30, 30);
      a.paint(plus(4, 5), 'yellow', 1).paint(plus(26, 8, 1.1), 'yellow', 1).paint(plus(25, 22, 1.1), 'yellow', 0);
      a.paint(seg(15, 12, 15, 24, 0.75), 'green');
      a.paint(rell(10.4, 18.4, 4, 1.7, 28), 'green').paint(rell(19.6, 16.4, 4, 1.7, -28), 'green');
      a.paint(seg(10.4, 18.4, 14.4, 20.4, 0.3), 'green', 2).paint(seg(19.6, 16.4, 15.6, 18.4, 0.3), 'green', 2);
      for (let i = 0; i < 8; i++) {
        const ang = (i * 45 * Math.PI) / 180;
        a.paint(rell(15 + Math.cos(ang) * 5, 10 + Math.sin(ang) * 5, 3.6, 2.1, i * 45), i % 2 ? 'purple' : 'pink');
      }
      a.paint(circ(15, 10, 3.1), 'yellow');
      for (const [x, y] of [[14, 9], [16, 10], [14.6, 11]]) a.paint(circ(x, y, 0.5), 'orange', 1);
      a.paint(poly(9.4, 24, 20.6, 24, 19.2, 29.6, 10.8, 29.6), 'orange');
      a.paint(rect(8.6, 22.6, 21.4, 24.6), 'orange', 2);
      a.paint(and(poly(9.4, 24, 20.6, 24, 19.2, 29.6, 10.8, 29.6), rect(0, 26.2, 30, 27.2)), 'cream', 1);
      return a;
    },
  },
  {
    id: 'sleeping-cat', name: 'Sleeping Cat', size: 40,
    draw() {
      const a = new Art(40, 38, 34);
      // moon + Zzz
      a.paint(and(circ(5, 5, 3.2), not(circ(6.8, 4, 2.8))), 'yellow');
      const Z = (x: number, y: number, s: number) => or(seg(x, y, x + s, y, 0.45), seg(x + s, y, x, y + s, 0.45), seg(x, y + s, x + s, y + s, 0.45));
      a.paint(Z(24, 3, 3.6), 'sky').paint(Z(29.6, 8.4, 2.6), 'sky').paint(Z(33.6, 12.6, 1.8), 'sky');
      // cushion
      a.paint(ell(19, 29.4, 17.4, 4.6), 'purple');
      a.paint(or(circ(2.6, 30.4, 1.2), circ(35.4, 30.4, 1.2)), 'yellow');
      // body + tail
      a.paint(ell(21, 23, 12.6, 7), 'orange');
      a.paint(and(ell(19.6, 24.6, 15, 8.4), not(ell(19.6, 24.6, 12.8, 6.4)), (_x, y) => y > 25.4), 'orange');
      a.paint(circ(5.4, 26.8, 1.6), 'white');
      for (const [x0, y0, x1, y1] of [[22, 16.6, 23, 20.4], [26, 16.8, 27, 20.6], [30, 18, 30.6, 21.6], [18.4, 17, 19.2, 20]]) a.paint(seg(x0, y0, x1, y1, 0.65), 'orange', 2);
      // head
      a.paint(or(poly(5.4, 17, 6, 10.2, 10.8, 14.2), poly(12.6, 13.6, 16.6, 10.6, 17.2, 16.8)), 'orange');
      a.paint(or(poly(6.6, 15, 7, 12, 9.4, 14.2), poly(13.8, 13.8, 15.8, 12.2, 16, 15.4)), 'pink');
      a.paint(circ(11, 19.2, 6.4), 'orange');
      a.paint(ell(11.2, 22.4, 3.4, 2.2), 'cream');
      a.paint(ell(15.4, 27, 2.8, 1.7), 'cream');
      a.paint(or(seg(6.6, 19.4, 8.4, 20.3, 0.42), seg(8.4, 20.3, 10, 19.4, 0.42), seg(12.4, 19.4, 14.2, 20.3, 0.42), seg(14.2, 20.3, 15.8, 19.4, 0.42)), INK);
      a.paint(poly(10.2, 21.2, 12.2, 21.2, 11.2, 22.4), 'pink');
      a.paint(or(circ(6.4, 22.2, 1), circ(16, 22.2, 1)), 'pink', 0);
      return a;
    },
  },
  {
    id: 'mushroom', name: 'Mushroom Cottage', size: 32,
    draw() {
      const a = new Art(32, 26, 26);
      a.paint(ell(13, 23.6, 10.4, 1.4), 'green');
      a.paint(or(poly(9, 14, 17, 14, 18, 23, 8, 23), ell(13, 23, 5, 1.4)), 'cream');
      a.paint(and(ell(13, 11, 11, 8.4), (_x, y) => y <= 15.6), 'red');
      a.paint(ell(13, 15.3, 9.6, 1.2), 'cream', 2);
      for (const [x, y, r] of [[8, 8, 2.1], [17, 6, 1.9], [13, 11, 1.6], [20, 11.2, 1.4], [5.6, 12.4, 1.2], [11, 4.5, 1]]) a.paint(circ(x, y, r), 'white');
      a.paint(ell(13, 20.2, 2, 2.7), 'brown').paint(circ(14, 20.4, 0.45), 'yellow', 1);
      a.paint(circ(10, 17.6, 1), 'sky', 0).paint(circ(16, 17.6, 1), 'sky', 0);
      return a;
    },
  },
  {
    id: 'balloon', name: 'Hot-Air Balloon', size: 36,
    draw() {
      const a = new Art(36, 26, 30);
      const env = or(ell(13, 10, 9.5, 9), poly(5, 13, 21, 13, 15.6, 20.4, 10.4, 20.4));
      a.paint(ell(3.4, 25, 2.8, 1.5), 'white').paint(ell(22.6, 22, 2.8, 1.5), 'white').paint(ell(21, 4, 2.2, 1.2), 'white');
      a.paint(env, 'red');
      a.paint(and(env, (x) => Math.floor((x - 3.5) / 3.2) % 2 === 1), 'yellow');
      a.paint(and(env, rect(0, 16.8, 26, 18.4)), 'sky');
      a.paint(seg(10.8, 20.4, 11.3, 23.6, 0.36), INK).paint(seg(15.2, 20.4, 14.7, 23.6, 0.36), INK);
      a.paint(rect(10.4, 23.4, 15.6, 27.5), 'brown');
      a.paint(rect(10, 23, 16, 24), 'brown', 2);
      return a;
    },
  },
  {
    id: 'penguin', name: 'Penguin Pal', size: 36,
    draw() {
      const a = new Art(36, 26, 30);
      a.paint(ell(10, 28, 2.4, 1), 'orange').paint(ell(16, 28, 2.4, 1), 'orange');
      a.paint(or(poly(4.4, 14, 6, 13, 5.2, 23, 3.4, 21), poly(21.6, 14, 20, 13, 20.8, 23, 22.6, 21)), 'slate');
      a.paint(ell(13, 16, 8.5, 12), 'slate');
      a.paint(or(ell(13, 18.6, 5.6, 8.4), ell(13, 9, 5.6, 4.2)), 'white');
      a.paint(and(ell(13, 16, 8.6, 12), rect(0, 12.8, 26, 14.4)), 'red');
      a.paint(poly(16, 14, 19, 14, 19.6, 19.4, 17, 18.6), 'red');
      a.paint(circ(11, 8.4, 0.95), INK).paint(circ(15, 8.4, 0.95), INK);
      a.paint(poly(11.8, 10.4, 14.2, 10.4, 13, 12.6), 'orange');
      a.paint(circ(9.2, 11, 0.8), 'pink', 0).paint(circ(16.8, 11, 0.8), 'pink', 0);
      a.paint(plus(23.6, 4, 1.3), 'sky', 0).paint(plus(2.6, 6, 1), 'sky', 0);
      return a;
    },
  },
  {
    id: 'owl', name: 'Night Owl', size: 40,
    draw() {
      const a = new Art(40, 26, 28);
      a.paint(seg(1.5, 26, 24.5, 26, 0.6), 'brown', 2);
      a.paint(or(poly(4, 9, 6, 2.2, 9.5, 6), poly(22, 9, 20, 2.2, 16.5, 6)), 'brown');
      a.paint(ell(13, 15.6, 9, 10), 'brown');
      a.paint(ell(5.2, 17.6, 2.5, 6), 'brown', 2).paint(ell(20.8, 17.6, 2.5, 6), 'brown', 2);
      a.paint(ell(13, 19, 6, 6.4), 'cream');
      for (const [x, y] of [[10, 16], [13, 16], [16, 16], [11.5, 19], [14.5, 19], [10, 22], [13, 22], [16, 22]])
        a.paint(seg(x - 0.6, y - 0.3, x + 0.5, y + 0.6, 0.35), 'cream', 2);
      a.paint(circ(9, 11, 3.7), 'white').paint(circ(17, 11, 3.7), 'white');
      a.paint(circ(9, 11, 2.1), 'yellow').paint(circ(17, 11, 2.1), 'yellow');
      a.paint(circ(9, 11, 1.05), INK).paint(circ(17, 11, 1.05), INK);
      a.paint(circ(8.1, 10.1, 0.45), 'white', 0).paint(circ(16.1, 10.1, 0.45), 'white', 0);
      a.paint(poly(11.6, 13, 14.4, 13, 13, 16.2), 'orange');
      a.paint(ell(10, 25, 1.7, 0.9), 'orange').paint(ell(16, 25, 1.7, 0.9), 'orange');
      return a;
    },
  },
  {
    id: 'rocket', name: 'Moon Rocket', size: 36,
    draw() {
      const a = new Art(36, 26, 32);
      a.paint(plus(4, 5.5), 'yellow', 1).paint(plus(21, 9.5), 'yellow', 1).paint(plus(3, 17.5), 'yellow', 1).paint(plus(22.5, 24, 1), 'yellow', 0);
      a.paint(poly(10.5, 28.2, 15.5, 28.2, 13, 30.6), 'orange').paint(poly(11.8, 28.2, 14.2, 28.2, 13, 29.8), 'yellow');
      a.paint(or(poly(7.5, 19, 3.5, 26, 7.5, 25), poly(18.5, 19, 22.5, 26, 18.5, 25)), 'red');
      const body = and(ell(13, 15, 6, 12.4), (_x, y) => y >= 3);
      a.paint(body, 'gray');
      a.paint(and(body, (_x, y) => y < 8.6), 'red');
      a.paint(and(body, rect(0, 19.6, 26, 21)), 'blue');
      a.paint(circ(13, 13, 3.2), 'slate').paint(circ(13, 13, 2.3), 'sky').paint(circ(12.2, 12.2, 0.55), 'white', 0);
      a.paint(rect(12.2, 22, 13.8, 27), 'red');
      a.paint(poly(9.5, 26, 16.5, 26, 15.5, 28, 10.5, 28), 'slate');
      return a;
    },
  },
  {
    id: 'whale', name: 'Happy Whale', size: 40,
    draw() {
      const a = new Art(40, 32, 26);
      a.paint(or(seg(9, 4.6, 9, 2.2, 0.45), seg(9, 2.6, 6.8, 1.2, 0.4), seg(9, 2.6, 11.2, 1.2, 0.4)), 'sky', 0);
      a.paint(poly(24, 12, 30.5, 6, 29, 12.5, 30.5, 18), 'blue');
      const body = or(ell(13, 13, 11.5, 7.5), ell(22, 13.5, 4, 3));
      a.paint(body, 'blue');
      a.paint(and(body, (_x, y) => y > 14.6), 'cream');
      a.paint(and(body, (x, y) => y > 15.4 && Math.floor(x) % 2 === 0 && x < 18), 'cream', 2);
      a.paint(poly(13, 16, 17.5, 16, 14.5, 21), 'blue', 2);
      a.paint(circ(7, 11, 1.1), INK).paint(circ(6.5, 10.5, 0.4), 'white', 0);
      a.paint(circ(5.4, 14, 1.1), 'pink', 0);
      a.paint(seg(3, 14.6, 8, 15.2, 0.38), INK);
      a.paint(ell(16, 24.4, 13, 1.2), 'teal');
      return a;
    },
  },
  {
    id: 'butterfly', name: 'Garden Butterfly', size: 40,
    draw() {
      const a = new Art(40, 32, 26);
      a.paint(seg(15.2, 3, 13, 1.3, 0.4), INK).paint(seg(16.8, 3, 19, 1.3, 0.4), INK);
      a.paint(ell(9, 9, 7.5, 6.5), 'purple').paint(ell(23, 9, 7.5, 6.5), 'purple');
      a.paint(ell(10.5, 18.5, 5.5, 5), 'pink').paint(ell(21.5, 18.5, 5.5, 5), 'pink');
      a.paint(circ(8, 8, 2.4), 'yellow').paint(circ(24, 8, 2.4), 'yellow');
      a.paint(circ(4.6, 12, 1.1), 'white').paint(circ(27.4, 12, 1.1), 'white');
      a.paint(circ(10, 19, 1.8), 'teal').paint(circ(22, 19, 1.8), 'teal');
      a.paint(ell(16, 14, 1.6, 9), 'slate').paint(circ(16, 4.6, 2), 'slate');
      return a;
    },
  },
];

/* ------------------------------------------------------------------ */
/* Emit                                                                */
/* ------------------------------------------------------------------ */

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const matOrder = [INK, ...Object.keys(MATERIALS)];
const keyRank = (k: string) => (k === INK ? 0 : 1 + Object.keys(MATERIALS).indexOf(k.slice(0, -1)) * 3 + Number(k.slice(-1)));
const hexOf = (k: string) => (k === INK ? INK_HEX : MATERIALS[k.slice(0, -1)][Number(k.slice(-1))]);
const nameOf = (k: string) => {
  if (k === INK) return 'Ink';
  const n = MAT_NAMES[k.slice(0, -1)];
  const s = Number(k.slice(-1));
  return s === 0 ? `Light ${n.toLowerCase()}` : s === 1 ? n : `Dark ${n.toLowerCase()}`;
};
void matOrder;

let out = `/**
 * Jewel Mosaic (\`jmosaic\`) — built-in artworks. GENERATED by scripts/gen-jewel-mosaic.mts; edit the
 * generator, not this file. Each level is plain JSON-like data:
 *   grid: one string per row; '.' = empty background, otherwise a palette index in base 36 ('0'–'9', 'A'–'Z').
 *   gemCounts[i] = number of cells using palette entry i.
 */

export type PaletteEntry = { key: string; hex: string; name: string; symbol: string };

export type MosaicLevel = {
  id: string;
  name: string;
  size: number;
  palette: PaletteEntry[];
  grid: string[] | number[][];
  gemCounts: number[];
};

export const LEVELS: MosaicLevel[] = [
`;
// Smaller artworks (fewer gems) come first.
const drawn = FIGS.map((f) => ({ f, cells: f.draw().finish() })).sort(
  (a, z) => a.cells.filter((c) => c !== null).length - z.cells.filter((c) => c !== null).length,
);
for (const { f, cells } of drawn) {
  const keys = [...new Set(cells.filter((c): c is string => c !== null))].sort((a, b) => keyRank(a) - keyRank(b));
  const idx = new Map(keys.map((k, i) => [k, i]));
  const rows: string[] = [];
  for (let y = 0; y < f.size; y++) {
    let r = '';
    for (let x = 0; x < f.size; x++) {
      const c = cells[y * f.size + x];
      r += c === null ? '.' : CHARS[idx.get(c)!];
    }
    rows.push(r);
  }
  const counts = keys.map((k) => cells.filter((c) => c === k).length);
  out += `  {\n    id: '${f.id}',\n    name: '${f.name}',\n    size: ${f.size},\n    palette: [\n`;
  keys.forEach((k, i) => {
    out += `      { key: '${k}', hex: '${hexOf(k)}', name: '${nameOf(k)}', symbol: '${i + 1}' },\n`;
  });
  out += `    ],\n    grid: [\n${rows.map((r) => `      '${r}',`).join('\n')}\n    ],\n    gemCounts: [${counts.join(', ')}],\n  },\n`;
  console.log(`${f.id.padEnd(14)} ${f.size}×${f.size} colours=${keys.length} cells=${counts.reduce((a, b) => a + b, 0)}`);
}
out += '];\n';
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'games', 'jewel-pile', 'levels.ts');
writeFileSync(target, out);
console.log('wrote', target);
