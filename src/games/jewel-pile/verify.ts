/**
 * Jewel Pile Match level verifier (pure; runs under Node via tsx).
 * For every level: validates the large figure (size ≥ 24×24, rectangular, palette colours, closed ink
 * outline), the pile partition (covers every figure cell exactly once, contiguous, one target colour),
 * the scramble (no pile starts correct, colours satisfiable within tray capacity), then proves it solvable
 * without boosters by replaying the constructive solver through the real move function. Reports the
 * solver's move count (must be ≤ par) and a sound lower bound.
 */
import { figure, INK } from './art';
import { applyMove, buildLevel, constructiveSolve, countsDeadEnd, isWon, lowerBound, type Level } from './logic';
import { LEVELS, PALETTE } from './levels';

function contiguous(lv: Level, cells: number[]): boolean {
  const set = new Set(cells);
  const seen = new Set<number>([cells[0]]);
  const q = [cells[0]];
  while (q.length) {
    const c = q.pop()!;
    const x = c % lv.w;
    for (const n of [x > 0 ? c - 1 : -1, x < lv.w - 1 ? c + 1 : -1, c - lv.w, c + lv.w]) {
      if (n >= 0 && set.has(n) && !seen.has(n)) {
        seen.add(n);
        q.push(n);
      }
    }
  }
  return seen.size === set.size;
}

export function verifyJewelPile(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  const names = new Set<string>();
  const figs = new Set<string>();
  LEVELS.forEach((def, li) => {
    const tag = `jpile ${String(li + 1).padStart(2)} ${def.name}`;
    const fail = (msg: string) => {
      ok = false;
      lines.push(`✘ ${tag}: ${msg}`);
    };
    if (names.has(def.name)) return fail('duplicate name');
    names.add(def.name);
    if (figs.has(def.figure)) return fail('duplicate figure');
    figs.add(def.figure);

    // ---- Figure ----
    let fig;
    try {
      fig = figure(def.figure);
    } catch (e) {
      return fail((e as Error).message);
    }
    const { w, h, cells } = fig;
    if (w < 24 || h < 24) return fail(`figure ${w}×${h} smaller than 24×24`);
    if (cells.length !== w * h) return fail('figure is not rectangular');
    const badCol = cells.find((c) => c !== null && !(c in PALETTE));
    if (badCol) return fail(`colour ${badCol} not in PALETTE`);
    for (const c of [...(def.decoyTray ?? []), ...(def.decoySupply ?? [])]) if (!(c in PALETTE)) return fail(`decoy ${c} not in PALETTE`);
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? null : cells[y * w + x]);
    let ink = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c = at(x, y);
        if (c === null) continue;
        if (c === INK) ink++;
        const edge = at(x - 1, y) === null || at(x + 1, y) === null || at(x, y - 1) === null || at(x, y + 1) === null;
        if (edge && c !== INK) return fail(`outline gap at ${x},${y}`);
      }
    }
    const filled = cells.filter((c) => c !== null).length;
    if (ink < filled * 0.1) return fail('outline missing');
    const shades = new Set(cells.filter((c): c is string => c !== null && c !== INK));
    if (shades.size < 6) return fail('too few colours');

    // ---- Piles ----
    let lv: Level;
    try {
      lv = buildLevel(def, fig);
    } catch (e) {
      return fail((e as Error).message);
    }
    const count = new Array<number>(w * h).fill(0);
    for (let p = 0; p < lv.piles.length; p++) {
      const pile = lv.piles[p];
      if (!pile.cells.length) return fail(`pile ${p} empty`);
      for (const c of pile.cells) {
        count[c]++;
        if (cells[c] !== pile.target) return fail(`pile ${p} mixes colours`);
        if (lv.cellPile[c] !== p) return fail(`cell ${c} pile index mismatch`);
      }
      if (!contiguous(lv, pile.cells)) return fail(`pile ${p} not contiguous`);
      if (!pile.cells.includes(pile.anchor)) return fail(`pile ${p} anchor outside`);
    }
    for (let i = 0; i < w * h; i++) {
      if ((cells[i] === null) !== (count[i] === 0) || count[i] > 1) return fail(`cell ${i} covered ${count[i]}×`);
    }

    // ---- Scramble ----
    const s0 = lv.start;
    const correct = s0.board.filter((c, i) => c === lv.target[i]).length;
    if (correct) return fail(`${correct} pile(s) start correct`);
    if (s0.board.some((c) => c === null)) return fail('a pile starts empty');
    if (countsDeadEnd(lv, s0)) return fail('colours not satisfiable within tray capacity');

    // ---- Solvability (no boosters) ----
    const t0 = Date.now();
    const path = constructiveSolve(lv, s0);
    if (!path) return fail('constructive solver got stuck');
    let s = s0;
    for (const m of path) {
      const r = applyMove(lv, s, m);
      if (!r.ok) return fail(`replay rejected (${r.reason})`);
      s = r.state;
    }
    if (!isWon(lv, s)) return fail('replay does not finish the figure');
    const lb = lowerBound(lv, s0);
    if (def.par < path.length) return fail(`par ${def.par} < solver ${path.length}`);
    const extras = [
      s0.tray.some((c) => c !== null) ? `tray ${s0.tray.filter((c) => c !== null).length}/${def.tray}` : `tray ${def.tray}`,
      s0.supply.length ? `supply ${s0.supply.length}` : '',
    ]
      .filter(Boolean)
      .join(', ');
    lines.push(
      `✔ ${tag}: ${w}×${h}, ${lv.piles.length} piles, ${shades.size + 1} colours, ${extras}; solver ${path.length} moves${def.par > path.length ? ` (par ${def.par})` : ' = par'}, lower bound ${lb} [${Date.now() - t0}ms]`,
    );
  });
  if (LEVELS.length < 20) {
    ok = false;
    lines.push(`✘ jpile: only ${LEVELS.length} levels`);
  }
  return { ok, lines };
}
