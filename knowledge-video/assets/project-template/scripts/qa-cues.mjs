import {writeFileSync, mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {SEGMENTS, SHOTS, FPS} from '../src/data/timeline.js';
import {buildCues} from '../src/data/cues.js';
import {REGIONS, mapFrame} from './regions.mjs';

const cues = buildCues(SEGMENTS);
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'out');
mkdirSync(outDir, {recursive: true});

const regionOf = (frame) => REGIONS.find((r) => frame >= r.start && frame < r.end) || REGIONS[REGIONS.length - 1];

console.log('--- per-region subtitle density (chars/s) ---');
for (const r of REGIONS) {
  const inCues = cues.filter((c) => c.start >= r.start && c.start < r.end);
  const chars = inCues.reduce((a, c) => a + c.text.replace(/\n/g, '').length, 0);
  const rawDur = (r.end - r.start) / FPS;
  const stretched = rawDur * r.f;
  let worst = 0;
  let worstText = '';
  for (const c of inCues) {
    const len = c.text.replace(/\n/g, '').length;
    const dur = ((c.end - c.start) / FPS) * r.f;
    const d = len / dur;
    if (d > worst) {
      worst = d;
      worstText = c.text.replace(/\n/g, ' ').slice(0, 14);
    }
  }
  console.log(
    `[${r.start}-${r.end}] f=${r.f} avg=${(chars / stretched).toFixed(2)} worstCue=${worst.toFixed(2)} (${worstText})`
  );
}

const target = cues.find((c) => c.text.includes('明天'));
console.log(`\n"明天" cue: frames ${target.start}-${target.end} -> stretched ${mapFrame(target.start).toFixed(0)}-${mapFrame(target.end).toFixed(0)}`);

console.log('\n--- storyboard extraction frames (stretched) ---');
const shotFrames = SHOTS.map((s) => Math.round(mapFrame(Math.floor((s.start + s.end) / 2))));
console.log(shotFrames.join('+eq(n\\,') .replace(/^/, 'eq(n\\,') .concat(''));
console.log(JSON.stringify(shotFrames));

const total = REGIONS.reduce((a, r) => a + (r.end - r.start) * r.f, 0);
console.log(`\ntotal frames=${total.toFixed(1)} duration=${(total / FPS).toFixed(1)}s = ${Math.floor(total / FPS / 60)}:${String(Math.round((total / FPS) % 60)).padStart(2, '0')}`);

const pass1 = [
  '[0:v]split=2[oldA][oldB];',
  '[oldA]trim=start_frame=0:end_frame=750,setpts=PTS-STARTPTS[p0];',
  '[oldB]trim=start_frame=4500:end_frame=12600,setpts=PTS-STARTPTS[p2];',
  '[1:v]trim=start_frame=0:end_frame=3750,setpts=PTS-STARTPTS[p1];',
  '[p0][p1][p2]concat=n=3:v=1:a=0,fps=30,format=yuv420p[asm]',
].join('\n');
writeFileSync(join(outDir, 'filters_pass1.txt'), pass1);

const splits = REGIONS.map((_, i) => `[s${i}]`).join('');
const lines = [`[0:v]split=${REGIONS.length}${splits};`];
REGIONS.forEach((r, i) => {
  lines.push(
    `[s${i}]trim=start_frame=${r.start}:end_frame=${r.end},setpts=${r.f}*(PTS-STARTPTS),fps=30[r${i}];`
  );
});
lines.push(REGIONS.map((_, i) => `[r${i}]`).join('') + `concat=n=${REGIONS.length}:v=1:a=0,format=yuv420p[out]`);
writeFileSync(join(outDir, 'filters_pass2.txt'), lines.join('\n'));
console.log('\nfilters_pass1.txt / filters_pass2.txt written');
