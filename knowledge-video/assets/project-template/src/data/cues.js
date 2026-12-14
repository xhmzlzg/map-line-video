const PUNCT = '。！？；，、：…—”』」）';
const MAX_LEN = 16;

const chunkLine = (text) => {
  const pieces = [];
  let buf = '';
  for (const ch of text) {
    buf += ch;
    if (PUNCT.includes(ch) && buf.length >= 6) {
      pieces.push(buf);
      buf = '';
    } else if (buf.length >= MAX_LEN) {
      pieces.push(buf);
      buf = '';
    }
  }
  if (buf) pieces.push(buf);
  const merged = [];
  for (const piece of pieces) {
    const prev = merged[merged.length - 1];
    if (prev && (prev.length < 6 || piece.length < 6) && prev.length + piece.length <= MAX_LEN) {
      merged[merged.length - 1] = prev + piece;
    } else {
      merged.push(piece);
    }
  }
  return merged.map((p) => p.trim()).filter(Boolean);
};

export const buildCues = (segments) => {
  const cues = [];
  for (const seg of segments) {
    const items = [];
    for (const line of seg.lines) {
      const chunks = line.quote || line.final ? [chunkLine(line.text).join('\n')] : chunkLine(line.text);
      for (const piece of chunks) {
        items.push({
          text: piece,
          quote: !!line.quote,
          final: !!line.final,
          dur: line.duration ? line.duration / chunks.length : null,
        });
      }
    }
    const fixedTotal = items.reduce((a, it) => a + (it.dur || 0), 0);
    const freeItems = items.filter((it) => !it.dur);
    const freeWeights = freeItems.map((it) => (it.text.length + 6) * (it.quote || it.final ? 2.2 : 1));
    const freeTotal = freeWeights.reduce((a, b) => a + b, 0) || 1;
    const freeSpan = seg.end - seg.start - fixedTotal;
    let cursor = seg.start;
    let wi = 0;
    for (const it of items) {
      const frames = it.dur ?? Math.round((freeWeights[wi++] / freeTotal) * freeSpan);
      cues.push({text: it.text, quote: it.quote, final: it.final, start: cursor, end: cursor + frames});
      cursor += frames;
    }
  }
  return cues;
};
