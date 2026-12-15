# #1422 伪测试重写第三十二批：state_slim 与 table_rows_864

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1417 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_state_slim.mjs（C 类 1，11905B，
sha256 71da7afb2d026808c5461243bf8bd1715765ddea78a47c165a6d5352728b8d9d，与 inventory 11905 一致）与
tests/test_console_table_rows_864.mjs（B 类 11，6431B，
sha256 0ef27be61a86d56444b6926e4c9adcceb08acf63441b75f56f6ee71101613c55，与 inventory 6431 一致）。
前端 console 真源仍 console-v191（共享区清单无更高版；
解码 526787B sha256 d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf）；服务端取共享区最高版
server-v128.mjs.b64 解码 451523B sha256 a8221db4ab92017f3ff066c5ddae4e9d6af61a3f749b4535fe75fdc16609b395
（文件头自述为候选、基于 server v126，此为转述文件头）。
重写缺省路径指向仓库真实布局 ../console/server.mjs 与
../console/console.html。原测试未删未改，未改现网、
未部署、未动主人账号、未改控制台 UI、密钥不进报告。
队列其后下两件：test_console_task_card_durations.mjs
（B+C 类 11）、test_console_task_copy_ref_957.mjs（B 类 4）。

## 逐件伪在哪（实跑见 run.log）
- state_slim：绑已不存在的 server-state-slim.mjs/v59
  基线布局、31 任务/200 文件/seq 3598 精确计数、
  relayFiles 体积占比与大文件计时；原件缺
  server-state-slim.mjs exit 1。且现行 relayFiles 已
  改摘要，原件全量数组断言与现规格不符。
- table_rows_864：绑 console-v112.html 历史文件名与
  8px/1.55/令牌名/十六进制集合精确值；拼接同选择器
  规则后取首条声明，后覆写被无视——对 console-v191
  实跑 15 通过/2 失败，其中 8px 项假绿（有效值已
  覆写为 9px）；缺省路径原件 exit 1。

## 重写（rewritten/，缺省 ../console/server.mjs、../console/console.html）
- test_console_state_slim_spec.mjs（8339B，sha256
  63ceea6d73eba55caff396f913a469a730a7a961f1ba031b4173f12ddae25146）6 项：counts 手算 2/1/22/1/26 与 done 倒序
  截 20、评审 pending/approved 与 result 截 120 及
  claim/work 秒手算、成员墙排除 console/归档与
  online/present 阈值、messages urgent 在前倒序截 10
  与 events 末 25、urgency 过滤与未知过滤回空、空
  数据/缺字段负面。期望手算不抄实现输出。
- test_console_table_rows_864_spec.mjs（6270B，sha256
  f827e14a5768eebf4e230497556ed447300b06f08a5c057a3f1951685c8112e8）6 项：按 CSS 级联取最后声明，data/kv 四者
  上下内边距对称一致与 line-height 一致、文件行/
  usage 对称且 line-height 与表格一致、斑马/悬停/
  is-new 底色不同且次序优先、表头 nowrap 与行底色
  只用令牌/transparent、合成 CSS 验后覆写胜与简写
  展开、内联 JS 可编译。不绑具体像素/令牌名。

## 实测与变异（run.log，438B，sha256 4608a1263c0ee1271e347e3bf499482e7897c53e55c0bb71bc2df7c5e1cf4bef）
原件 slim exit 1、rows exit 1（对 v191 为 15/2）。
重写 6+6=12 全过。变异：done slice 20→19 → 1 红；
有效 td padding 9px→7px → 1 红；恢复 12/12 全过。

## 未搬运（明说）
- slim 解析缓存读次、reviews 每请求读次、大文件
  计时与 HTTP 层未搬运，只测 buildStateFromData
  投影规格；档案/停派/用量/文件摘要/工作区列表为桩。
- rows 具体像素/令牌/十六进制集合与全站 td/th 全
  扫描未搬运，只测统一性不变量与级联次序。
- 观察未断言：v191 文件行上下内边距 8px 与表格
  有效值 9px 不一致，usage 表 8px 亦然；规格是否
  仍要求全站同一像素未定，未写进断言。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只抽纯函数/解析 CSS+桩，
  无真实密钥，测试只用 FAKE 桩数据。
- 异常不崩：空数据、缺字段、未知 urgency 过滤、
  缺失选择器与合成 CSS 负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列
  与 inventory 字节/sha 核对，console/server 版本
  查共享区清单，缺省路径核为真实布局。
- 测试负面/边界/变异：见上，变异各一处变红、恢复
  转绿，期望值手算/不变量，不抄实现输出。
- 真源/基线 sha：见取件依据。交付 task-1422/
  report.md、run.log、rewritten/ 两件原文+.b64
  双路（中转+fleet-ws 同路径），读回核字节/sha 一致。
