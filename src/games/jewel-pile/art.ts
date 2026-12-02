/**
 * Jewel Pile Match — procedural large pixel-art figures (original art, pure TS; also used by verify).
 *
 * Each figure is painted with simple vector shapes onto a cell grid using "materials" (red, green, …).
 * A finishing pass then gives every material region 3 shades (light toward the top-left, dark toward
 * the bottom-right, mid in between) and wraps the whole silhouette in a dark ink outline.
 * Final colour keys are `${material}${0|1|2}` (0 = light, 1 = mid, 2 = dark) or 'ink'.
 */

export const MATERIALS: Record<string, [string, string, string]> = {
  red: ['#FF9C9C', '#F0596A', '#B8344E'],
  orange: ['#FFC88A', '#FF9F48', '#D26A26'],
  yellow: ['#FFF1A8', '#FFD657', '#D9A62A'],
  lime: ['#E4F8A6', '#B7E35E', '#80AE33'],
  green: ['#AEEB98', '#5FC774', '#2F8A52'],
  teal: ['#A4F0E2', '#45C9B8', '#22898A'],
  blue: ['#AFD2FF', '#5893F0', '#3058B4'],
  purple: ['#DDBEFF', '#A97BEE', '#6E48B3'],
  pink: ['#FFCDE4', '#FF8DBD', '#D2558E'],
  brown: ['#DDAE85', '#AC7449', '#70462B'],
  cream: ['#FFF6E6', '#F8DDB9', '#D8AF86'],
  gray: ['#F0F3F8', '#BEC6D3', '#838C9E'],
  slate: ['#97A0C2', '#646D98', '#434A6E'],
  white: ['#FFFFFF', '#EEF2FA', '#D2D9E6'],
};

export const INK = 'ink';
export const INK_HEX = '#2B2340';

const MAT_NAMES: Record<string, string> = {
  red: 'red',
  orange: 'orange',
  yellow: 'yellow',
  lime: 'lime',
  green: 'green',
  teal: 'teal',
  blue: 'blue',
  purple: 'purple',
  pink: 'pink',
  brown: 'brown',
  cream: 'cream',
  gray: 'grey',
  slate: 'slate',
  white: 'white',
};

export const ART_PALETTE: Record<string, string> = { [INK]: INK_HEX };
export const ART_COLOR_NAMES: Record<string, string> = { [INK]: 'Ink' };
for (const [m, shades] of Object.entries(MATERIALS)) {
  shades.forEach((hex, i) => {
    ART_PALETTE[`${m}${i}`] = hex;
    const n = MAT_NAMES[m];
    ART_COLOR_NAMES[`${m}${i}`] = i === 0 ? `Light ${n}` : i === 1 ? n[0].toUpperCase() + n.slice(1) : `Dark ${n}`;
  });
}

/* ------------------------------------------------------------------ */
/* Shape predicates (evaluated at cell centres x+0.5, y+0.5)           */
/* ------------------------------------------------------------------ */

