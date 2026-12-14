// 时间轴数据模板 —— 每支视频只需改这一个文件的数据
// 帧率 30fps；duration = 总帧数（12600 = 7 分钟）
export const FPS = 30;
export const DURATION = 12600;

// 镜头表：id / 起止帧 / 一句话说明（供 QA 与分镜表使用）
export const SHOTS = [
  {id: 1, start: 0, end: 360, label: '开场：示例镜头'},
  // ... 按分镜表逐镜填写
];

// 台词段落表：字幕按段内文本量比例分配帧；
// duration: 可选，钉死该句时长（用于字幕必须与画面动作对齐的场合）
// quote: 金句卡（金色书法、独立成行、整句一卡、手动断行每行≤16字）
// final: 终句（比金句更大一号）
export const SEGMENTS = [
  {
    id: 'seg1',
    start: 0,
    end: 750,
    lines: [
      {text: '第一句台词。', duration: 120},
      {text: '第二句台词，按标点自动切分为≤16字的字幕条。'},
      {text: '金句独立成行，最多每段一句，全片≤8句。', quote: true},
    ],
  },
  // ... 每段落一个 SEGMENT，start/end 与镜头组边界对齐
];
