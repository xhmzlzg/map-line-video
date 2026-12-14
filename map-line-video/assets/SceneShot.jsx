import React from 'react';
import {AbsoluteFill, useCurrentFrame, interpolate} from 'remotion';
import {FONT} from '../theme.js';
import {MapCanvas} from './MapCanvas.jsx';
import {VIEWS} from './viewdefs.js';

// 单镜装配：相机（连续相机函数优先）/ 日期·标题·角标 / 文字入出镜淡入淡出。
// config.duration 必须传（= end-start），文字收尾淡出靠它；主渲染与 Smoke/Grid 共用。


export {VIEWS};

export const SceneShot = ({config}) => {
  const f = useCurrentFrame();
  // config.start = 镜头在全片中的起始帧（Smoke/Grid 合成里也用它求全局帧）
  const global = (config.start ?? 0) + f;

  // 全片连续相机：shots/index.js 注入连续相机函数；缺省时退回单镜逻辑
  let view;
  if (config.cameraFn) {
    view = config.cameraFn(global);
  } else {
    view = config.view ?? VIEWS.city;
    if (config.viewFn) {
      view = config.viewFn(f, global);
    } else if (config.zoom) {
      const {from: v0, to: v1, at = [0, 200]} = config.zoom;
      const t = interpolate(f, at, [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      view = {
        cx: v0.cx + (v1.cx - v0.cx) * t,
        cy: v0.cy + (v1.cy - v0.cy) * t,
        scale: v0.scale + (v1.scale - v0.scale) * t,
      };
    }
  }

  // shot-1 base map fade-in
  const mapOpacity = config.fadeIn
    ? interpolate(f, [0, 70], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
    : 1;

  const plannedProgress =
    typeof config.plannedProgress === 'function' ? config.plannedProgress(f) : config.plannedProgress ?? 1;
  // 在建线高亮：数字（所有在建线）或 {ref:intensity}（只高亮合并后的那条线）
  const plannedGlow =
    typeof config.plannedGlow === 'function' ? config.plannedGlow(f) : config.plannedGlow ?? 0;
  const date = typeof config.date === 'function' ? config.date(f) : config.date;

  // —— 文字层平滑：入镜淡入、出镜淡出（配合全片连续相机，避免文字突变）——
  const D = config.duration ?? 0;
  const textFade = (in0, in1) => {
    const a = interpolate(f, [in0, in1], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
    const b = D > 0 ? interpolate(f, [D - 24, D - 8], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}) : 1;
    return a * b;
  };
  // 镜内日期换值（如 2021.4.15→2021.7.1）：先淡出旧值再淡入新值
  let dateSwapFade = 1;
  if (typeof config.date === 'function') {
    let outDist = 40;
    let inSince = 40;
    for (let k = 1; k <= 32; k++) {
      if (config.date(f + k) !== date) {
        outDist = k;
        break;
      }
    }
    for (let k = 1; k <= 32; k++) {
      if (f - k < 0) break;
      if (config.date(f - k) !== date) {
        inSince = k;
        break;
      }
    }
    dateSwapFade = Math.min(Math.max(0, Math.min(1, outDist / 10)), Math.max(0, Math.min(1, inSince / 10)));
  }

  // —— 整线加粗高亮（更名/事件强调）——
  // 配置：{ref | refs:[...], from, to, fade?}；refs 用于支线与主线同亮的场合（如 ['3','3z']）
  // 强度 0..1 两端各用 fade 帧平滑进出，只改线宽与辉光，不改线路颜色
  const hlCfg = config.highlightLine;
  const hlRefs = hlCfg ? (hlCfg.refs ?? (hlCfg.ref ? [hlCfg.ref] : [])) : [];
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const highlightLine = hlCfg
    ? (ref) => {
        if (!hlRefs.includes(ref)) return 0;
        const fade = hlCfg.fade ?? 30;
        return Math.min(clamp01((f - hlCfg.from) / fade), clamp01((hlCfg.to - f) / fade));
      }
    : undefined;

  // 更名牌：与整线加粗同步淡入淡出（旧名划线 → 新名高亮）
  let badge = null;
  if (config.lineBadge) {
    const b = config.lineBadge;
    const o = Math.min(clamp01((f - b.from) / 18), clamp01((b.to - f) / 18));
    if (o > 0) {
      badge = (
        <div
          style={{
            position: 'absolute',
            left: 64,
            top: 205,
            maxWidth: 900,
            boxSizing: 'border-box',
            padding: '12px 22px 12px 20px',
            backgroundColor: 'rgba(6,10,26,0.72)',
            borderLeft: `5px solid ${b.color ?? '#E8C57A'}`,
            borderRadius: 10,
            boxShadow: '0 8px 30px rgba(6,10,26,0.45)',
            opacity: o,
          }}
        >
          {b.kicker && (
            <div style={{fontFamily: FONT.body, fontSize: 19, letterSpacing: 2, color: '#A9B2C8', lineHeight: 1.35}}>
              {b.kicker}
            </div>
          )}
          {(b.rows ?? []).map((r, i) => (
            <div key={i} style={{display: 'flex', alignItems: 'baseline', gap: 10, lineHeight: 1.35, marginTop: i === 0 ? 2 : 0}}>
              <span style={{fontFamily: FONT.body, fontSize: 23, color: '#8E97AC', textDecoration: 'line-through', textDecorationThickness: 2}}>
                {r.old}
              </span>
              <span style={{fontFamily: FONT.body, fontSize: 22, color: '#E8C57A'}}>→</span>
              <span style={{fontFamily: FONT.body, fontSize: 28, fontWeight: 700, color: '#F5F1E8', letterSpacing: 1}}>
                {r.next}
              </span>
            </div>
          ))}
          {b.sub && (
            <div style={{fontFamily: FONT.body, fontSize: 18, color: '#8E97AC', lineHeight: 1.4, marginTop: 4}}>{b.sub}</div>
          )}
        </div>
      );
    }
  }

  // 事件牌：封站/恢复/开通/线网汇总等「单点事件」用，比更名牌更适合讲一句话。
  // **主题色 = 本镜对应线路的标志色**（b.color）；没给才退回 tone
  // （open 绿 / closed 红 / 其余金）。整片同一张牌忽绿忽红最扎眼，用户点名过。
  let evBadge = null;
  if (config.eventBadge) {
    const b = config.eventBadge;
    const o = Math.min(clamp01((f - (b.from ?? 60)) / 18), clamp01(((b.to ?? (config.duration ?? 0) - 30) - f) / 18));
    if (o > 0) {
      const tone = b.tone === 'closed' ? '#D96B5A' : b.tone === 'open' ? '#6FBF8B' : '#E8C57A';
      const accent = b.color ?? tone;
      evBadge = (
        <div
          style={{
            position: 'absolute',
            left: 64,
            top: b.top ?? 205,
            maxWidth: b.maxWidth ?? 900,
            boxSizing: 'border-box',
            padding: '12px 22px 12px 20px',
            backgroundColor: 'rgba(6,10,26,0.74)',
            borderLeft: `5px solid ${accent}`,
            borderRadius: 10,
            boxShadow: '0 8px 30px rgba(6,10,26,0.45)',
            opacity: o,
          }}
        >
          <div style={{fontFamily: FONT.body, fontSize: 19, letterSpacing: 2, color: accent, lineHeight: 1.35}}>{b.kicker}</div>
          <div style={{fontFamily: FONT.body, fontSize: 29, fontWeight: 700, color: '#F5F1E8', letterSpacing: 1, lineHeight: 1.3, marginTop: 2}}>
            {b.title}
          </div>
          {b.sub && <div style={{fontFamily: FONT.body, fontSize: 18, color: '#A9B2C8', lineHeight: 1.4, marginTop: 3}}>{b.sub}</div>}
        </div>
      );
    }
  }

  return (
    <AbsoluteFill>
      <AbsoluteFill style={{opacity: mapOpacity}}>
        <MapCanvas
          frame={global}
          view={view}
          planned={config.planned}
          plannedProgress={plannedProgress}
          plannedGlow={plannedGlow}
          highlight={config.highlight ? (st) => config.highlight(st, f) : undefined}
          highlightLine={highlightLine}
        />
      </AbsoluteFill>
      {date && (
        <div
          style={{
            position: 'absolute',
            top: 52,
            left: 64,
            fontFamily: FONT.mono,
            fontWeight: 700,
            fontSize: 84,
            color: '#FFFFFF',
            textShadow: '0 0 34px rgba(245,241,232,0.35), 0 4px 26px rgba(6,10,26,0.95)',
            opacity: textFade(6, 26) * dateSwapFade,
          }}
        >
          {date}
        </div>
      )}
      {config.title && (
        <div
          style={{
            position: 'absolute',
            top: 158,
            left: 67,
            fontFamily: FONT.body,
            fontWeight: 700,
            fontSize: 34,
            letterSpacing: 4,
            color: '#C9D2E8',
            textShadow: '0 2px 18px rgba(6,10,26,0.9)',
            opacity: textFade(10, 30),
          }}
        >
          {config.title}
        </div>
      )}
      {config.note && (
        <div
          style={{
            position: 'absolute',
            right: 56,
            top: 56,
            fontFamily: FONT.body,
            fontSize: 26,
            color: 'rgba(201,210,232,0.75)',
            textShadow: '0 2px 14px rgba(6,10,26,0.9)',
            opacity: textFade(10, 30),
          }}
        >
          {config.note}
        </div>
      )}
      {badge}
      {evBadge}
    </AbsoluteFill>
  );
};