type P = (x: number, y: number) => boolean;
const ell = (cx: number, cy: number, rx: number, ry: number): P => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const circ = (cx: number, cy: number, r: number) => ell(cx, cy, r, r);
const rect = (x0: number, y0: number, x1: number, y1: number): P => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const cell = (ix: number, iy: number): P => (x, y) => Math.floor(x) === ix && Math.floor(y) === iy;
const plus = (ix: number, iy: number): P => (x, y) => Math.abs(Math.floor(x) - ix) + Math.abs(Math.floor(y) - iy) <= 1;
const and = (...ps: P[]): P => (x, y) => ps.every((p) => p(x, y));
const or = (...ps: P[]): P => (x, y) => ps.some((p) => p(x, y));
const not = (p: P): P => (x, y) => !p(x, y);
function poly(...pts: number[]): P {
  return (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
      const xi = pts[i];
      const yi = pts[i + 1];
      const xj = pts[j];
      const yj = pts[j + 1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
}
function seg(x0: number, y0: number, x1: number, y1: number, r: number): P {
  return (x, y) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L));
    return Math.hypot(x - (x0 + t * dx), y - (y0 + t * dy)) <= r;
  };
}
function star(cx: number, cy: number, R: number, r: number, n = 5, rot = -Math.PI / 2): P {
  const pts: number[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n;
    const rr = i % 2 ? r : R;
    pts.push(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
  }
  return poly(...pts);
}
const mirror = (p: P, w: number): P => (x, y) => p(w - x, y);

/* ------------------------------------------------------------------ */
/* Canvas                                                              */
/* ------------------------------------------------------------------ */

class Art {
  mat: (string | null)[];
  shade: number[]; // -1 auto, else forced 0..2; 9 = ink
  constructor(
    public w: number,
    public h: number,
  ) {
    this.mat = new Array(w * h).fill(null);
    this.shade = new Array(w * h).fill(-1);
  }
  /** Paint material `m` (or 'ink' / null to erase) where `p` holds. `s` forces a shade (flat). */
  paint(p: P, m: string | null, s = -1) {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (!p(x + 0.5, y + 0.5)) continue;
        const i = y * this.w + x;
        this.mat[i] = m;
        this.shade[i] = m === INK ? 9 : s;
      }
    }
    return this;
  }
  /** Shade + outline → final colour keys (null = empty). */
  finish(): (string | null)[] {
    const { w, h, mat } = this;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? null : mat[y * w + x]);
    const run = (x: number, y: number, dx: number, dy: number) => {
      const m = at(x, y);
      let k = 1;
      while (at(x + dx * k, y + dy * k) === m) k++;
      return k;
    };
    const out: (string | null)[] = new Array(w * h).fill(null);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const m = mat[i];
        if (m === null) continue;
        if (m === INK) {
          out[i] = INK;
          continue;
        }
        let s = this.shade[i];
        if (s < 0) {
          const a = Math.min(run(x, y, 0, -1), run(x, y, -1, 0));
          const b = Math.min(run(x, y, 0, 1), run(x, y, 1, 0));
          const span = a + b - 1;
          const band = Math.max(1, Math.min(3, Math.round(span * 0.22)));
          if (span < 3) s = 1;
          else if (a <= band && a < b) s = 0;
          else if (b <= band && b < a) s = 2;
          else s = 1;
        }
        out[i] = `${m}${s}`;
      }
    }
    // Outer ink outline: every empty cell touching the figure (8-neighbourhood).
    const filled = out.map((c) => c !== null);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (filled[y * w + x]) continue;
        let touch = false;
        for (let dy = -1; dy <= 1 && !touch; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < w && yy < h && filled[yy * w + xx]) {
              touch = true;
              break;
            }
          }
        }
        if (touch) out[y * w + x] = INK;
      }
    }
    return out;
  }
}

export type Figure = { w: number; h: number; cells: (string | null)[] };

/* ------------------------------------------------------------------ */
/* Figures                                                             */
/* ------------------------------------------------------------------ */

