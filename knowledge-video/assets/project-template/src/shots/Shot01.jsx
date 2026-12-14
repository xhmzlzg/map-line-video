import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {COLORS, FONT} from '../theme.js';
import {Camera, StarField} from '../components/index.js';

// 示例镜头：手写标题逐字浮现 + 缓推。
// 所有镜头用 useCurrentFrame()（Sequence 内为局部帧），组件自带钳制（extrapolate clamp）。
export const Shot01 = () => {
  const f = useCurrentFrame();
  const zoom = interpolate(f, [0, 360], [1, 1.06]);
  return (
    <AbsoluteFill style={{background: COLORS.bgDeep, justifyContent: 'center', alignItems: 'center'}}>
      <StarField />
      <Camera scale={zoom}>
        <div style={{fontFamily: FONT.hand, fontSize: 150, color: COLORS.text, opacity: interpolate(f, [20, 80], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
          一年有 __ 天
        </div>
      </Camera>
    </AbsoluteFill>
  );
};
