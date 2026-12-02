import { mkdir, writeFile } from 'node:fs/promises';
const rate = 16000;
await mkdir(new URL('../public/audio/', import.meta.url), { recursive: true });
for (const [name, interval] of [['fast', 1], ['slow', 1.5]]) {
  const count = Math.ceil((interval * 2 + .15) * rate);
  const file = Buffer.alloc(44 + count * 2);
  file.write('RIFF'); file.writeUInt32LE(file.length - 8, 4); file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22);
  file.writeUInt32LE(rate, 24); file.writeUInt32LE(rate * 2, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34);
  file.write('data', 36); file.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) {
    let value = 0;
    for (let beat = 0; beat < 3; beat++) {
      const t = i / rate - beat * interval;
      if (t >= 0 && t < .1) value += .24 * Math.exp(-t * 65) * (Math.sin(t * 2 * Math.PI * 720) + .35 * Math.sin(t * 2 * Math.PI * 1080));
    }
    file.writeInt16LE(Math.round(value * 32767), 44 + i * 2);
  }
  await writeFile(new URL(`../public/audio/metronome-${name}.wav`, import.meta.url), file);
}
