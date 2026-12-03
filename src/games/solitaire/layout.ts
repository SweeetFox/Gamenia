/**
 * Board geometry for Klondike: card size from the board width, per-card target positions,
 * fanned/compressed columns, and hit-testing in board coordinates. Pure (no RN imports).
 */
import { FOUND0, STOCK, WASTE, isFound, isTab, type Column, type State } from './logic';

export type Geo = {
  W: number;
  H: number;
  cw: number;
  ch: number;
  gap: number;
  left: number;
  topY: number;
  tabY: number;
  /** Horizontal offset between fanned waste cards (draw-3). */
  fan: number;
  dDown: number;
  dUp: number;
};

export type Slot = { x: number; y: number; z: number; up: boolean; buried: boolean };
export type Rect = { x: number; y: number; w: number; h: number };

export function makeGeo(W: number, H: number): Geo {
  const gap = Math.max(3, Math.round(W * 0.012));
  const mx = 6;
  let cw = Math.floor((W - 2 * mx - 6 * gap) / 7);
  let ch = Math.round(cw * 1.42);
  // Very short boards: keep two rows of cards plus some fan room.
  if (ch * 2.8 > H) {
    ch = Math.max(30, Math.floor(H / 2.8));
    cw = Math.floor(ch / 1.42);
  }
  const left = Math.round((W - (7 * cw + 6 * gap)) / 2);
  const topY = 4;
  return {
    W,
    H,
    cw,
    ch,
    gap,
    left,
    topY,
    tabY: topY + ch + Math.max(10, Math.round(ch * 0.2)),
    fan: Math.round(cw * 0.32),
    dDown: Math.max(5, Math.round(ch * 0.13)),
    dUp: Math.max(10, Math.round(ch * 0.29)),
  };
}

export const colX = (g: Geo, i: number) => g.left + i * (g.cw + g.gap);

/** Fan steps for one column, squeezed when the column would overflow the board. */
export function columnSteps(g: Geo, col: Column): { dd: number; du: number } {
  const up = col.cards.length - col.down;
  const need = col.down * g.dDown + Math.max(0, up - 1) * g.dUp;
  const room = g.H - g.tabY - g.ch - 4;
  if (need <= room || need <= 0) return { dd: g.dDown, du: g.dUp };
  const k = Math.max(0.12, room / need);
  return { dd: g.dDown * k, du: g.dUp * k };
}

export function tabCardY(g: Geo, col: Column, i: number, steps = columnSteps(g, col)): number {
  return g.tabY + Math.min(i, col.down) * steps.dd + Math.max(0, i - col.down) * steps.du;
}

/** x of waste card `i` (draw-3 fans the top three). */
export function wasteX(g: Geo, s: State, i: number): number {
  const base = colX(g, 1);
  if (s.draw === 1) return base;
  const len = s.waste.length;
  const first = Math.max(0, len - 3);
  return base + Math.max(0, i - first) * g.fan;
}

/** Target slot for every card id (array indexed by card 0..51). */
export function layoutCards(s: State, g: Geo): Slot[] {
  const out: Slot[] = new Array(52);
  const sx = colX(g, 0);
  s.stock.forEach((c, i) => {
    out[c] = { x: sx, y: g.topY, z: 10 + i, up: false, buried: i < s.stock.length - 4 };
  });
  s.waste.forEach((c, i) => {
    out[c] = { x: wasteX(g, s, i), y: g.topY, z: 100 + i, up: true, buried: i < s.waste.length - 4 };
  });
  s.found.forEach((f, fi) => {
    const x = colX(g, 3 + fi);
    f.forEach((c, i) => {
      out[c] = { x, y: g.topY, z: 200 + i, up: true, buried: i < f.length - 2 };
    });
  });
  s.tab.forEach((col, ci) => {
    const x = colX(g, ci);
    const steps = columnSteps(g, col);
    col.cards.forEach((c, i) => {
      out[c] = { x, y: tabCardY(g, col, i, steps), z: 300 + i, up: i >= col.down, buried: false };
    });
  });
  return out;
}

/** Column under x (with half-gap tolerance), or -1. */
export function colAt(g: Geo, x: number): number {
  const i = Math.floor((x - g.left + g.gap / 2) / (g.cw + g.gap));
  if (x < g.left - g.gap * 2 || x > colX(g, 6) + g.cw + g.gap * 2) return -1;
  return Math.max(0, Math.min(6, i));
}

export type Hit = { pile: number; index: number };

/** What is under a touch at board coords (x, y)? `index` is -1 for an empty pile. */
export function hitTest(s: State, g: Geo, x: number, y: number): Hit | null {
  const c = colAt(g, x);
  if (c < 0) return null;
  if (y >= g.tabY - g.gap) {
    const col = s.tab[c];
    if (!col.cards.length) return y <= g.tabY + g.ch ? { pile: c, index: -1 } : null;
    const steps = columnSteps(g, col);
    for (let i = col.cards.length - 1; i >= 0; i--) {
      const cy = tabCardY(g, col, i, steps);
      const bottom = cy + g.ch + (i === col.cards.length - 1 ? 14 : 0);
      if (y >= cy && y <= bottom) return { pile: c, index: i };
    }
    return null;
  }
  if (y < g.topY - 8 || y > g.topY + g.ch + 8) return null;
  if (c === 0) return { pile: STOCK, index: s.stock.length - 1 };
  if (c === 1 || c === 2) {
    if (!s.waste.length) return null;
    const top = s.waste.length - 1;
    const wx = wasteX(g, s, top);
    return x >= colX(g, 1) - g.gap && x <= wx + g.cw + g.gap ? { pile: WASTE, index: top } : null;
  }
  const f = s.found[c - 3];
  return { pile: FOUND0 + c - 3, index: f.length - 1 };
}

/** Pile a dragged card centred at (x, y) would land on (validity is checked by the caller), or -1. */
export function dropPile(g: Geo, x: number, y: number): number {
  const c = colAt(g, x);
  if (c < 0) return -1;
  if (y >= g.tabY - g.ch * 0.35) return c;
  if (c >= 3) return FOUND0 + c - 3;
  return -1;
}

/** Outline rectangle for highlighting a pile. */
export function pileRect(s: State, g: Geo, pile: number): Rect {
  if (isTab(pile)) {
    const col = s.tab[pile];
    const y = col.cards.length ? tabCardY(g, col, col.cards.length - 1) : g.tabY;
    const top = col.cards.length ? tabCardY(g, col, Math.min(col.down, col.cards.length - 1)) : g.tabY;
    return { x: colX(g, pile), y: top, w: g.cw, h: y - top + g.ch };
  }
  if (isFound(pile)) return { x: colX(g, 3 + pile - FOUND0), y: g.topY, w: g.cw, h: g.ch };
  if (pile === WASTE) {
    const i = Math.max(0, s.waste.length - 1);
    return { x: wasteX(g, s, i), y: g.topY, w: g.cw, h: g.ch };
  }
  return { x: colX(g, 0), y: g.topY, w: g.cw, h: g.ch };
}
