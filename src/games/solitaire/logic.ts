/**
 * Klondike Solitaire rules — pure and immutable (no React / RN imports; verify.ts runs this in Node).
 *
 * Pile codes: 0..6 tableau columns, 7..10 foundations, 11 waste, 12 stock.
 * States are never mutated: every move returns a new State that shares untouched piles.
 */
import { shuffledDeck } from './deal';

export type Card = number;
export type DrawMode = 1 | 3;

/** A tableau column: `cards` bottom → top; the first `down` cards are face-down. */
export type Column = { cards: Card[]; down: number };

export type State = {
  /** Top of the stock is the LAST element. */
  stock: Card[];
  /** Top of the waste is the LAST element. */
  waste: Card[];
  /** Four foundation slots (any suit may claim an empty slot with its Ace). */
  found: Card[][];
  tab: Column[];
  draw: DrawMode;
};

export type Move = { t: 'draw' } | { t: 'move'; from: number; to: number; n: number };

export const WASTE = 11;
export const STOCK = 12;
export const FOUND0 = 7;
export const isTab = (p: number) => p >= 0 && p < 7;
export const isFound = (p: number) => p >= FOUND0 && p < FOUND0 + 4;

export const suitOf = (c: Card) => Math.floor(c / 13);
export const rankOf = (c: Card) => (c % 13) + 1;
export const isRed = (c: Card) => {
  const s = suitOf(c);
  return s === 1 || s === 2;
};
export const SUIT_CHARS = ['♠', '♥', '♦', '♣'] as const;
export const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export const cardName = (c: Card) => `${RANK_LABELS[rankOf(c)]}${SUIT_CHARS[suitOf(c)]}`;

/* --------------------------------- dealing -------------------------------- */

/** Classic deal: rows dealt left→right, column i gets i+1 cards with only the top face-up. */
export function dealFromDeck(deck: Card[], draw: DrawMode): State {
  const cols: Card[][] = Array.from({ length: 7 }, () => []);
  let k = 0;
  for (let row = 0; row < 7; row++) {
    for (let c = row; c < 7; c++) cols[c].push(deck[k++]);
  }
  return {
    stock: deck.slice(k),
    waste: [],
    found: [[], [], [], []],
    tab: cols.map((cards, i) => ({ cards, down: i })),
    draw,
  };
}

export function newGame(seed: number, draw: DrawMode): State {
  return dealFromDeck(shuffledDeck(seed), draw);
}

/* ---------------------------------- rules --------------------------------- */

export const isWon = (s: State) => s.found.every((f) => f.length === 13);
export const allFaceUp = (s: State) => s.tab.every((c) => c.down === 0);
export const canDraw = (s: State) => s.stock.length > 0 || s.waste.length > 0;

/** Cards that would be lifted from pile `from` when taking `n` cards (null if not a legal pick-up). */
export function sourceCards(s: State, from: number, n: number): Card[] | null {
  if (n < 1) return null;
  if (isTab(from)) {
    const col = s.tab[from];
    if (n > col.cards.length - col.down) return null;
    const run = col.cards.slice(col.cards.length - n);
    return isValidRun(run) ? run : null;
  }
  if (from === WASTE) return n === 1 && s.waste.length ? [s.waste[s.waste.length - 1]] : null;
  if (isFound(from)) {
    const f = s.found[from - FOUND0];
    return n === 1 && f.length ? [f[f.length - 1]] : null;
  }
  return null;
}

/** Descending ranks in alternating colours. */
export function isValidRun(run: Card[]): boolean {
  for (let i = 1; i < run.length; i++) {
    if (rankOf(run[i]) !== rankOf(run[i - 1]) - 1 || isRed(run[i]) === isRed(run[i - 1])) return false;
  }
  return true;
}

/** Can `card` go on top of tableau column `col`? */
export function fitsTableau(col: Column, card: Card): boolean {
  if (!col.cards.length) return rankOf(card) === 13;
  const top = col.cards[col.cards.length - 1];
  return rankOf(top) === rankOf(card) + 1 && isRed(top) !== isRed(card);
}

