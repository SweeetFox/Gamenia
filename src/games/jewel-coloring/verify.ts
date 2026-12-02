import { ARTWORKS, buildArt, decodePainted, encodePainted, LIMITS } from './artworks';

/** Structural checks for the Jewel Coloring artworks (run from a script or a dev screen). */
export function verifyJewel(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  const fail = (msg: string) => {
    ok = false;
    lines.push(`✗ ${msg}`);
  };

  if (ARTWORKS.length !== 15) fail(`expected 15 artworks, found ${ARTWORKS.length}`);
  const names = new Set<string>();
  let prevCells = 0;

  ARTWORKS.forEach((a, ai) => {
    const tag = `#${ai + 1} ${a.name}`;
    if (names.has(a.name)) fail(`${tag}: duplicate name`);
    names.add(a.name);

    const h = a.rows.length;
    const w = a.rows[0]?.length ?? 0;
    a.rows.forEach((row, r) => {
      if (row.length !== w) fail(`${tag}: row ${r} has width ${row.length}, expected ${w}`);
    });
    if (w < LIMITS.minSide || h < LIMITS.minSide) fail(`${tag}: too small (${w}×${h})`);
    if (w > LIMITS.maxWidth || h > LIMITS.maxHeight) fail(`${tag}: too large (${w}×${h})`);

    const chars = a.legend.map((l) => l.ch);
    if (new Set(chars).size !== chars.length) fail(`${tag}: duplicate legend chars`);
    if (chars[0] !== '.') fail(`${tag}: legend must start with the '.' background`);
    if (a.legend.length < LIMITS.minColors || a.legend.length > LIMITS.maxColors) fail(`${tag}: ${a.legend.length} colours out of range`);
    a.legend.forEach((l) => {
      if (!/^#[0-9A-Fa-f]{6}$/.test(l.hex)) fail(`${tag}: bad hex ${l.hex}`);
    });
    const hexes = a.legend.map((l) => l.hex.toUpperCase());
    if (new Set(hexes).size !== hexes.length) fail(`${tag}: duplicate colours in legend`);

    const used = new Map<string, number>();
    a.rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (!chars.includes(ch)) fail(`${tag}: unknown char '${ch}' at ${r},${c}`);
        used.set(ch, (used.get(ch) ?? 0) + 1);
      }
    });
    a.legend.forEach((l) => {
      if (!used.get(l.ch)) fail(`${tag}: legend colour '${l.ch}' (${l.name}) never used`);
    });

    // Bitset round trip.
    const art = buildArt(a);
    const p = new Uint8Array(art.n);
    for (let i = 0; i < art.n; i += 3) p[i] = 1;
    const back = decodePainted(encodePainted(p), art.n);
    if (back.some((v, i) => v !== p[i])) fail(`${tag}: bitset round trip failed`);

    if (w * h < prevCells) lines.push(`! ${tag}: smaller than the previous artwork`);
    prevCells = w * h;
    lines.push(`${ok ? '✓' : '·'} ${tag} [${a.category}] ${w}×${h}, ${a.legend.length} colours (${[...used.entries()].map(([k, v]) => `${k}:${v}`).join(' ')})`);
  });

  lines.push(ok ? 'ALL OK' : 'FAILED');
  return { ok, lines };
}
