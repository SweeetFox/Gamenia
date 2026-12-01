// Synthesizes the small set of UI/game sound effects as 16-bit mono WAV files.
// Run with: npm run sounds   (outputs to assets/sounds/*.wav)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 22050;
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');
mkdirSync(outDir, { recursive: true });

/** Each segment: frequency sweep with an envelope and waveform. */
function tone({ f0, f1 = f0, dur, wave = 'sine', vol = 0.5, attack = 0.005, noise = 0 }) {
  const n = Math.floor(RATE * dur);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const f = f0 + (f1 - f0) * t;
    phase += (2 * Math.PI * f) / RATE;
    let s;
    switch (wave) {
      case 'square': s = Math.sign(Math.sin(phase)) * 0.6; break;
      case 'tri': s = (2 / Math.PI) * Math.asin(Math.sin(phase)); break;
      case 'saw': s = ((phase / Math.PI) % 2) - 1; break;
      default: s = Math.sin(phase);
    }
    if (noise) s = s * (1 - noise) + (Math.random() * 2 - 1) * noise;
    const a = Math.min(1, i / (attack * RATE));
    const release = Math.pow(1 - t, 2);
    out[i] = s * vol * a * release;
  }
  return out;
}

const seq = (...parts) => {
  const len = parts.reduce((a, p) => a + p.length, 0);
  const out = new Float32Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const silence = (dur) => new Float32Array(Math.floor(RATE * dur));

function writeWav(name, samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.max(-1, Math.min(1, s)) * 32767, i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  writeFileSync(join(outDir, `${name}.wav`), Buffer.concat([h, data]));
}

const sounds = {
  tap: tone({ f0: 900, f1: 700, dur: 0.05, wave: 'tri', vol: 0.35 }),
  select: tone({ f0: 600, f1: 900, dur: 0.07, wave: 'tri', vol: 0.35 }),
  success: seq(tone({ f0: 660, dur: 0.08, wave: 'tri' }), tone({ f0: 990, dur: 0.14, wave: 'tri' })),
  error: seq(tone({ f0: 220, f1: 180, dur: 0.12, wave: 'square', vol: 0.3 }), tone({ f0: 160, f1: 120, dur: 0.16, wave: 'square', vol: 0.3 })),
  win: seq(
    tone({ f0: 523, dur: 0.1, wave: 'tri' }), tone({ f0: 659, dur: 0.1, wave: 'tri' }),
    tone({ f0: 784, dur: 0.1, wave: 'tri' }), tone({ f0: 1046, dur: 0.3, wave: 'tri' }),
  ),
  lose: seq(tone({ f0: 392, f1: 370, dur: 0.18, wave: 'saw', vol: 0.25 }), tone({ f0: 330, f1: 300, dur: 0.18, wave: 'saw', vol: 0.25 }), tone({ f0: 262, f1: 200, dur: 0.4, wave: 'saw', vol: 0.25 })),
  roll: seq(...Array.from({ length: 6 }, (_, i) => seq(tone({ f0: 300 + i * 40, dur: 0.025, noise: 0.8, vol: 0.4 }), silence(0.03)))),
  coin: seq(tone({ f0: 988, dur: 0.06, wave: 'square', vol: 0.25 }), tone({ f0: 1319, dur: 0.22, wave: 'square', vol: 0.25 })),
  pop: tone({ f0: 500, f1: 1200, dur: 0.06, wave: 'sine', vol: 0.45 }),
  shoot: tone({ f0: 1400, f1: 400, dur: 0.06, wave: 'square', vol: 0.12 }),
  boom: tone({ f0: 120, f1: 40, dur: 0.35, noise: 0.7, vol: 0.6 }),
  whoosh: tone({ f0: 200, f1: 900, dur: 0.18, noise: 0.85, vol: 0.3, attack: 0.05 }),
};

for (const [name, s] of Object.entries(sounds)) writeWav(name, s);
console.log(`Wrote ${Object.keys(sounds).length} sounds to ${outDir}`);
