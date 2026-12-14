import React from 'react';
import {useCurrentFrame, interpolate} from 'remotion';
import {FONT} from '../theme.js';
import {PLANNED_DATA, LINE_COLORS} from './world.js';

// 左下角固定图例：在建线名 + 预计开通年份。
// 核心区线名互相压盖时，不要把 7 个线名硬塞在地图上；地图只保留端点/换乘站名，
// 线名统一放这里，并按 expectOrder（预计开通时间）排序，避免“年份乱序”。
export const PlannedLegend = ({
  fromFrame = 0,
  left = 64,
  top = 838,
  width = 300,
  title = '在建线路 · 预计开通',
  footnote = null,
}) => {
  const f = useCurrentFrame();
  if (f < fromFrame) return null;
  const opacity = interpolate(f, [fromFrame + 10, fromFrame + 30], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const items = [...PLANNED_DATA].sort(
    (a, b) => (a.expectOrder ?? 99) - (b.expectOrder ?? 99) || (a.order ?? 0) - (b.order ?? 0),
  );

  return (
    <div
      style={{
        position: 'absolute',
        left,
        top,
        width,
        boxSizing: 'border-box',
        padding: '12px 16px',
        backgroundColor: 'rgba(6,10,26,0.80)',
        border: '1px solid rgba(169,178,200,0.10)',
        borderRadius: 12,
        boxShadow: '0 8px 30px rgba(6,10,26,0.35)',
        opacity,
      }}
    >
      <div
        style={{
          fontFamily: FONT.body,
          fontSize: 14,
          letterSpacing: 2,
          color: '#A9B2C8',
          marginBottom: 5,
        }}
      >
        {title}
      </div>
      {items.map((p) => (
        <div key={p.ref} style={{display: 'flex', alignItems: 'center', gap: 8, lineHeight: '19px'}}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: LINE_COLORS[p.ref],
              flex: 'none',
            }}
          />
          <span style={{fontFamily: FONT.body, fontSize: 15, color: '#E8EDF8', flex: 1}}>
            {p.label ?? `${p.ref}号线`}
          </span>
          <span style={{fontFamily: FONT.mono, fontSize: 13, color: '#F2C46A'}}>{p.expect}</span>
        </div>
      ))}
      {footnote && (
        <div
          style={{
            fontFamily: FONT.body,
            fontSize: 12,
            color: '#A9B2C8',
            marginTop: 4,
            lineHeight: '16px',
          }}
        >
          {footnote}
        </div>
      )}
    </div>
  );
};
