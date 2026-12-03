// Synthesizes the Jewel Mosaic gem "pop/click" set: 6 short clicks rising in pitch (two semitones apart).
// Painting streaks step through them so rapid drag-painting ascends. Same WAV format as generate-sounds.mjs.
// Run with: node scripts/generate-gem-sounds.mjs   (outputs assets/sounds/gem-1.wav … gem-6.wav)
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 22050;
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');
mkdirSync(outDir, { recursive: true });

function click(freq) {
  const dur = 0.055;
  const n = Math.floor(RATE * dur);
  const out = new Float32Array(n);
  let phase = 0;
  let phase2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const f = freq * (1 + 0.35 * (1 - t) * (1 - t)); // quick downward chirp = "pop"
    phase += (2 * Math.PI * f) / RATE;
    phase2 += (2 * Math.PI * f * 2.01) / RATE;
    const tick = i < 40 ? (Math.random() * 2 - 1) * (1 - i / 40) * 0.35 : 0; // glassy transient
    const s = Math.sin(phase) * 0.75 + Math.sin(phase2) * 0.2 + tick;
    const attack = Math.min(1, i / (0.002 * RATE));
    const release = Math.pow(1 - t, 2.6);
    out[i] = s * 0.42 * attack * release;
  }
  return out;
}

function writeWav(name, samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  writeFileSync(join(outDir, `${name}.wav`), Buffer.concat([h, data]));
}

for (let k = 0; k < 6; k++) writeWav(`gem-${k + 1}`, click(880 * Math.pow(2, (k * 2) / 12)));
console.log(`Wrote 6 gem clicks to ${outDir}`);
