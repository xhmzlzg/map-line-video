import React from 'react';
import {AbsoluteFill, Sequence, useCurrentFrame} from 'remotion';
import {COLORS} from './theme.js';
import {FontsGate} from './fonts.jsx';
import {StarField, SubtitleLayer, Vignette} from './components/index.js';
import {SHOTS} from './data/timeline.js';
import {SHOT_COMPONENTS} from './shots/index.js';

export const Main = () => {
  return (
    <AbsoluteFill style={{backgroundColor: COLORS.bg}}>
      <FontsGate>
        <StarField />
        {SHOTS.map((s, i) => (
          <Sequence key={s.id} from={s.start} durationInFrames={s.end - s.start} name={`Shot${s.id}-${s.label}`}>
            {React.createElement(SHOT_COMPONENTS[i])}
          </Sequence>
        ))}
        <SubtitleLayer />
        <Vignette />
      </FontsGate>
    </AbsoluteFill>
  );
};
