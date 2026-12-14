import React from 'react';
import {AbsoluteFill, Composition, Freeze, Sequence} from 'remotion';
import {Main, } from './Main.jsx';
import {FontsGate} from './fonts.jsx';
import {MoonPhaseDisk, MoonSurface, SunEarthMoon, SolarTermRing} from './components/index.js';
import {COLORS, FPS, HEIGHT, WIDTH} from './theme.js';
import {DURATION, SHOTS} from './data/timeline.js';
import {SHOT_COMPONENTS} from './shots/index.js';

// Smoke/Grid 为 QA 专用合成：Smoke 各镜头首帧（查运行时错误），
// Grid 各镜头中段冻结帧（查布局），渲染后用 ffmpeg 每 4 帧抽图目检。
const Smoke = () => (
  <AbsoluteFill style={{backgroundColor: COLORS.bg}}>
    <FontsGate>
      {SHOT_COMPONENTS.map((S, i) => (
        <Sequence key={i} from={i * 4} durationInFrames={4} name={`smoke${i + 1}`}>
          <S />
        </Sequence>
      ))}
    </FontsGate>
  </AbsoluteFill>
);

const Grid = () => (
  <AbsoluteFill style={{backgroundColor: COLORS.bg}}>
    <FontsGate>
      {SHOT_COMPONENTS.map((S, i) => (
        <Sequence key={i} from={i * 4} durationInFrames={4} name={`grid${i + 1}`}>
          <Freeze frame={Math.floor((SHOTS[i].end - SHOTS[i].start) / 2)}>
            <S />
          </Freeze>
        </Sequence>
      ))}
    </FontsGate>
  </AbsoluteFill>
);

const AnchorFrame = ({children}) => (
  <AbsoluteFill style={{backgroundColor: COLORS.bg, justifyContent: 'center', alignItems: 'center'}}>
    <FontsGate>
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>{children}</AbsoluteFill>
    </FontsGate>
  </AbsoluteFill>
);

export const RemotionRoot = () => (
  <>
    <Composition id="Main" component={Main} durationInFrames={DURATION} fps={FPS} width={WIDTH} height={HEIGHT} />
    <Composition id="Smoke" component={Smoke} durationInFrames={SHOT_COMPONENTS.length * 4} fps={FPS} width={WIDTH} height={HEIGHT} />
    <Composition id="Grid" component={Grid} durationInFrames={Math.max(700, ...SHOTS.map((s) => Math.floor((s.end - s.start) / 2) + 4))} fps={FPS} width={WIDTH} height={HEIGHT} />
    <Composition id="AnchorMoonDisk" component={() => <AnchorFrame><MoonPhaseDisk phase={0.35} size={760} /></AnchorFrame>} durationInFrames={1} fps={FPS} width={1080} height={1080} />
    <Composition id="AnchorSunEarthMoon" component={() => <AnchorFrame><SunEarthMoon orbitPhase={0.32} /></AnchorFrame>} durationInFrames={1} fps={FPS} width={WIDTH} height={HEIGHT} />
    <Composition id="AnchorSolarTermRing" component={() => <AnchorFrame><SolarTermRing rotation={0} litProgress={1} size={880} /></AnchorFrame>} durationInFrames={1} fps={FPS} width={1080} height={1080} />
    <Composition id="AnchorMoonSurface" component={() => <AnchorFrame><MoonSurface drift={12} size={1000} /></AnchorFrame>} durationInFrames={1} fps={FPS} width={1080} height={1080} />
  </>
);