/** Can `card` go on foundation pile `f`? */
export function fitsFoundation(f: Card[], card: Card): boolean {
  if (!f.length) return rankOf(card) === 1;
  const top = f[f.length - 1];
  return suitOf(top) === suitOf(card) && rankOf(card) === rankOf(top) + 1;
}

/** The foundation pile code `card` can go to (same-suit pile, or first empty slot for an Ace), else -1. */
export function foundationFor(s: State, card: Card): number {
  if (rankOf(card) === 1) {
    const i = s.found.findIndex((f) => f.length === 0);
    return i < 0 ? -1 : FOUND0 + i;
  }
  const i = s.found.findIndex((f) => fitsFoundation(f, card));
  return i < 0 ? -1 : FOUND0 + i;
}

export function canMove(s: State, from: number, to: number, n: number): boolean {
  if (from === to) return false;
  const cards = sourceCards(s, from, n);
  if (!cards) return false;
  if (isTab(to)) return fitsTableau(s.tab[to], cards[0]);
  if (isFound(to)) return !isFound(from) && n === 1 && fitsFoundation(s.found[to - FOUND0], cards[0]);
  return false;
}

function drawOnce(s: State): State | null {
  if (s.stock.length) {
    const k = Math.min(s.draw, s.stock.length);
    const taken = s.stock.slice(s.stock.length - k).reverse();
    return { ...s, stock: s.stock.slice(0, s.stock.length - k), waste: [...s.waste, ...taken] };
  }
  if (s.waste.length) return { ...s, stock: [...s.waste].reverse(), waste: [] };
  return null;
}

/** Applies a move, returning the new state, or null when the move is illegal. Never mutates `s`. */
export function applyMove(s: State, m: Move): State | null {
  if (m.t === 'draw') return drawOnce(s);
  const { from, to, n } = m;
  if (!canMove(s, from, to, n)) return null;
  const cards = sourceCards(s, from, n)!;
  const next: State = { ...s };
  // Remove from source.
  if (isTab(from)) {
    const col = s.tab[from];
    const rest = col.cards.slice(0, col.cards.length - n);
    // Auto-flip the newly uncovered card.
    const down = rest.length && col.down >= rest.length ? rest.length - 1 : Math.min(col.down, rest.length);
    next.tab = s.tab.map((c, i) => (i === from ? { cards: rest, down } : c));
  } else if (from === WASTE) {
    next.waste = s.waste.slice(0, -1);
  } else {
    const fi = from - FOUND0;
    next.found = s.found.map((f, i) => (i === fi ? f.slice(0, -1) : f));
  }
  // Add to destination.
  if (isTab(to)) {
    const tab = next.tab;
    next.tab = tab.map((c, i) => (i === to ? { cards: [...c.cards, ...cards], down: c.down } : c));
  } else {
    const fi = to - FOUND0;
    const found = next.found;
    next.found = found.map((f, i) => (i === fi ? [...f, cards[0]] : f));
  }
  return next;
}

/**
 * Legal destinations for lifting `n` cards from `from`, best first:
 * foundation (single cards), then non-empty columns (nearest to the right first), then empty columns.
 */
export function destinations(s: State, from: number, n: number): number[] {
  const cards = sourceCards(s, from, n);
  if (!cards) return [];
  const out: number[] = [];
  if (n === 1 && !isFound(from)) {
    const f = foundationFor(s, cards[0]);
    if (f >= 0) out.push(f);
  }
  const full: number[] = [];
  const empty: number[] = [];
  for (let k = 0; k < 7; k++) {
    const c = isTab(from) ? (from + 1 + k) % 7 : k;
    if (c === from || !fitsTableau(s.tab[c], cards[0])) continue;
    if (s.tab[c].cards.length) full.push(c);
    else if (!(isTab(from) && n === s.tab[from].cards.length)) empty.push(c); // a King already at the base gains nothing
  }
  return [...out, ...full, ...empty];
}

/* ------------------------------ tap selection ----------------------------- */

/** Cards picked up from a pile: `n` cards from `from` (cards[0] is the run's base). */
export type Pick = { from: number; n: number; cards: Card[] };

