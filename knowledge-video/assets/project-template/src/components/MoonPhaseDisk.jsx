import React from 'react';
import {COLORS} from '../theme.js';

const LIT = '#F2E8CF';
const DARK = '#141C38';

const halfDisc = (r, sweep) => `M 0 ${-r} A ${r} ${r} 0 0 ${sweep} 0 ${r} Z`;
const halfEllipse = (rx, r, sweep) => `M 0 ${-r} A ${rx} ${r} 0 0 ${sweep} 0 ${r} Z`;

export const MoonPhaseDisk = ({phase, size = 240, glow = true}) => {
  const r = size / 2;
  const t = phase * Math.PI * 2;
  const cosT = Math.cos(t);
  const litRight = t < Math.PI;
  const rx = Math.abs(cosT) * r;
  const crescent = cosT > 0;
  const unlitSweep = litRight ? 0 : 1;
  const bulgeRight = (crescent && litRight) || (!crescent && !litRight);
  const termSweep = bulgeRight ? 1 : 0;
  const termFill = crescent ? DARK : LIT;

  return (
    <svg
      width={size + 40}
      height={size + 40}
      viewBox={`${-(r + 20)} ${-(r + 20)} ${size + 40} ${size + 40}`}
      style={glow ? {filter: 'drop-shadow(0 0 26px rgba(232,197,122,0.35))'} : undefined}
    >
      <defs>
        <radialGradient id="moonLit" cx="38%" cy="34%" r="75%">
          <stop offset="0%" stopColor="#FBF4DE" />
          <stop offset="100%" stopColor="#D9C9A2" />
        </radialGradient>
        <radialGradient id="moonDark" cx="45%" cy="42%" r="80%">
          <stop offset="0%" stopColor="#1B2547" />
          <stop offset="100%" stopColor="#0D1330" />
        </radialGradient>
      </defs>
      <circle r={r} fill="url(#moonLit)" />
      <g opacity="0.16" fill="#8A7B5A">
        <circle cx={-r * 0.32} cy={-r * 0.28} r={r * 0.16} />
        <circle cx={r * 0.3} cy={-r * 0.1} r={r * 0.11} />
        <circle cx={r * 0.08} cy={r * 0.42} r={r * 0.19} />
        <circle cx={-r * 0.45} cy={r * 0.3} r={r * 0.1} />
        <circle cx={r * 0.52} cy={r * 0.5} r={r * 0.08} />
      </g>
      {rx >= r - 0.5 ? (
        crescent ? (
          <circle r={r} fill="url(#moonDark)" />
        ) : null
      ) : (
        <React.Fragment>
          <path d={halfDisc(r, unlitSweep)} fill="url(#moonDark)" />
          <path d={halfEllipse(rx, r, termSweep)} fill={termFill === DARK ? 'url(#moonDark)' : 'url(#moonLit)'} />
        </React.Fragment>
      )}
      <circle r={r} fill="none" stroke="rgba(245,241,232,0.12)" strokeWidth="1.5" />
    </svg>
  );
};

export const MoonSurface = ({drift = 0, size = 1400}) => {
  const craters = [
    [-0.25, -0.2, 0.13],
    [0.18, -0.32, 0.09],
    [0.3, 0.12, 0.16],
    [-0.12, 0.28, 0.11],
    [-0.42, 0.12, 0.07],
    [0.05, -0.05, 0.06],
    [0.44, -0.12, 0.05],
    [-0.3, -0.42, 0.05],
  ];
  return (
    <svg width={size} height={size} viewBox="-0.5 -0.5 1 1">
      <defs>
        <radialGradient id="surfLit" cx="36%" cy="30%" r="85%">
          <stop offset="0%" stopColor="#F4EBD3" />
          <stop offset="70%" stopColor="#C9B88F" />
          <stop offset="100%" stopColor="#6E6248" />
        </radialGradient>
      </defs>
      <g transform={`rotate(${drift})`}>
        <circle r={0.48} fill="url(#surfLit)" />
        {craters.map(([x, y, rad], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={rad} fill="rgba(120,102,70,0.35)" />
            <circle cx={x - rad * 0.15} cy={y - rad * 0.15} r={rad * 0.8} fill="rgba(255,246,220,0.18)" />
          </g>
        ))}
      </g>
    </svg>
  );
};
