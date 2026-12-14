# #1367 伪测试重写第二十一批：usage_history_932 与 test_435

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2，含测试章节口径）。

## 取件依据（队列如何定）
#1267 inventory.csv B 类按 src_asserts 降序，与本地各批
rewritten/*_spec.mjs 已重写件对照：src_asserts 61 至 16
及 15 的 trash_ui_776 均已有 spec（第二十批 #1362 止于
ws_versions 16/trash_ui_776 15），故下两件为
tests/test_console_usage_history_932.mjs（15，12238B，
sha256 52c3eddc51359cf5bfb1fb7930659ce66da8c767741050646f7dbe835be56fbc）与
tests/test_435.mjs（14，6385B，sha256 3acce26cc69b19aabe00dd11da36a40ca16205c6bfa9b072f0c45645d237b001）。
原件自本地 corpus 镜像取回，字节与 inventory 一致。
被测 v191 526787B sha256
d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf。
原测试未删未改，未改现网、未部署、密钥不进报告。
队列其后至少下两件：test_console_auto_reassign_progress
.mjs（14）、test_console_review_live.mjs（14），其后
test_fleet_send_topic_generic.py（14）。

## 逐件伪在哪（实跑见 run.log）
- usage_history_932：绑交付布局 console/server 缺省
  路径，现行无此文件，ENOENT exit 1；且含服务端纯函数
  与 canvas 桩全段抽取。
- test_435：绑 console-v45/v46 交付件与 fixture，现行
  无此文件，ENOENT exit 1。

## 重写（rewritten/，缺省 ../console/console.html）
- test_console_usage_history_932_spec.mjs（5242B，
  sha256 4977f3b342d947219bbbe8472f1a8267384c3ea6407178071522b8208511dd5a）6 项：记录三形归一、升序与时刻回退、
  坏记录丢弃、键扫描形、单成员隔离/空态、颜色稳定互异
  与未知回退不撞色。
- test_435_spec.mjs（4435B，sha256 5ab4ea633dc0d8ad7d75e9ef18fe46f53a2f0553e7d9dd61c067b276ec227420）6 项：
  detail 与派生句相同只出现一次、含补充保留 detail、
  无该句两行照旧、点数来源优先序与文本解析、过滤/空态、
  转义。

## 实测与变异（run.log，416B，sha256 c9aefd6c969d98ddfd0bca25921b263a3490be981d851b2d1bc093f0970b1ba4）
原件两件均 exit 1。重写 6+6=12 全过。变异：932 排序
升序改降序 → 2 红；435 去重两分支禁用 → 3 红；恢复
12/12 全过。（注：435 只禁 detailIsPts 一分支时另一
分支仍去重不变红，故变异须双分支，报告明说。）

## 未搬运（明说）
- 932 canvas 绘制、服务端历史函数、整段曲线 DOM 桩
  未搬运，只测数据整理/颜色规格。
- 435 基线 v45 对照与 fixture 全量断言未搬运。

## 编码纪律自查
- 新接口鉴权：不适用；只用桩数据，无真实密钥。
- 异常不崩：坏记录/坏时刻/非数字/null 负面实跑。
- 状态文件原子写：不适用。同类调用点：队列按
  inventory 全表对照已重写件定下件，非凭记忆。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1367/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
