import {writeFileSync, mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {SEGMENTS, FPS} from '../src/data/timeline.js';
import {buildCues} from '../src/data/cues.js';
import {mapFrame} from './regions.mjs';

const cues = buildCues(SEGMENTS);

const ts = (frames) => {
  const ms = Math.round((mapFrame(frames) / FPS) * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  const milli = String(ms % 1000).padStart(3, '0');
  return `${h}:${m}:${s},${milli}`;
};

const srt = cues
  .map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text}\n`)
  .join('\n');

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'deliverables');
mkdirSync(outDir, {recursive: true});
writeFileSync(join(outDir, 'main.srt'), '\ufeff' + srt, 'utf8');
console.log(`main.srt written: ${cues.length} cues`);
