import { writeFile } from 'node:fs/promises';
import { renderPieMusic, PIE_MUSIC_RATE } from '../src/pie/music.ts';

const [left, right] = renderPieMusic();
const channels = 2;
const bytesPerSample = 2;
const blockSize = channels * bytesPerSample;
const wave = Buffer.alloc(44 + left.length * blockSize);
wave.write('RIFF', 0);
wave.writeUInt32LE(wave.length - 8, 4);
wave.write('WAVEfmt ', 8);
wave.writeUInt32LE(16, 16);
wave.writeUInt16LE(1, 20);
wave.writeUInt16LE(channels, 22);
wave.writeUInt32LE(PIE_MUSIC_RATE, 24);
wave.writeUInt32LE(PIE_MUSIC_RATE * blockSize, 28);
wave.writeUInt16LE(blockSize, 32);
wave.writeUInt16LE(bytesPerSample * 8, 34);
wave.write('data', 36);
wave.writeUInt32LE(wave.length - 44, 40);
for (let i = 0; i < left.length; i++) {
  wave.writeInt16LE(Math.round(left[i] * 32767), 44 + i * blockSize);
  wave.writeInt16LE(Math.round(right[i] * 32767), 46 + i * blockSize);
}
await writeFile(new URL('../src/pie/audio/pie-rush.wav', import.meta.url), wave);
console.log('Rendered ' + (left.length / PIE_MUSIC_RATE).toFixed(2) + ' seconds of Pie Rush.');