/** What can be picked up by touching card `index` of `pile` (index -1 = empty pile), or null. */
export function pickAt(s: State, pile: number, index: number): Pick | null {
  if (pile < 0 || pile === STOCK || index < 0) return null;
  if (isTab(pile)) {
    const col = s.tab[pile];
    if (index < col.down || index >= col.cards.length) return null;
    const n = col.cards.length - index;
    const cards = sourceCards(s, pile, n);
    return cards ? { from: pile, n, cards } : null;
  }
  const cards = sourceCards(s, pile, 1);
  return cards ? { from: pile, n: 1, cards } : null;
}

export type TapResult =
  | { kind: 'draw' }
  | { kind: 'select'; pick: Pick }
  | { kind: 'deselect' }
  | { kind: 'move'; move: Move }
  | { kind: 'reject' }
  | { kind: 'none' };

/**
 * Two-tap controls: tap a face-up card (selects it and the run on top), then tap a destination pile.
 * - stock → draw; nothing selected → select whatever can be picked up;
 * - the selected card again → deselect; a legal destination → move;
 * - an illegal target that can itself be picked up → select it instead; otherwise → reject (shake + deselect).
 * `pile` = -1 when nothing was hit.
 */
export function resolveTap(s: State, sel: Pick | null, pile: number, index: number): TapResult {
  if (pile === STOCK) return { kind: 'draw' };
  const here = pickAt(s, pile, index);
  if (!sel) return here ? { kind: 'select', pick: here } : { kind: 'none' };
  if (here && here.from === sel.from && here.cards[0] === sel.cards[0]) return { kind: 'deselect' };
  if (pile >= 0 && pile !== WASTE && canMove(s, sel.from, pile, sel.n)) return { kind: 'move', move: { t: 'move', from: sel.from, to: pile, n: sel.n } };
  if (here) return { kind: 'select', pick: here };
  return { kind: 'reject' };
}

/* ---------------------------------- hints --------------------------------- */

type Scored = { m: Move & { t: 'move' }; score: number };

/**
 * Useful moves, best first (never includes plain draws). Used for the Hint button and the test bot.
 * Excludes shuffling runs between columns that gain nothing.
 */
export function hints(s: State): (Move & { t: 'move' })[] {
  const out: Scored[] = [];
  const kingWaiting =
    (s.waste.length > 0 && rankOf(s.waste[s.waste.length - 1]) === 13) ||
    s.tab.some((c) => c.cards.some((card, i) => i >= c.down && i > 0 && rankOf(card) === 13));

  // To foundations.
  const wTop = s.waste.length ? s.waste[s.waste.length - 1] : -1;
  if (wTop >= 0) {
    const f = foundationFor(s, wTop);
    if (f >= 0) out.push({ m: { t: 'move', from: WASTE, to: f, n: 1 }, score: 100 });
  }
  s.tab.forEach((col, c) => {
    if (!col.cards.length) return;
    const top = col.cards[col.cards.length - 1];
    const f = foundationFor(s, top);
    if (f >= 0) out.push({ m: { t: 'move', from: c, to: f, n: 1 }, score: 100 + (col.cards.length - 1 === col.down && col.down > 0 ? 10 : 0) });
  });

  // Tableau → tableau.
  s.tab.forEach((col, c) => {
    const len = col.cards.length;
    if (!len) return;
    for (let i = col.down; i < len; i++) {
      const n = len - i;
      const base = col.cards[i];
      for (let t = 0; t < 7; t++) {
        if (t === c || !fitsTableau(s.tab[t], base)) continue;
        const toEmpty = s.tab[t].cards.length === 0;
        if (i === col.down) {
          // Moving the whole face-up stack.
          if (col.down > 0) out.push({ m: { t: 'move', from: c, to: t, n }, score: (toEmpty ? 70 : 80) + col.down });
          else if (!toEmpty && rankOf(base) !== 13) out.push({ m: { t: 'move', from: c, to: t, n }, score: kingWaiting ? 45 : 20 });
        } else if (!toEmpty) {
          // Partial run: only if it frees the card beneath for a foundation.
          const under = col.cards[i - 1];
          const after = applyMove(s, { t: 'move', from: c, to: t, n });
          if (after && foundationFor(after, under) >= 0) out.push({ m: { t: 'move', from: c, to: t, n }, score: 50 });
        }
      }
    }
  });

  // Waste → tableau.
  if (wTop >= 0) {
    for (let t = 0; t < 7; t++) {
      if (!fitsTableau(s.tab[t], wTop)) continue;
      out.push({ m: { t: 'move', from: WASTE, to: t, n: 1 }, score: s.tab[t].cards.length ? 60 : 55 });
    }
  }
  out.sort((a, b) => b.score - a.score);
  return out.map((o) => o.m);
}

