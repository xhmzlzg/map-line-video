import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {COLORS} from '../theme.js';

export const rand = (seed) => {
  let t = seed + 0x6d2b79f5;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const Camera = ({scale = 1, x = 0, y = 0, rotate = 0, children, style}) => (
  <AbsoluteFill
    style={{
      justifyContent: 'center',
      alignItems: 'center',
      transform: `translate(${x}px, ${y}px) scale(${scale}) rotate(${rotate}deg)`,
      transformOrigin: 'center center',
      ...style,
    }}
  >
    {children}
  </AbsoluteFill>
);

export const StarField = ({count = 130, opacity = 1}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity}}>
      {new Array(count).fill(0).map((_, i) => {
        const x = rand(i * 3 + 1) * 100;
        const y = rand(i * 3 + 2) * 100;
        const size = 1 + rand(i * 3 + 3) * 2.4;
        const speed = 0.012 + rand(i * 7) * 0.03;
        const phase = rand(i * 11) * Math.PI * 2;
        const tw = 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(frame * speed + phase));
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: `${x}%`,
              top: `${y}%`,
              width: size,
              height: size,
              borderRadius: '50%',
              background: COLORS.text,
              opacity: tw,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

export const Vignette = () => (
  <AbsoluteFill
    style={{
      background:
        'radial-gradient(ellipse at center, rgba(6,10,26,0) 52%, rgba(6,10,26,0.55) 100%)',
      pointerEvents: 'none',
    }}
  />
);

export const NumberJitter = ({value, until, seed = 0, style}) => {
  const frame = useCurrentFrame();
  const digits = String(value).split('');
  return (
    <span style={{fontVariantNumeric: 'tabular-nums', ...style}}>
      {digits.map((d, i) => {
        if (frame >= until + i * 4 || !/\d/.test(d)) return <span key={i}>{d}</span>;
        const r = Math.floor(rand(frame * 13 + i * 31 + seed * 137) * 10);
        return <span key={i}>{r}</span>;
      })}
    </span>
  );
};
