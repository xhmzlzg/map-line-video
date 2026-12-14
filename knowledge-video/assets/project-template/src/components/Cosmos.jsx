import React from 'react';
import {COLORS} from '../theme.js';

const solveKepler = (M, e) => {
  let E = M;
  for (let i = 0; i < 6; i++) {
    E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  }
  return E;
};

export const SunEarthMoon = ({orbitPhase = 0, width = 1760, height = 1000}) => {
  const cx = width / 2;
  const cy = height / 2;
  const a = 300;
  const b = 240;
  const c = Math.sqrt(a * a - b * b);
  const e = c / a;
  const orbitCx = cx - c;
  const sunX = cx - 640;
  const M = orbitPhase * Math.PI * 2;
  const E = solveKepler(M, e);
  const moonX = orbitCx + a * Math.cos(E);
  const moonY = cy + b * Math.sin(E);
  const sunAngle = Math.atan2(cy - moonY, sunX - moonX);

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <radialGradient id="sunGlow">
          <stop offset="0%" stopColor="#FFE9B0" />
          <stop offset="35%" stopColor="#E8C57A" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#E8C57A" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="earthGrad" cx="32%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#7FB4D8" />
          <stop offset="55%" stopColor="#3E6E96" />
          <stop offset="100%" stopColor="#16294A" />
        </radialGradient>
        <radialGradient
          id="moonGrad"
          cx="50%"
          cy="50%"
          r="62%"
          fx={`${50 + 40 * Math.cos(sunAngle)}%`}
          fy={`${50 + 40 * Math.sin(sunAngle)}%`}
        >
          <stop offset="0%" stopColor="#F6EDD6" />
          <stop offset="55%" stopColor="#C9B88F" />
          <stop offset="100%" stopColor="#4A4436" />
        </radialGradient>
      </defs>

      <ellipse
        cx={orbitCx}
        cy={cy}
        rx={a}
        ry={b}
        fill="none"
        stroke="rgba(245,241,232,0.22)"
        strokeWidth="2"
        strokeDasharray="7 11"
      />
      <circle cx={sunX} cy={cy} r={330} fill="url(#sunGlow)" />
      <circle cx={sunX} cy={cy} r={92} fill="#F6D68B" />
      <circle cx={sunX} cy={cy} r={92} fill="none" stroke="rgba(255,240,200,0.6)" strokeWidth="2" />

      <circle cx={cx} cy={cy} r={78} fill="url(#earthGrad)" />
      <g opacity="0.55">
        <ellipse cx={cx - 24} cy={cy - 18} rx={30} ry={18} fill="#2E7D5B" transform={`rotate(${-18 + orbitPhase * 360} ${cx} ${cy})`} />
        <ellipse cx={cx + 26} cy={cy + 22} rx={22} ry={13} fill="#2E7D5B" transform={`rotate(${-18 + orbitPhase * 360} ${cx} ${cy})`} />
      </g>
      <circle cx={cx} cy={cy} r={78} fill="none" stroke="rgba(180,220,255,0.35)" strokeWidth="2.5" />

      <circle cx={moonX} cy={moonY} r={26} fill="url(#moonGrad)" />
      <circle cx={moonX} cy={moonY} r={26} fill="none" stroke="rgba(245,241,232,0.25)" strokeWidth="1.5" />

      <g fontFamily="Noto Sans SC, sans-serif" fontSize="30" fill={COLORS.dim}>
        <text x={sunX} y={cy + 168} textAnchor="middle">太阳</text>
        <text x={cx} y={cy + 128} textAnchor="middle">地球</text>
        <text x={moonX} y={moonY - 44} textAnchor="middle">月球</text>
      </g>
    </svg>
  );
};

const TERMS = [
  '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露',
  '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至', '小寒', '大寒', '立春', '雨水', '惊蛰',
];

export const SolarTermRing = ({rotation = 0, litProgress = 1, size = 820}) => {
  const r = size / 2 - 90;
  const cx = size / 2;
  const cy = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <g transform={`rotate(${rotation} ${cx} ${cy})`}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(245,241,232,0.16)" strokeWidth="2.5" />
        <circle cx={cx} cy={cy} r={r - 78} fill="none" stroke="rgba(245,241,232,0.09)" strokeWidth="1.5" />
        {TERMS.map((name, i) => {
          const angle = ((i * 15 - 90) * Math.PI) / 180;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          const lx = cx + Math.cos(angle) * (r + 46);
          const ly = cy + Math.sin(angle) * (r + 46);
          const isZhong = i % 2 === 0;
          const lit = i / 24 < litProgress;
          const cardinal = i % 6 === 0;
          return (
            <g key={name} opacity={lit ? 1 : 0.18}>
              <line
                x1={cx + Math.cos(angle) * (r - 16)}
                y1={cy + Math.sin(angle) * (r - 16)}
                x2={cx + Math.cos(angle) * (r + 16)}
                y2={cy + Math.sin(angle) * (r + 16)}
                stroke={isZhong ? COLORS.gold : COLORS.red}
                strokeWidth={isZhong ? 3 : 2}
                opacity="0.8"
              />
              <circle
                cx={x}
                cy={y}
                r={isZhong ? 11 : 6.5}
                fill={isZhong ? COLORS.gold : COLORS.red}
                opacity={isZhong ? 0.95 : 0.85}
              />
              {cardinal ? (
                <text
                  x={lx}
                  y={ly + 8}
                  textAnchor="middle"
                  fontFamily="Ma Shan Zheng, serif"
                  fontSize="38"
                  fill={isZhong ? COLORS.gold : COLORS.text}
                >
                  {name}
                </text>
              ) : null}
            </g>
          );
        })}
      </g>
    </svg>
  );
};