const FIGURES: Record<string, () => Art> = {
  ladybug() {
    const a = new Art(24, 24);
    a.paint(seg(10, 4, 7.5, 1.5, 0.45), INK).paint(seg(14, 4, 16.5, 1.5, 0.45), INK);
    for (const [x0, y0, x1, y1] of [
      [5, 10, 2, 8.5],
      [4.5, 14.5, 1.6, 14.5],
      [5, 19, 2.2, 21],
    ]) {
      a.paint(seg(x0, y0, x1, y1, 0.45), INK).paint(seg(24 - x0, y0, 24 - x1, y1, 0.45), INK);
    }
    a.paint(ell(12, 6.2, 5.6, 3.9), 'slate');
    a.paint(ell(12, 13.8, 8.6, 8), 'red');
    a.paint(seg(12, 6.5, 12, 21.6, 0.5), INK);
    for (const [x, y, r] of [
      [8.2, 10.6, 1.7],
      [15.8, 10.6, 1.7],
      [7.2, 15.8, 1.5],
      [16.8, 15.8, 1.5],
      [9.6, 19.4, 1.2],
      [14.4, 19.4, 1.2],
    ]) {
      a.paint(circ(x, y, r), INK);
    }
    a.paint(circ(9.8, 5.2, 0.95), 'white', 0).paint(circ(14.2, 5.2, 0.95), 'white', 0);
    a.paint(cell(7, 8), 'white', 0).paint(cell(6, 9), 'white', 0);
    return a;
  },

  strawberry() {
    const a = new Art(24, 26);
    a.paint(or(ell(12, 13, 9, 6.6), poly(3.4, 12.5, 20.6, 12.5, 14.5, 23, 9.5, 23), circ(12, 21.6, 2.4)), 'red');
    for (const [x, y] of [
      [8, 11],
      [12, 10],
      [16, 11],
      [6, 14],
      [10, 13],
      [14, 13],
      [18, 14],
      [8, 16],
      [12, 16],
      [16, 16],
      [10, 19],
      [14, 19],
      [12, 22],
    ]) {
      a.paint(cell(x, y), 'yellow', 0);
    }
    a.paint(or(ell(12, 6.4, 6.6, 2), ell(7.2, 7.6, 3, 1.5), ell(16.8, 7.6, 3, 1.5), ell(12, 8.2, 1.8, 2.2), poly(5, 6.5, 12, 3.6, 19, 6.5, 12, 8.5)), 'green');
    a.paint(rect(11.2, 1, 12.8, 4.6), 'brown');
    a.paint(cell(6, 11), 'white', 0).paint(cell(6, 12), 'white', 0);
    return a;
  },

  mushroom() {
    const a = new Art(26, 26);
    a.paint(ell(13, 23.6, 10.4, 1.4), 'green');
    a.paint(or(poly(9, 14, 17, 14, 18, 23, 8, 23), ell(13, 23, 5, 1.4)), 'cream');
    a.paint(and(ell(13, 11, 11, 8.4), (_x, y) => y <= 15.6), 'red');
    a.paint(ell(13, 15.3, 9.6, 1.2), 'cream', 2);
    for (const [x, y, r] of [
      [8, 8, 2.1],
      [17, 6, 1.9],
      [13, 11, 1.6],
      [20, 11.2, 1.4],
      [5.6, 12.4, 1.2],
      [11, 4.5, 1],
    ]) {
      a.paint(circ(x, y, r), 'white');
    }
    a.paint(ell(13, 20.2, 2, 2.7), 'brown').paint(cell(14, 20), 'yellow', 1);
    a.paint(circ(10, 17.6, 1), 'blue', 0).paint(circ(16, 17.6, 1), 'blue', 0);
    return a;
  },

  cat() {
    const a = new Art(28, 26);
    const W = 28;
    a.paint(or(poly(3.6, 12, 5, 2.2, 11.5, 8), mirror(poly(3.6, 12, 5, 2.2, 11.5, 8), W)), 'orange');
    a.paint(ell(14, 15, 11, 8.6), 'orange');
    a.paint(or(poly(5.6, 9.6, 6.1, 4.6, 9.8, 7.8), mirror(poly(5.6, 9.6, 6.1, 4.6, 9.8, 7.8), W)), 'pink');
    a.paint(or(seg(14, 7, 14, 10, 0.5), seg(11, 7.6, 11.5, 9.6, 0.45), seg(17, 7.6, 16.5, 9.6, 0.45)), 'orange', 2);
    a.paint(ell(14, 19.2, 5.2, 3.4), 'cream');
    a.paint(ell(9, 14, 2.3, 2.5), 'green').paint(ell(19, 14, 2.3, 2.5), 'green');
    a.paint(ell(9, 14, 0.6, 1.9), INK).paint(ell(19, 14, 0.6, 1.9), INK);
    a.paint(cell(8, 12), 'white', 0).paint(cell(18, 12), 'white', 0);
    a.paint(poly(12.4, 16.8, 15.6, 16.8, 14, 18.6), 'pink');
    a.paint(or(seg(14, 18.4, 14, 19.6, 0.4), seg(14, 19.6, 12.2, 20.6, 0.4), seg(14, 19.6, 15.8, 20.6, 0.4)), INK);
    a.paint(or(circ(6.6, 19.2, 1.3), circ(21.4, 19.2, 1.3)), 'pink', 0);
    a.paint(or(seg(2.5, 16.8, 8, 17.8, 0.36), seg(2.5, 20.4, 8, 19.6, 0.36), seg(25.5, 16.8, 20, 17.8, 0.36), seg(25.5, 20.4, 20, 19.6, 0.36)), INK);
    return a;
  },

  owl() {
    const a = new Art(26, 28);
    a.paint(seg(1.5, 26, 24.5, 26, 0.6), 'brown', 2);
    a.paint(or(poly(4, 9, 6, 2.2, 9.5, 6), poly(22, 9, 20, 2.2, 16.5, 6)), 'brown');
    a.paint(ell(13, 15.6, 9, 10), 'brown');
    a.paint(ell(5.2, 17.6, 2.5, 6), 'brown', 2).paint(ell(20.8, 17.6, 2.5, 6), 'brown', 2);
    a.paint(ell(13, 19, 6, 6.4), 'cream');
    for (const [x, y] of [
      [10, 16],
      [13, 16],
      [16, 16],
      [11, 19],
      [14, 19],
      [10, 22],
      [13, 22],
      [16, 22],
    ]) {
      a.paint(or(cell(x, y), cell(x + 1, y + 1)), 'cream', 2);
    }
    a.paint(circ(9, 11, 3.7), 'white').paint(circ(17, 11, 3.7), 'white');
    a.paint(circ(9, 11, 2.1), 'yellow').paint(circ(17, 11, 2.1), 'yellow');
    a.paint(circ(9, 11, 1.05), INK).paint(circ(17, 11, 1.05), INK);
    a.paint(cell(7, 9), 'white', 0).paint(cell(15, 9), 'white', 0);
    a.paint(poly(11.6, 13, 14.4, 13, 13, 16.2), 'orange');
    a.paint(ell(10, 25, 1.7, 0.9), 'orange').paint(ell(16, 25, 1.7, 0.9), 'orange');
    return a;
  },

  fish() {
    const a = new Art(32, 24);
    const body = ell(14, 12, 10, 7);
    a.paint(circ(3.4, 4.4, 1.6), 'blue', 0).paint(circ(6.2, 2.4, 0.9), 'blue', 0);
    a.paint(poly(11, 5.6, 15, 1.8, 18.5, 6), 'yellow').paint(poly(12, 17.6, 15, 21, 17.4, 17.4), 'yellow');
    a.paint(poly(22, 12, 30, 4.6, 28, 12, 30, 19.4), 'orange');
    a.paint(body, 'orange');
    a.paint(and(body, rect(10.2, 0, 12.6, 24)), 'white').paint(and(body, rect(17.2, 0, 19, 24)), 'white');
    a.paint(and(body, or(rect(9.6, 0, 10.2, 24), rect(12.6, 0, 13.2, 24))), INK);
    a.paint(and(poly(22, 12, 30, 4.6, 28, 12, 30, 19.4), rect(26.6, 0, 27.4, 24)), 'white');
    a.paint(circ(7.4, 10, 1.9), 'white').paint(circ(7.2, 10.2, 1.05), INK).paint(cell(6, 9), 'white', 0);
    a.paint(seg(4, 13.4, 5.6, 13.2, 0.4), INK);
    return a;
  },

  balloon() {
    const a = new Art(24, 30);
    const env = or(ell(12, 10, 9.5, 9), poly(4, 13, 20, 13, 14.6, 20.4, 9.4, 20.4));
    a.paint(ell(3.6, 24.6, 2.8, 1.5), 'white').paint(ell(20.4, 22, 2.8, 1.5), 'white');
    a.paint(env, 'red');
    a.paint(and(env, (x) => Math.floor((x - 2.5) / 3.2) % 2 === 1), 'yellow');
    a.paint(and(env, rect(0, 16.8, 24, 18.4)), 'blue');
    a.paint(seg(9.8, 20.4, 10.3, 23.6, 0.36), INK).paint(seg(14.2, 20.4, 13.7, 23.6, 0.36), INK);
    a.paint(rect(9.4, 23.4, 14.6, 27.5), 'brown');
    a.paint(rect(9, 23, 15, 24), 'brown', 2);
    return a;
  },

  cupcake() {
    const a = new Art(26, 28);
    a.paint(seg(13.4, 1.6, 15.6, 1.2, 0.42), 'green');
    a.paint(poly(6, 16, 20, 16, 18, 26, 8, 26), 'teal');
    a.paint(and(poly(6, 16, 20, 16, 18, 26, 8, 26), (x) => Math.floor(x) % 3 === 0), 'teal', 2);
    a.paint(or(ell(13, 14, 9, 3.5), ell(13, 10.5, 7, 3.4), ell(13, 7.4, 4.5, 2.8)), 'pink');
    a.paint(circ(13, 3.6, 2.2), 'red').paint(cell(12, 2), 'white', 0);
    const sprinkles: [number, number, string][] = [
      [8, 13, 'yellow'],
      [11, 12, 'blue'],
      [15, 13, 'green'],
      [18, 14, 'yellow'],
      [10, 9, 'green'],
      [14, 9, 'yellow'],
      [16, 10, 'blue'],
      [12, 6, 'blue'],
      [6, 14, 'white'],
      [13, 15, 'white'],
    ];
    for (const [x, y, m] of sprinkles) a.paint(cell(x, y), m, 1);
    return a;
  },

  frog() {
    const a = new Art(30, 24);
    a.paint(ell(6, 21, 3.6, 1.6), 'green', 2).paint(ell(24, 21, 3.6, 1.6), 'green', 2);
    a.paint(or(ell(15, 14, 12, 7.5), circ(8.5, 7, 4), circ(21.5, 7, 4)), 'green');
    a.paint(ell(15, 18, 8, 3.2), 'lime');
    a.paint(circ(8.5, 7, 2.7), 'white').paint(circ(21.5, 7, 2.7), 'white');
    a.paint(ell(8.7, 7.3, 1.1, 1.5), INK).paint(ell(21.3, 7.3, 1.1, 1.5), INK);
    a.paint(cell(7, 5), 'white', 0).paint(cell(20, 5), 'white', 0);
    a.paint(or(seg(8, 14, 12, 16, 0.45), seg(12, 16, 18, 16, 0.45), seg(18, 16, 22, 14, 0.45)), INK);
    a.paint(circ(6, 14, 1.4), 'pink').paint(circ(24, 14, 1.4), 'pink');
    a.paint(cell(13, 11), INK).paint(cell(16, 11), INK);
    return a;
  },

  penguin() {
    const a = new Art(24, 30);
    a.paint(ell(9, 28, 2.4, 1), 'orange').paint(ell(15, 28, 2.4, 1), 'orange');
    a.paint(or(poly(3.4, 14, 5, 13, 4.2, 23, 2.4, 21), poly(20.6, 14, 19, 13, 19.8, 23, 21.6, 21)), 'slate');
    a.paint(ell(12, 16, 8.5, 12), 'slate');
    a.paint(or(ell(12, 18.6, 5.6, 8.4), ell(12, 9, 5.6, 4.2)), 'white');
    a.paint(and(ell(12, 16, 8.6, 12), rect(0, 12.8, 24, 14.4)), 'red');
    a.paint(poly(15, 14, 18, 14, 18.6, 19.4, 16, 18.6), 'red');
    a.paint(circ(10, 8.4, 0.95), INK).paint(circ(14, 8.4, 0.95), INK);
    a.paint(poly(10.8, 10.4, 13.2, 10.4, 12, 12.6), 'orange');
    a.paint(circ(8.2, 11, 0.8), 'pink', 0).paint(circ(15.8, 11, 0.8), 'pink', 0);
    return a;
  },

  rocket() {
    const a = new Art(24, 32);
    a.paint(plus(3, 5), 'yellow', 1).paint(plus(20, 9), 'yellow', 1).paint(plus(2, 17), 'yellow', 1);
    a.paint(poly(9.5, 28.2, 14.5, 28.2, 12, 30.6), 'orange').paint(poly(10.8, 28.2, 13.2, 28.2, 12, 29.8), 'yellow');
    a.paint(or(poly(6.5, 19, 2.5, 26, 6.5, 25), poly(17.5, 19, 21.5, 26, 17.5, 25)), 'red');
    const body = and(ell(12, 15, 6, 12.4), (_x, y) => y >= 3);
    a.paint(body, 'gray');
    a.paint(and(body, (_x, y) => y < 8.6), 'red');
    a.paint(and(body, rect(0, 19.6, 24, 21)), 'blue');
    a.paint(circ(12, 13, 3.2), 'slate').paint(circ(12, 13, 2.3), 'blue').paint(cell(11, 12), 'white', 0);
    a.paint(rect(11.2, 22, 12.8, 27), 'red');
    a.paint(poly(8.5, 26, 15.5, 26, 14.5, 28, 9.5, 28), 'slate');
    return a;
  },

  fox() {
    const a = new Art(30, 26);
    a.paint(or(poly(3, 1.6, 11, 8, 5, 12.5), poly(27, 1.6, 19, 8, 25, 12.5)), 'orange');
    a.paint(poly(3, 6.5, 15, 10.5, 27, 6.5, 25.5, 15, 15, 24.2, 4.5, 15), 'orange');
    a.paint(or(poly(4.6, 4.2, 8.6, 8, 5.6, 10), poly(25.4, 4.2, 21.4, 8, 24.4, 10)), 'brown', 2);
    a.paint(or(poly(5, 14, 12, 15, 15, 24.2, 9, 20), poly(25, 14, 18, 15, 15, 24.2, 21, 20)), 'white');
    a.paint(poly(13, 8.6, 17, 8.6, 15, 14), 'orange', 0);
    a.paint(ell(10.5, 12.2, 1.2, 1.7), INK).paint(ell(19.5, 12.2, 1.2, 1.7), INK);
    a.paint(cell(10, 11), 'white', 0).paint(cell(19, 11), 'white', 0);
    a.paint(ell(15, 22, 1.7, 1.2), INK);
    return a;
  },

  turtle() {
    const a = new Art(32, 24);
    a.paint(poly(5.6, 14.6, 1.8, 16.6, 6, 16.8), 'lime');
    a.paint(ell(9, 18.2, 2.2, 2.7), 'lime').paint(ell(21, 18.2, 2.2, 2.7), 'lime');
    a.paint(circ(27.4, 12.4, 3.3), 'lime');
    a.paint(cell(28, 11), INK).paint(seg(26.8, 14.2, 29.4, 13.8, 0.36), INK);
    a.paint(and(ell(16, 12, 11, 8), rect(0, 14.6, 32, 16.8)), 'brown');
    const shell = and(ell(16, 12, 10, 7.6), (_x, y) => y <= 15);
    a.paint(shell, 'green');
    a.paint(and(shell, or(circ(16, 10.6, 2.7), circ(10.6, 11.6, 2.2), circ(21.4, 11.6, 2.2), circ(12.6, 6.6, 1.5), circ(19.4, 6.6, 1.5))), 'teal');
    return a;
  },

  butterfly() {
    const a = new Art(32, 26);
    a.paint(seg(15.2, 3, 13, 1.3, 0.4), INK).paint(seg(16.8, 3, 19, 1.3, 0.4), INK);
    a.paint(ell(9, 9, 7.5, 6.5), 'purple').paint(ell(23, 9, 7.5, 6.5), 'purple');
    a.paint(ell(10.5, 18.5, 5.5, 5), 'pink').paint(ell(21.5, 18.5, 5.5, 5), 'pink');
    a.paint(circ(8, 8, 2.4), 'yellow').paint(circ(24, 8, 2.4), 'yellow');
    a.paint(circ(4.6, 12, 1.1), 'white').paint(circ(27.4, 12, 1.1), 'white');
    a.paint(circ(10, 19, 1.8), 'white').paint(circ(22, 19, 1.8), 'white');
    a.paint(ell(16, 14, 1.6, 9), 'slate').paint(circ(16, 4.6, 2), 'slate');
    return a;
  },

  lighthouse() {
    const a = new Art(26, 32);
    a.paint(poly(16.5, 6, 24.5, 3, 24.5, 9.4), 'yellow', 0).paint(poly(9.5, 6, 1.5, 3, 1.5, 9.4), 'yellow', 0);
    a.paint(ell(4, 30, 3, 0.9), 'blue').paint(ell(22, 30, 3, 0.9), 'blue');
    a.paint(ell(13, 28.4, 10, 2.5), 'gray');
    const tower = poly(9, 9, 17, 9, 18.5, 27, 7.5, 27);
    a.paint(tower, 'white');
    a.paint(and(tower, (_x, y) => (y > 12 && y < 15) || (y > 18 && y < 21) || (y > 24 && y < 27)), 'red');
    a.paint(rect(12, 23.5, 14, 27), 'brown');
    a.paint(rect(9.5, 5, 16.5, 9), 'yellow');
    a.paint(poly(8, 5.2, 18, 5.2, 13, 1.5), 'red');
    a.paint(rect(8, 8.6, 18, 9.6), 'slate');
    return a;
  },

  shield() {
    const a = new Art(28, 31);
    a.paint(poly(7, 7.4, 7, 2, 10.5, 4.6, 14, 1.2, 17.5, 4.6, 21, 2, 21, 7.4), 'yellow');
    a.paint(circ(14, 4.8, 1), 'red').paint(circ(9.6, 5.6, 0.8), 'blue').paint(circ(18.4, 5.6, 0.8), 'blue');
    a.paint(poly(3, 7.5, 25, 7.5, 25, 18, 14, 29, 3, 18), 'yellow');
    const inner = poly(5, 9.5, 23, 9.5, 23, 17.4, 14, 26.4, 5, 17.4);
    a.paint(inner, 'blue');
    a.paint(and(inner, or(rect(0, 14, 28, 17), rect(12.5, 0, 15.5, 31))), 'white');
    a.paint(star(14, 15.6, 3.6, 1.6), 'yellow');
    return a;
  },

  robot() {
    const a = new Art(28, 30);
    a.paint(seg(14, 4, 14, 2.4, 0.45), 'slate').paint(circ(14, 1.9, 1.1), 'red');
    a.paint(rect(4.5, 7, 6, 10), 'red').paint(rect(22, 7, 23.5, 10), 'red');
    a.paint(rect(6, 4, 22, 13), 'gray');
    a.paint(rect(9, 7, 12, 10), 'blue').paint(rect(16, 7, 19, 10), 'blue');
    a.paint(cell(9, 7), 'white', 0).paint(cell(16, 7), 'white', 0);
    a.paint(and(rect(10, 11, 18, 12), (x) => Math.floor(x) % 2 === 0), INK);
    a.paint(rect(12, 13.5, 16, 15), 'slate');
    a.paint(rect(1.5, 16, 4, 23), 'gray').paint(rect(24, 16, 26.5, 23), 'gray');
    a.paint(circ(2.8, 24.4, 1.4), 'slate').paint(circ(25.2, 24.4, 1.4), 'slate');
    a.paint(rect(5, 15, 23, 26), 'teal');
    a.paint(rect(9, 18, 19, 23), 'slate');
    a.paint(circ(11, 20.5, 1), 'red').paint(circ(14, 20.5, 1), 'yellow').paint(circ(17, 20.5, 1), 'green');
    a.paint(rect(8, 26.5, 11.5, 28), 'slate').paint(rect(16.5, 26.5, 20, 28), 'slate');
    return a;
  },

  sailboat() {
    const a = new Art(32, 28);
    a.paint(circ(5, 5, 3), 'yellow');
    a.paint(or(seg(23, 6, 24.5, 7, 0.36), seg(24.5, 7, 26, 6, 0.36)), INK);
    const sea = and(ell(16, 24, 15, 3.2), (_x, y) => y >= 21);
    a.paint(sea, 'blue');
    a.paint(and(sea, (x, y) => y < 22.4 && Math.floor(x) % 4 === 1), 'white', 0);
    a.paint(rect(15.2, 3, 15.8, 18), 'brown', 2);
    a.paint(poly(16, 1.5, 16, 4, 19.6, 2.7), 'red');
    a.paint(poly(16.6, 4.2, 16.6, 17, 26, 17), 'white');
    a.paint(poly(14.5, 6.2, 14.5, 17, 7, 17), 'cream');
    const hull = poly(5, 18, 27, 18, 23, 23, 9, 23);
    a.paint(hull, 'brown');
    a.paint(and(hull, rect(0, 19, 32, 20)), 'red');
    return a;
  },

  planet() {
    const a = new Art(30, 30);
    a.paint(plus(3, 4), 'yellow', 1).paint(plus(26, 25), 'yellow', 1).paint(cell(25, 3), 'yellow', 0).paint(cell(4, 26), 'yellow', 0);
    const ringBack = and(ell(15, 15, 13.5, 4), not(ell(15, 15, 10.2, 2.2)), (_x, y) => y < 15);
    a.paint(ringBack, 'orange');
    a.paint(circ(15, 15, 9), 'teal');
    a.paint(and(circ(15, 15, 9), or(rect(0, 10, 30, 11.6), rect(0, 17.4, 30, 18.8))), 'blue');
    a.paint(and(circ(15, 15, 9), or(ell(11, 13.4, 2.6, 1.2), ell(18, 20.4, 2, 1))), 'white', 0);
    const ringFront = and(ell(15, 15, 13.5, 4), not(ell(15, 15, 10.2, 2.2)), (_x, y) => y >= 15);
    a.paint(ringFront, 'orange');
    a.paint(circ(24.5, 7, 2), 'pink');
    return a;
  },

  whale() {
    const a = new Art(32, 26);
    a.paint(or(seg(9, 4.6, 9, 2.2, 0.45), seg(9, 2.6, 6.8, 1.2, 0.4), seg(9, 2.6, 11.2, 1.2, 0.4)), 'blue', 0);
    a.paint(poly(24, 12, 30.5, 6, 29, 12.5, 30.5, 18), 'blue');
    const body = or(ell(13, 13, 11.5, 7.5), ell(22, 13.5, 4, 3));
    a.paint(body, 'blue');
    a.paint(and(body, (_x, y) => y > 14.6), 'cream');
    a.paint(and(body, (x, y) => y > 15.4 && Math.floor(x) % 2 === 0 && x < 18), 'cream', 2);
    a.paint(poly(13, 16, 17.5, 16, 14.5, 21), 'blue', 2);
    a.paint(circ(7, 11, 1.1), INK).paint(cell(6, 10), 'white', 0);
    a.paint(circ(5.4, 14, 1.1), 'pink', 0);
    a.paint(seg(3, 14.6, 8, 15.2, 0.38), INK);
    return a;
  },
};

export const FIGURE_IDS = Object.keys(FIGURES);

const cache = new Map<string, Figure>();
export function figure(id: string): Figure {
  const hit = cache.get(id);
  if (hit) return hit;
  const make = FIGURES[id];
  if (!make) throw new Error(`unknown figure ${id}`);
  const a = make();
  const f = { w: a.w, h: a.h, cells: a.finish() };
  cache.set(id, f);
  return f;
}
