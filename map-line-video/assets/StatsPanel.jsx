import React from 'react';
import {useCurrentFrame, interpolate} from 'remotion';
import {FONT} from '../theme.js';
import {statsAt} from './world.js';
import * as SCENES from '../shots/scenes.js';

// 画面上打「在建线路示意」角标（SceneShot 的 note），面板叠加的是演示值；
// 对外口径仍以 world 的运营终态（statsAt）为准，两者都写进 docs。
const plannedBonusAt = (frame) => SCENES.plannedStatsAt?.(Math.max(0, frame)) ?? {km: 0, stations: 0};

// 滚动累计：3 点加权平滑，数字随开通进度滚动；在建部分叠加计划线绘制进度
const sampleAt = (frame) => {
  const base = statsAt(Math.max(0, frame));
  const bonus = plannedBonusAt(Math.max(0, frame));
  return {km: base.km + bonus.km, stations: base.stations + bonus.stations};
};
const smoothStats = (frame) => {
  const a = sampleAt(frame - 16);
  const b = sampleAt(frame - 8);
  const c = sampleAt(frame);
  return {
    km: (a.km + b.km * 2 + c.km * 3) / 6,
    stations: (a.stations + b.stations * 2 + c.stations * 3) / 6,
  };
};

const Stat = ({label, value, unit}) => (
  <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
    <div
      style={{
        fontFamily: FONT.body,
        fontSize: 26,
        color: '#A9B2C8',
        letterSpacing: 4,
      }}
    >
      {label}
    </div>
    <div style={{display: 'flex', alignItems: 'baseline', gap: 10}}>
      <div
        style={{
          fontFamily: FONT.mono,
          fontWeight: 700,
          fontSize: 66,
          color: '#F5F1E8',
          fontVariantNumeric: 'tabular-nums',
          textShadow: '0 2px 18px rgba(6,10,26,0.9)',
        }}
      >
        {value}
      </div>
      <div style={{fontFamily: FONT.body, fontSize: 28, color: '#C9D2E8'}}>{unit}</div>
    </div>
  </div>
);

export const StatsPanel = () => {
  const f = useCurrentFrame();
  const {km, stations} = smoothStats(f);
  return (
    <div
      style={{
        position: 'absolute',
        left: 64,
        top: 400,
        display: 'flex',
        flexDirection: 'column',
        gap: 26,
        backgroundColor: 'rgba(6,10,26,0.55)',
        borderRadius: 16,
        padding: '26px 34px',
        opacity: interpolate(f, [30, 70], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}),
      }}
    >
      <Stat label="运营里程" value={km.toFixed(1)} unit="公里" />
      <Stat label="运营车站" value={String(Math.round(stations))} unit="座" />
    </div>
  );
};
