# #1305 伪测试重写第九批：trash_admin_hint_855 与 probe_summary_972

时刻：2026-12-14T18:18Z。动手前已读共享区 coding-discipline.md
执行卡（解码 11090B，sha256
90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据

#1267 B 类优先队列（src_asserts 降序，中转 task-1267/report.md.b64
解码 6045B，sha256
14d8501434c3218bc8d81f8fe4187a39fcf9e71844dbf305b02ec5ac3b084585，
队列行 56-57）逐项核对已重写跳过名单：#1272（accent_scope_861/
diagnosis_ui/428）、#1276（385/channels_ui_712）、#1282
（button_states_858/channel_threads_ui）、#1290（410/usage_spike）、
#1294（changelog_930/gate_release_ui）、#1297（fix_batch1_936/
topic_check_ui_730）、#1301（overview_avatar/test_408）全部跳过；
队列中其后下两件未重写者为：
tests/test_console_trash_admin_hint_855.mjs（src_asserts 23）、
tests/test_console_probe_summary_972.mjs（src_asserts 22）。原件自
fleet-ws 镜像 vm-workspace/muse-fleet/tests/ 取回：trash 4027B
sha256 0e83b4bbfe718cebbf74cde8d40b07cad44944ec249f91252723b94be05577ea；
probe 6837B sha256
6dfb692a160c165c2fead5be2b0c6bd1dfc1c53dd35c563ce031450f818fb707。
被测现网 v191（console-v191.html.b64 解码）526787B sha256
d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf。
原测试文件未删未改，未改现网、未部署。

## 逐件伪在哪

- trash_admin_hint_855：从不执行被测函数，13 项全为源码/文案
  字面量断言，且钉死 localStorage 出现次数基线 2；现网写令牌、
  草稿、已读等功能演进后对 v191 实跑 13 过 1 红（localStorage
  基线项），与「管理令牌不进浏览器」规格无关，属变更探测器。
- probe_summary_972：模型行为断言在位，但夹带接线源码字面量、
  异常区类目字面量与行内样式位置断言；现网换行样式已移入 CSS
  规则，对 v191 实跑 18 过 1 红（ov-probe-summary 行内
  overflow-wrap 项），规格没坏测试先红。

## 重写（rewritten/，定位含 CONSOLE_HTML 与 ../console/console.html 回退）

- test_console_trash_admin_hint_855_spec.mjs（8349B，sha256
  e490f640a75e89506535bca0798c9b43baa53953dacfc3355b199a798db28059）
  4 项：提示型清除只提示不发请求不碰存储（普通/空/恶意路径，
  含管理令牌头名/环境变量名不出现的安全负面）、列表渲染恢复
  与清除同行且清除标明需令牌/路径转义/空与未载状态、恢复
  取消确认不发请求而确认后编码路径 POST 并刷新/失败提示、
  列表刷新成功渲染而非数组与 HTTP 失败进错误态。
- test_console_probe_summary_972_spec.mjs（10643B，sha256
  3228c88097dda6cbbe2d9178d43561b1864a7e27b2f497143de9a9263826804f）
  5 项：三服务数值一位小数与 JST 时刻手算、过期边界（恰
  2 小时不算/超 1ms 算/未来不算）、阈值边界（恰 1000/500
  不标红、任一超限标红且异常计数、样本不足不计数）、样本
  不足不编假数字与缺失/坏 JSON/非法数值显示未知、加载读
  固定文件渲染并刷新异常区/失败显示未知/旧请求不覆盖新结果。
期望均手算构造（新路径、新数值、新时刻、编码与计数手算），
未抄实现输出。

## 实测与变异（run.log，3119B，sha256
bd3a9ccc7c5fcfb36525483d738334a98fa89df9e3537102e7fd1a421af1fe0e）

原件对 v191 各 1 红（上文，exit 1）。重写两件对 v191 分别
4 项、5 项全过 exit 0。变异：trash 在 purgeWsTrash 内插入
apiFetch DELETE 清除请求 → 3 过 1 红；probe 阈值改含等号
（>=1000/>=500）→ 4 过 1 红；恢复 v191 后两件均 exit 0。
规格与现行行为相悖处未发现（localStorage 计数与行内样式
位置为实现演进，按行为规格断言而非旧字面量）。

## 未搬运（明说）

trash 回收站区块静态说明段/工具栏行数与页面高度护栏、内联
JS 可编译检查未搬运（结构/高度属变更探测器，函数行为已以
桩实跑覆盖）；probe 总览行元素存在与 390 换行样式、异常区
类目接线与未知时不进正常计数行的源码字面量未搬运（加载与
渲染行为、异常计数本身已实跑覆盖，异常区 UI 接线不在本件
函数内）。

## 编码纪律自查

只读核查：不删文件、不改现网、不动主人账号、密钥不进
报告；不覆盖原测试；从规格出题含负面与边界；变异验红
恢复绿；未搬运明说；交付报告原文+.b64、run.log、rewritten
两件双路（中转 task-1305/ 与 fleet-ws 同路径）读回核 sha
一致（数字见 bus 回报）。
