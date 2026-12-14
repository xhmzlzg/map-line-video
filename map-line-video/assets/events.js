// 事件数据模板（全部为全片全局帧，@60fps）
// 先排 timeline.js 的 SHOTS（每镜 start/end），再把事件帧对齐到镜头起点；
// 求值全部在 metro/world.js，本文件只存数据。
//
// —— SPANS（线段：一条线的某一段）——
//   id            唯一 id（camera/verify 按 id 找段）
//   ref           线号（对应 mapdata.LINES[].ref）
//   from / to     按站名切片（站序与 t 来自 mapdata）
//                 **方向即动画方向：from = 已建成端（绘制头起点），to = 本次新增端。**
//                 延长段必须从既有端向外画，别从新端倒着连回既有段（用户点名过）。
//                 首通段（此前无此线）从规划起点画即可。
//   born / draw   首次绘制起点帧 / 绘制时长帧（0 = 整段瞬现，一般别用）
//   hist          [{from, color, draw?, retract?}] 颜色/可见性历史：
//                   color: '1'..'9' 正常线色 / 'gray' 停运 / 'hidden' 消失
//                   draw:  该次重画的时长（恢复运营、改线后重画）
//                   retract: 拆除时长（从 to 端向 from 端反向收缩，建造动画的镜像）
//   stops         [{name, u}] 显式站序（旧线/临时段；u = 该站在本段路径上的 0..1 进度）
//   geom          [[x,y],...] 显式几何（旧地面段等，不再按 mapdata 折线切片）
//   obsolete      true = 废弃段，不参与按线终态里程缩放
//   drawShared    true = 与主体共线（如共线段），不重复计里程
//
// 例：
// {id: '1A', ref: '1', from: '北环城路', to: '红嘴子', born: 3850, draw: 420},
// 延长段：蔡大岭端 2014 年已通车，2017 年向河口延长 → from 写既有端（蔡大岭）
// {id: '12B', ref: '12', from: '蔡大岭', to: '河口', born: 9060, draw: 360},
// {id: '3S', ref: '3', from: '芙蓉桥', to: '西安桥', geom: MAPDATA.OLD3.B.polyline,
//  stops: MAPDATA.OLD3.B.stops, born: 0, draw: 0,
//  hist: [{from: 9210, color: 'hidden', retract: 164}]},
// {id: '4m2b', ref: '4', from: '世荣路', to: '天工路', born: 2630, draw: 160,
//  hist: [{from: 11190, color: 'gray'}, {from: 12350, color: '4', draw: 130}]},

export const SPANS = [];

// 终态每线里程（公里，官方口径）——把 OSM 原始长度按线缩放到官方值。
// 不写某条线时该线用原始长度；旧地面废弃段 / drawShared 段不参与。
// 例：export const FINAL_KM = {'1': 18.1, '2': 35.4};
export const FINAL_KM = {};

// —— STATION_EVENTS（站点状态覆盖；不写则按覆盖 span 自动推导）——
//   mode: 'lit' 正常运营 / 'gray' 停运 / 'off' 暂缓未开通（不显示、不计站）/
//         'gone' 废除（14 帧淡出，不计站）
//   首次投用 / 复开（off|gone -> lit）会 12 帧淡入；座标可由覆盖 span 的 stops 重新投影。
// 例：
// {ref: '1', name: '长春站', hist: [{from: 0, mode: 'off'}, {from: 6260, mode: 'lit'}]},
// {ref: '3', name: '芙蓉桥',
//  hist: [{from: 0, mode: 'lit'}, {from: 4510, mode: 'gray'},
//         {from: RET_PASS - 14, mode: 'gone'}, {from: 12660, mode: 'lit'}]},
export const STATION_EVENTS = [];

// —— RENAMES（站名变更动画；from 前显示 old，之后 40 帧交叉淡到 label）——
// {ref, station: 现名, from, old, label: 新名, dur}
// 注意：station 用“最终名/现名”，world.js 以它匹配站；old 只用于显示。
// 例：{ref: '1', station: '北环城路', from: 4600, old: '北环', label: '北环城路', dur: 40},
export const RENAMES = [];

// —— MERGES（同名站合并 / 出站换乘）——
//   a / b: {ref, name, off?}  off = 合并前两站同屏时的预制偏移（px），避免叠成一枚点
//   from: 合并帧；之前分开（可带 off），之后共用一枚换乘站圆点（座标取中点，或 at 指定）
//   link: true = 出站换乘：from 前画两站间虚线（outLinks），from 后合并、虚线消失
//   at: [x,y] 合并点；name: 合并后显示名（两线全称不同时用）
// 例：
// {id: 'ddq', a: {ref: '4', name: '东大桥', off: [0, -3]},
//  b: {ref: '5', name: '东大桥', off: [0, 3]}, from: 17073, link: true},
// {id: 'nhgc', a: {ref: '5', name: '南湖广场（吉大南湖校区）'}, b: {ref: '7', name: '南湖广场'},
//  from: 15930, name: '南湖广场'},
export const MERGES = [];

// —— ROSTER（右侧线路编号列；assets/LineRoster.jsx）——
//   key       唯一键
//   kind      'num'（圆形编号）| 'text'（文字徽标）
//   label     显示文字（数字/线路名/“6二期”等）
//   color     线路标志色
//   open      该徽标开始出现的全局帧（从 0 长出来，0.55s 平滑）
//   order     从上到下的排序（按线路编号/线网顺序）
//   planned   true = 未开通/在建：深色底 + 线色实线环（空心圆），透明度 0.85
//   close     可选；该徽标关闭帧（槽位平滑收回，下方条目上移）。线路被并入其它线时用
//   renameAt / renameTo  可选；线路更名时在 0.7s 内交叉淡化（如“津滨”→“9”）
//   focus     可选；[[起帧, 止帧], ...] 该线被跟拍演示的窗口，窗口内球放大 1.42 倍、
//             下方球被挤得平滑下移。同日多线的止帧必须相同（当日最后一条线的收镜帧）
// 注意：已开通用实心圆，未开通用空心圆；不要给未开通线用实心 + 低透明度，
// 远看会和已开通线混在一起。
// 注意：列里只放“球/短名”，不要挂“在建/待开通/二期北段”之类的说明文字；延伸段归到所属线。
// 注意：运营线的 open 绑到它开通那一帧，不要提前用空心球占位。
// 例：
// {key:'1', kind:'num', label:'1', color:'#C8102E', open:0, order:1},
// {key:'9', kind:'text', label:'津滨', color:'#003DA5', open:120, order:9,
//  renameAt: 900, renameTo: {kind:'num', label:'9'}},
// {key:'6b', kind:'text', label:'6二期', color:'#6C2C90', open:1500, close:4200, order:7},
// {key:'8', kind:'num', label:'8', color:'#A06BD8', open:4200, order:8, planned:true,
//  focus: [[4230, 6180]]},
// // 同日开通的另一条线：止帧与上一条相同（共用收镜时刻）
// {key:'11', kind:'num', label:'11', color:'#F2A900', open:4200, order:11, planned:true,
//  focus: [[5100, 6180]]},
export const ROSTER = [];
