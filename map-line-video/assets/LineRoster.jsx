import React from 'react';
import {useCurrentFrame} from 'remotion';
import {FONT, FPS} from '../theme.js';
import {ROSTER} from '../data/events.js';

// 右侧线路编号列：按线网编号排成一列，随开通逐条浮现；
// 新线插入时下方条目用 0.55s 平滑下移；close 时槽位平滑收回（纯函数，无状态）。
// 未开通/在建线用“深底 + 线路色实线环”的空心圆（planned:true），已开通线用实心圆；
// 编号牌一律横排（10/11/S1 不堆两行），浅色线自动转深色字。
// 长线名（“6二期”“津静”）自动变成长条 pill，避免圆内挤字。
const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};
const ink = (color) => (lum(color) > 0.55 ? '#0B1026' : '#FFFFFF');

const TOP = 104;
const GAP = 6;
const CIRCLE = 28;
const CAP_H = 32;
const CAP_W = 24;
const PILL_H = 22;
const PILL_CH = 13;
const SHIFT = 0.55;

const isLong = (label) => String(label).length > 2;
const capW = (label) => Math.max(CAP_W, String(label).length * 13 + 10);
const itemH = (it) => (it.kind === 'num' ? CIRCLE : isLong(it.label) ? PILL_H : CAP_H);
const itemW = (it) => (it.kind === 'num' ? CIRCLE : isLong(it.label) ? String(it.label).length * PILL_CH + 12 : capW(it.label));

// 跟拍放大：ROSTER 里每条线可给 focus: [[fromFrame, toFrame], ...]（60fps 全局帧）。
// 窗口内该球放大 FOCUS_MAX，下方球按放大后的高度累加自然下移；两端各用 ease 过渡，不许突变。
// 同日开通的多条线共用一个窗口终点（先演示的那条一直保持放大，当日全部演示完一起缩回）。
const FOCUS_MAX = 0.42;
const FOCUS_IN = 0.45;
const FOCUS_OUT = 0.5;

const displayAt = (it, t) => {
  if (it.renameAt !== undefined && t >= it.renameAt / FPS) return {...it, ...it.renameTo};
  return it;
};

const ease01 = (u) => {
  const x = Math.max(0, Math.min(1, u));
  return x * x * (3 - 2 * x);
};

const focusAt = (it, t) => {
  let s = 0;
  for (const [a, b] of it.focus ?? []) {
    const inn = ease01((t - a / FPS) / FOCUS_IN);
    const out = 1 - ease01((t - b / FPS) / FOCUS_OUT);
    s = Math.max(s, Math.min(inn, out));
  }
  return 1 + FOCUS_MAX * s;
};

// 高度因子：新线开通时槽位从 0 长出来；close 时槽位收回到 0，
// 下方条目随槽位平滑上移（纯函数，无状态）。
// 跟拍放大的球按「放大后的高度」占槽位，于是它下面的球被挤得下移。
const layoutAt = (t) => {
  const res = new Map();
  let y = TOP;
  const items = [...ROSTER].sort((a, b) => a.order - b.order);
  for (const it of items) {
    const openU = ease01((t - it.open / FPS) / SHIFT);
    const closeU = it.close === undefined ? 0 : ease01((t - it.close / FPS) / SHIFT);
    const hf = Math.max(0, Math.min(1, openU * (1 - closeU)));
    if (hf <= 0) continue;
    const d = displayAt(it, t);
    const fs = focusAt(it, t);
    const baseH = itemH(d);
    const h = baseH * fs;
    res.set(it.key, {y: y + (h * hf) / 2, h: h * hf, fullH: baseH, fs, hf, openU, closeU});
    y += (h + GAP) * hf;
  }
  return res;
};

const Badge = ({kind, label, color, planned}) => {
  const long = kind !== 'num' && isLong(label);
  const w = kind === 'num' ? CIRCLE : long ? String(label).length * PILL_CH + 12 : capW(label);
  const h = kind === 'num' ? CIRCLE : long ? PILL_H : CAP_H;
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: kind === 'num' ? '50%' : long ? 10 : 12,
        background: planned ? 'rgba(10,16,34,0.55)' : color,
        border: planned ? `2px solid ${color}` : '2px solid rgba(245,241,232,0.92)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: FONT.body,
        fontWeight: 700,
        fontSize: kind === 'num' ? (String(label).length > 1 ? 12 : 15) : long ? 13 : 13,
        lineHeight: 1.05,
        color: planned ? color : ink(color),
        writingMode: 'horizontal-tb',
        letterSpacing: 0,
        whiteSpace: 'nowrap',
        boxShadow: planned ? 'none' : '0 2px 10px rgba(4,8,20,0.45)',
        overflow: 'hidden',
      }}
    >
      {label}
    </div>
  );
};

export const LineRoster = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const cur = layoutAt(t);
  const items = [];

  for (const it of ROSTER) {
    const c = cur.get(it.key);
    if (!c) continue;
    const d = displayAt(it, t);
    const w = itemW(d);
    const appear = Math.max(0, Math.min(1, c.openU));
    const closeFade = 1 - c.closeU;
    const renaming = it.renameAt !== undefined && it.renameTo && t >= it.renameAt / FPS && t < it.renameAt / FPS + 0.7;
    const k = renaming ? (t - it.renameAt / FPS) / 0.7 : 1;
    items.push(
      <div
        key={it.key}
        style={{
          position: 'absolute',
          right: 48,
          top: c.y - c.fullH / 2,
          width: w,
          height: c.fullH,
          opacity: appear * closeFade * (it.planned ? 0.85 : 1),
          transform: `scale(${(0.6 + 0.4 * appear) * c.fs})`,
          transformOrigin: 'right center',
        }}
      >
        {renaming ? (
          <div style={{position: 'relative', width: w, height: c.fullH}}>
            <div style={{position: 'absolute', right: 0, top: 0, opacity: 1 - k}}>
              <Badge kind="text" label={it.label} color={it.color} />
            </div>
            <div style={{opacity: k}}>
              <Badge kind={it.renameTo.kind ?? 'text'} label={it.renameTo.label} color={it.color} />
            </div>
          </div>
        ) : (
          <Badge kind={d.kind} label={d.label} color={it.color} planned={it.planned} />
        )}
      </div>,
    );
  }
  return <div style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>{items}</div>;
};