/** True if some stock/waste card could currently be played somewhere (so drawing is worth it). */
export function stockHasPlay(s: State): boolean {
  for (const card of [...s.stock, ...s.waste]) {
    if (foundationFor(s, card) >= 0) return true;
    if (s.tab.some((c) => fitsTableau(c, card))) return true;
  }
  return false;
}

/**
 * When every tableau card is face-up, returns a sequence (foundation moves + draws) that finishes the
 * game, or null if that simple plan doesn't win.
 */
export function autoPlan(s: State): Move[] | null {
  if (!allFaceUp(s) || isWon(s)) return null;
  const plan: Move[] = [];
  let cur = s;
  let idleDraws = 0;
  for (let guard = 0; guard < 2000; guard++) {
    if (isWon(cur)) return plan;
    let moved = false;
    const sources = [WASTE, 0, 1, 2, 3, 4, 5, 6];
    for (const from of sources) {
      const cards = sourceCards(cur, from, 1);
      if (!cards) continue;
      const to = foundationFor(cur, cards[0]);
      if (to < 0) continue;
      const m: Move = { t: 'move', from, to, n: 1 };
      cur = applyMove(cur, m)!;
      plan.push(m);
      moved = true;
      idleDraws = 0;
      break;
    }
    if (moved) continue;
    if (!canDraw(cur) || idleDraws > cur.stock.length + cur.waste.length + 2) return null;
    const m: Move = { t: 'draw' };
    cur = applyMove(cur, m)!;
    plan.push(m);
    idleDraws++;
  }
  return null;
}

/* ------------------------------ serialization ----------------------------- */

const PILE_CH = 'abcdefghijklm';

/** Compact move list: "D" for a draw, otherwise 3 chars: from, to, count (base 36). */
export function encodeMoves(moves: Move[]): string {
  return moves.map((m) => (m.t === 'draw' ? 'D' : PILE_CH[m.from] + PILE_CH[m.to] + m.n.toString(36))).join('');
}

export function decodeMoves(str: string): Move[] | null {
  const out: Move[] = [];
  let i = 0;
  while (i < str.length) {
    if (str[i] === 'D') {
      out.push({ t: 'draw' });
      i++;
      continue;
    }
    if (i + 3 > str.length) return null;
    const from = PILE_CH.indexOf(str[i]);
    const to = PILE_CH.indexOf(str[i + 1]);
    const n = parseInt(str[i + 2], 36);
    if (from < 0 || to < 0 || !(n >= 1 && n <= 13)) return null;
    out.push({ t: 'move', from, to, n });
    i += 3;
  }
  return out;
}

/** Replays a move list from a seeded deal. Stops at the first illegal move (`valid` = moves applied). */
export function replay(seed: number, draw: DrawMode, moves: Move[]): { states: State[]; valid: number } {
  const states = [newGame(seed, draw)];
  for (const m of moves) {
    const next = applyMove(states[states.length - 1], m);
    if (!next) break;
    states.push(next);
  }
  return { states, valid: states.length - 1 };
}

/** Canonical string for equality checks. */
export const stateKey = (s: State) =>
  `${s.stock.join(',')}|${s.waste.join(',')}|${s.found.map((f) => f.join(',')).join('/')}|${s.tab
    .map((c) => `${c.down}:${c.cards.join(',')}`)
    .join('/')}|${s.draw}`;
