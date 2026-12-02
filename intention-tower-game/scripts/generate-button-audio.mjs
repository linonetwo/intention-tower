// Offline ordinary formant synthesis; no API or impersonated voice.
import { spawnSync } from 'node:child_process';
import { mkdir, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const directory = new URL('../public/audio/', import.meta.url);
await mkdir(directory, { recursive: true });
for (const [language, voice, words] of [
  ['zh', 'cmn', [['food', '食物'], ['catnip', '猫薄荷']]],
  ['en', 'en-us', [['food', 'Food'], ['catnip', 'Catnip']]],
]) for (const [name, word] of words) {
  const args = [...(process.env.ESPEAK_DATA_PATH ? [`--path=${process.env.ESPEAK_DATA_PATH}`] : []),
    '-v', voice, '-s', language === 'zh' ? '135' : '145', '-a', '130',
    '-w', fileURLToPath(new URL(`button-${name}-${language}.wav`, directory)), word];
  const result = spawnSync(process.env.ESPEAK_NG ?? 'espeak-ng', args, { stdio: 'inherit' });
  if (result.error || result.status !== 0) throw result.error ?? Error(`eSpeak NG exited ${result.status}`);
}
for (const name of ['food', 'catnip']) await unlink(new URL(`button-${name}.wav`, directory)).catch(error => { if (error.code !== 'ENOENT') throw error; });
