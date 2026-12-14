// 相机视图预设（map-space px）——按项目底图 bbox 标定（下面 cx/cy 是占位，务必改）。
// 单独成文件：shots/scenes.js 与 metro/SceneShot.jsx 共用，且不引入 React（脚本可 import 校验）。
// cx/cy 一般取底图中心；scale 是 map-space -> 屏幕的放大倍数（1.0 = 1:1 像素）。
export const VIEWS = {
  city: {cx: 0, cy: 0, scale: 2.0}, // 核心区（早期年代）
  cityWide: {cx: 0, cy: 0, scale: 1.2}, // 已运营线网全貌
  planning: {cx: 0, cy: 0, scale: 1.0}, // 含在建线
  full: {cx: 0, cy: 0, scale: 0.92}, // 全要素收尾
};
