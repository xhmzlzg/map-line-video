import {SEGMENTS, FPS} from '../src/data/timeline.js';
import {buildCues} from '../src/data/cues.js';

const TARGET_CPS = 5.0;
const SPREAD = 1.35;

const cues = buildCues(SEGMENTS).map((c) => ({
  ...c,
  chars: c.text.replace(/\n/g, '').length,
}));

const cueFactor = (c) =>
  Math.max(1, (c.chars * FPS) / (TARGET_CPS * (c.end - c.start)));

const groups = [];
for (const c of cues) {
  const fi = cueFactor(c);
  const g = groups[groups.length - 1];
  if (g && Math.max(g.max, fi) <= g.min * SPREAD) {
    g.items.push(c);
    g.max = Math.max(g.max, fi);
    g.min = Math.min(g.min, fi);
  } else {
    groups.push({items: [c], max: fi, min: fi});
  }
}

const bounds = [0];
for (let i = 1; i < groups.length; i++) {
  bounds.push(groups[i].items[0].start);
}
bounds.push(12600);

export const REGIONS = groups.map((g, i) => ({
  start: bounds[i],
  end: bounds[i + 1],
  f: g.max,
}));

export const mapFrame = (fr) => {
  let acc = 0;
  for (const r of REGIONS) {
    if (fr < r.end) {
      return acc + (Math.max(fr, r.start) - r.start) * r.f;
    }
    acc += (r.end - r.start) * r.f;
  }
  return acc;
};
