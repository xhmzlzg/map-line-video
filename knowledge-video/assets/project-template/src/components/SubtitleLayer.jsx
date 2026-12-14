import React, {useMemo} from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {SEGMENTS} from '../data/timeline.js';
import {buildCues} from '../data/cues.js';
import {COLORS, FONT} from '../theme.js';

export const SubtitleLayer = () => {
  const frame = useCurrentFrame();
  const cues = useMemo(() => buildCues(SEGMENTS), []);
  const cue = cues.find((c) => frame >= c.start && frame < c.end);
  if (!cue) return null;

  const fadeIn = interpolate(frame, [cue.start, cue.start + 6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(frame, [cue.end - 6, cue.end], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opacity = Math.min(fadeIn, fadeOut);

  const isQuote = cue.quote || cue.final;

  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          ...(isQuote
            ? {top: '56%'}
            : {bottom: 56}),
          display: 'flex',
          justifyContent: 'center',
          opacity,
        }}
      >
        <div
          style={
            isQuote
              ? {
                  fontFamily: FONT.hand,
                  fontSize: cue.final ? 68 : 62,
                  lineHeight: 1.55,
                  color: COLORS.gold,
                  textAlign: 'center',
                  whiteSpace: 'pre-line',
                  textShadow: '0 0 32px rgba(232,197,122,0.45), 0 2px 14px rgba(6,10,26,0.9)',
                  maxWidth: 1500,
                }
              : {
                  fontFamily: FONT.body,
                  fontSize: 44,
                  lineHeight: 1.5,
                  color: COLORS.text,
                  textAlign: 'center',
                  whiteSpace: 'pre-line',
                  backgroundColor: 'rgba(6,10,26,0.55)',
                  borderRadius: 14,
                  padding: '14px 34px',
                  maxWidth: 1420,
                  textShadow: '0 2px 10px rgba(6,10,26,0.8)',
                }
          }
        >
          {cue.text}
        </div>
      </div>
    </AbsoluteFill>
  );
};
