/**
 * Klondike self-checks (pure; run in Node via tsx). Covers the deck/deal, the rules, undo/replay,
 * move-list serialization, a greedy bot's win rate and auto-complete.
 */
import { mulberry32, shuffledDeck } from './deal';
import {
  FOUND0,
  STOCK,
  WASTE,
  applyMove,
  autoPlan,
  canMove,
  decodeMoves,
  encodeMoves,
  fitsFoundation,
  fitsTableau,
  hints,
  isWon,
  newGame,
  pickAt,
  replay,
  resolveTap,
  stateKey,
  type Card,
  type DrawMode,
  type Move,
  type Pick,
  type State,
} from './logic';

const C = (rank: number, suit: number): Card => suit * 13 + rank - 1; // suit 0♠ 1♥ 2♦ 3♣

function allCards(s: State): Card[] {
  return [...s.stock, ...s.waste, ...s.found.flat(), ...s.tab.flatMap((c) => c.cards)];
}
function intact(s: State): boolean {
  const all = allCards(s);
  return all.length === 52 && new Set(all).size === 52 && s.tab.every((c) => c.down >= 0 && (c.cards.length === 0 ? c.down === 0 : c.down < c.cards.length));
}

/** Every legal move (including pointless ones) — for random-walk tests. */
function allMoves(s: State): Move[] {
  const out: Move[] = [];
  if (s.stock.length || s.waste.length) out.push({ t: 'draw' });
  const sources = [WASTE, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  for (const from of sources) {
    const maxN = from < 7 ? s.tab[from].cards.length - s.tab[from].down : 1;
    for (let n = 1; n <= maxN; n++) {
      for (let to = 0; to < 11; to++) if (canMove(s, from, to, n)) out.push({ t: 'move', from, to, n });
    }
  }
  return out;
}

/** Greedy bot: best hint, else draw; gives up after a full stock pass without progress. */
export function botPlay(seed: number, draw: DrawMode): { won: boolean; moves: Move[]; final: State; sawFaceUp: State[] } {
  let s = newGame(seed, draw);
  const moves: Move[] = [];
  const seen = new Set<string>();
  const sawFaceUp: State[] = [];
  let idle = 0;
  for (let step = 0; step < 3000 && !isWon(s); step++) {
    const key = stateKey(s);
    if (seen.has(key) && idle === 0) break;
    seen.add(key);
    const h = hints(s);
    let m: Move;
    if (h.length) {
      m = h[0];
      idle = 0;
    } else {
      if (!(s.stock.length || s.waste.length) || idle > s.stock.length + s.waste.length + 2) break;
      m = { t: 'draw' };
      idle++;
    }
    s = applyMove(s, m)!;
    moves.push(m);
    if (s.tab.every((c) => c.down === 0) && !s.stock.length && !s.waste.length && !isWon(s)) sawFaceUp.push(s);
  }
  return { won: isWon(s), moves, final: s, sawFaceUp };
}

export function verifyKlondike(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  const check = (cond: boolean, label: string) => {
    if (!cond) ok = false;
    lines.push(`${cond ? '✔' : '✘'} ${label}`);
  };
  const t0 = Date.now();

  // ---- deck & deal ----
  let deckOk = true;
  for (let seed = 1; seed <= 300; seed++) {
    const d = shuffledDeck(seed * 7919);
    if (d.length !== 52 || new Set(d).size !== 52 || d.some((c) => c < 0 || c > 51)) deckOk = false;
  }
  check(deckOk, 'Deck integrity: 300 shuffles each hold 52 unique cards');
  const a = newGame(12345, 1);
  const b = newGame(12345, 1);
  const c = newGame(12346, 1);
  check(stateKey(a) === stateKey(b) && stateKey(a) !== stateKey(c), 'Seeded deals are deterministic and seeds differ');
  check(
    intact(a) && a.stock.length === 24 && a.tab.every((col, i) => col.cards.length === i + 1 && col.down === i),
    'Deal layout: columns 1..7 with top card face-up, 24 in stock',
  );

  // ---- rules ----
  const col = (cards: Card[], down = 0) => ({ cards, down });
  check(
    fitsTableau(col([C(13, 0)]), C(12, 1)) &&
      fitsTableau(col([C(13, 0)]), C(12, 2)) &&
      !fitsTableau(col([C(13, 0)]), C(12, 3)) &&
      !fitsTableau(col([C(13, 0)]), C(11, 1)) &&
      !fitsTableau(col([C(5, 1)]), C(6, 0)),
    'Tableau builds down in alternating colours',
  );
  check(fitsTableau(col([]), C(13, 2)) && !fitsTableau(col([]), C(12, 0)) && !fitsTableau(col([]), C(1, 0)), 'Only Kings go to empty columns');
  check(
    fitsFoundation([], C(1, 3)) &&
      !fitsFoundation([], C(2, 3)) &&
      fitsFoundation([C(1, 0)], C(2, 0)) &&
      !fitsFoundation([C(1, 0)], C(2, 1)) &&
      !fitsFoundation([C(1, 0)], C(3, 0)),
    'Foundations build up by suit from Ace',
  );

  // Hand-built position for move semantics.
  const base: State = {
    stock: [C(9, 0), C(8, 1), C(7, 0), C(6, 1), C(5, 0), C(4, 1), C(3, 0)],
    waste: [],
    found: [[C(1, 0)], [], [], []],
    tab: [col([C(10, 2), C(13, 0), C(12, 1), C(11, 0)], 1), col([C(2, 0)]), col([C(12, 3)]), col([]), col([C(1, 2)]), col([C(5, 3)]), col([C(3, 1)])],
    draw: 1,
  };
  const runMove = applyMove(base, { t: 'move', from: 0, to: 3, n: 3 });
  check(
    !!runMove &&
      runMove.tab[3].cards.length === 3 &&
      runMove.tab[0].cards.length === 1 &&
      runMove.tab[0].down === 0 &&
      base.tab[0].cards.length === 4,
    'K-led run moves to an empty column, uncovered card auto-flips, input unchanged',
  );
  check(!applyMove(base, { t: 'move', from: 2, to: 3, n: 1 }) && !applyMove(base, { t: 'move', from: 0, to: 3, n: 4 }), 'Non-King to empty column and face-down pick-up are rejected');
  const toF = applyMove(base, { t: 'move', from: 1, to: FOUND0, n: 1 });
  check(!!toF && toF.found[0].length === 2 && toF.tab[1].cards.length === 0, 'Card to its foundation');
  const aceF = applyMove(base, { t: 'move', from: 4, to: FOUND0 + 1, n: 1 });
  check(!!aceF && !applyMove(base, { t: 'move', from: 4, to: FOUND0, n: 1 }), 'Ace claims an empty foundation; not onto another suit');
  const back = applyMove(toF!, { t: 'move', from: FOUND0, to: 6, n: 1 });
  check(!!back && !canMove(toF!, FOUND0, FOUND0 + 1, 1) && back.tab[6].cards.length === 2, 'Foundation card may return to the tableau (not foundation→foundation)');

  // Two-tap controls (select, then tap a destination) — resolveTap is what the game screen uses.
  {
    const pickK = pickAt(base, 0, 1); // K♠ Q♥ J♠ run
    const pick2 = pickAt(base, 1, 0); // 2♠
    const pickJ = pickAt(base, 0, 3); // J♠ alone
    const r = (sel: Pick | null, pile: number, index: number) => resolveTap(base, sel, pile, index);
    const t1 = r(null, 0, 1);
    const t2 = r(pickK, 3, -1);
    const t3 = r(pickK, 0, 1);
    const t4 = r(pickK, 2, 0);
    const t5 = r(null, 0, 0);
    const t6 = r(pick2, FOUND0 + 2, -1);
    const t7 = r(pick2, FOUND0, 0);
    const t8 = r(pick2, 6, 0);
    const t9 = r(pick2, -1, -1);
    const t10 = r(pickJ, 0, 2);
    const t11 = r(pick2, STOCK, 0);
    const t12 = r(pick2, 5, 0);
    check(t1.kind === 'select' && t1.pick.n === 3 && t1.pick.cards[0] === C(13, 0) && t5.kind === 'none', 'Tap selects a face-up card plus its run; face-down cards are not selectable');
    check(t2.kind === 'move' && t2.move.t === 'move' && t2.move.to === 3 && t2.move.n === 3, 'Tap an empty column moves the selected King run there');
    check(t3.kind === 'deselect', 'Tapping the selected card again deselects');
    check(t4.kind === 'select' && t4.pick.cards[0] === C(12, 3) && t10.kind === 'select' && t10.pick.n === 2, 'Illegal target that is itself pickable becomes the new selection');
    check(t6.kind === 'reject' && t9.kind === 'reject', 'Illegal empty target (or tapping nothing) rejects → shake + deselect');
    check(t7.kind === 'move' && t7.move.t === 'move' && t7.move.to === FOUND0 && t8.kind === 'move' && t8.move.t === 'move' && t8.move.to === 6, 'Tap a foundation / column moves the selection when legal');
    check(t11.kind === 'draw' && t12.kind === 'select', 'Stock tap always draws; a non-fitting card target re-selects');
  }

  // Draw-1 / draw-3 cycling with recycle.
  const cycle = (draw: DrawMode) => {
    let s: State = { ...base, draw };
    const orig = s.stock.join(',');
    const draws: number[] = [];
    while (s.stock.length) {
      const before = s.waste.length;
      s = applyMove(s, { t: 'draw' })!;
      draws.push(s.waste.length - before);
    }
    const wasteTopIsStockBottom = s.waste[s.waste.length - 1] === base.stock[0];
    const recycled = applyMove(s, { t: 'draw' })!;
    return { draws, ok: wasteTopIsStockBottom && recycled.stock.join(',') === orig && recycled.waste.length === 0 };
  };
  const c1 = cycle(1);
  const c3 = cycle(3);
  check(c1.ok && c1.draws.join('') === '1111111', 'Draw-1: one card per draw; recycle restores the stock order');
  check(c3.ok && c3.draws.join('') === '331', 'Draw-3: three per draw (3,3,1); recycle restores the stock order');
  check(applyMove({ ...base, stock: [], waste: [] }, { t: 'draw' }) === null, 'Drawing from an empty stock and waste is rejected');

  // ---- random walks: undo (= replay of prefix), immutability, serialization ----
  let walkOk = true;
  let codecOk = true;
  let resumeOk = true;
  let totalSteps = 0;
  for (let g = 0; g < 40; g++) {
    const rnd = mulberry32(900 + g);
    const draw: DrawMode = g % 2 ? 3 : 1;
    const seed = 5000 + g;
    let s = newGame(seed, draw);
    const states = [s];
    const keys = [stateKey(s)];
    const moves: Move[] = [];
    for (let step = 0; step < 160; step++) {
      const opts = allMoves(s);
      if (!opts.length) break;
      const m = opts[Math.floor(rnd() * opts.length)];
      const before = stateKey(s);
      const next = applyMove(s, m);
      if (!next || stateKey(s) !== before || !intact(next)) {
        walkOk = false;
        break;
      }
      s = next;
      states.push(s);
      keys.push(stateKey(s));
      moves.push(m);
      totalSteps++;
    }
    // Undo: popping back through the history restores each earlier state exactly (replay of prefix).
    for (let k = moves.length; k >= 0; k -= Math.max(1, Math.floor(moves.length / 9))) {
      const r = replay(seed, draw, moves.slice(0, k));
      if (r.valid !== k || stateKey(r.states[k]) !== keys[k] || stateKey(states[k]) !== keys[k]) walkOk = false;
    }
    const enc = encodeMoves(moves);
    const dec = decodeMoves(enc);
    if (!dec || encodeMoves(dec) !== enc || JSON.stringify(dec) !== JSON.stringify(moves)) codecOk = false;
    const resumed = replay(seed, draw, dec ?? []);
    if (stateKey(resumed.states[resumed.states.length - 1]) !== stateKey(s)) resumeOk = false;
  }
  check(walkOk, `Undo restores exact states over 40 random games (${totalSteps} random legal moves, 52 cards conserved)`);
  check(codecOk && decodeMoves('ab') === null && decodeMoves('azz') === null, 'Move list encode/decode round-trips; junk is rejected');
  check(resumeOk, 'Resume: replaying the saved move list reproduces the final state');

  // ---- auto-complete from all-face-up positions ----
  let autoOk = true;
  let autoCount = 0;
  for (let g = 0; g < 120; g++) {
    const rnd = mulberry32(31337 + g);
    // Start solved, then un-play random foundation cards onto the tableau.
    let s: State = { stock: [], waste: [], found: [0, 1, 2, 3].map((su) => Array.from({ length: 13 }, (_, r) => su * 13 + r)), tab: Array.from({ length: 7 }, () => ({ cards: [], down: 0 })), draw: 1 };
    for (let k = 0; k < 20 + Math.floor(rnd() * 32); k++) {
      const opts: Move[] = [];
      for (let f = FOUND0; f < FOUND0 + 4; f++) for (let t = 0; t < 7; t++) if (canMove(s, f, t, 1)) opts.push({ t: 'move', from: f, to: t, n: 1 });
      if (!opts.length) break;
      s = applyMove(s, opts[Math.floor(rnd() * opts.length)])!;
    }
    if (isWon(s)) continue;
    autoCount++;
    const plan = autoPlan(s);
    if (!plan) {
      autoOk = false;
      continue;
    }
    let cur = s;
    for (const m of plan) cur = applyMove(cur, m) ?? cur;
    if (!isWon(cur)) autoOk = false;
  }

  // ---- greedy bot over fixed seeds ----
  let wins = 0;
  const N = 200;
  let botAuto = 0;
  let botAutoOk = true;
  for (let i = 0; i < N; i++) {
    const r = botPlay(100000 + i * 37, 1);
    if (r.won) wins++;
    if (r.sawFaceUp.length) {
      botAuto++;
      const plan = autoPlan(r.sawFaceUp[0]);
      let cur = r.sawFaceUp[0];
      for (const m of plan ?? []) cur = applyMove(cur, m) ?? cur;
      if (!plan || !isWon(cur)) botAutoOk = false;
    }
    const resumed = replay(100000 + i * 37, 1, decodeMoves(encodeMoves(r.moves)) ?? []);
    if (stateKey(resumed.states[resumed.states.length - 1]) !== stateKey(r.final)) botAutoOk = false;
  }
  check(autoOk && autoCount > 50, `Auto-complete wins from ${autoCount} random all-face-up positions`);
  check(botAutoOk, `Auto-complete wins from bot positions with all cards face-up (${botAuto} games); bot replays match`);
  const rate = (wins / N) * 100;
  check(rate >= 3 && rate <= 60, `Greedy bot (draw-1) wins ${wins}/${N} fixed deals = ${rate.toFixed(1)}% (plausible 3–60%)`);
  const w3 = Array.from({ length: 60 }, (_, i) => botPlay(7000 + i, 3).won).filter(Boolean).length;
  lines.push(`ℹ Greedy bot (draw-3) wins ${w3}/60`);

  const ms = Date.now() - t0;
  check(ms < 15000, `Runtime ${ms} ms (< 15 s)`);
  return { ok, lines };
}
