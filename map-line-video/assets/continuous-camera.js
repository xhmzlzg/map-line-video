// 全片连续相机：镜头之间不硬切（长春项目 36 镜 / 5:15 / 60fps 实测）。
//
// 用法（放在 shots/scenes.js 末尾）：
//   import {buildContinuousCamera} from '../metro/continuous-camera.js';
//   const {CAM_ENTRY, CAM_EXIT, CAM_TRANS, continuousViewAt} =
//     buildContinuousCamera({scenes: SCENES, shots: SHOTS, viewOf: rawViewAt});
//   export {CAM_ENTRY, CAM_EXIT, CAM_TRANS, continuousViewAt};
//
// 关键：viewOf(i, local, global) 必须逐字复刻 SceneShot 的原始求值顺序
// （config.viewFn → config.zoom → config.view），否则“出场视图”取错，镜界必跳。
// shots/index.js 把 continuousViewAt 作为 config.cameraFn 注入每个镜头，
// main / Smoke / Grid 三个合成共用同一函数。
import {lerpView, ease} from './camera.js';

export const buildContinuousCamera = ({scenes, shots, viewOf}) => {
  const dur = shots.map((s) => s.end - s.start);

  // 每镜首帧/末帧的原始视图：镜界混合的两端
  const entry = scenes.map((_, i) => viewOf(i, 0, shots[i].start));
  const exit = scenes.map((_, i) => viewOf(i, dur[i] - 1, shots[i].end - 1));

  // 过渡时长：按屏幕空间位移（约 9px/帧 均速）与缩放变化自适应，夹在 30~120 帧。
  // 60fps 下 30 帧 = 0.5s、120 帧 = 2s；位移大/缩放差大就多给时间。
  const trans = entry.map((b, i) => {
    if (i === 0) return 0;
    const a = exit[i - 1];
    const d = Math.hypot(b.cx - a.cx, b.cy - a.cy) * ((a.scale + b.scale) / 2);
    const dz = Math.abs(b.scale - a.scale);
    return Math.round(Math.max(30, Math.min(120, d / 9 + dz * 120)));
  });

  const shotIndexAt = (g) => {
    for (let i = scenes.length - 1; i >= 0; i--) if (g >= shots[i].start) return i;
    return 0;
  };

  // 全片统一相机入口：主渲染 / Smoke / Grid 共用，输入全局帧
  const continuousViewAt = (global) => {
    const i = shotIndexAt(global);
    const local = global - shots[i].start;
    const raw = viewOf(i, local, global);
    const T = trans[i];
    if (i === 0 || T <= 0 || local >= T) return raw;
    return lerpView(exit[i - 1], raw, ease(Math.min(1, local / T)));
  };

  return {CAM_ENTRY: entry, CAM_EXIT: exit, CAM_TRANS: trans, continuousViewAt};
};
