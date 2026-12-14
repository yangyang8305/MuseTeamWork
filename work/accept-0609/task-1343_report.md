# #1343 伪测试重写第十六批：danger_confirm_995 与 archive_trigger_0949

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1267 audit.json B 类（B-source-text-mixed）按 src_asserts 降序，
接 #1330 第十五批（test_ref_read 19、auto_reassign_live 18）
之后下两件未重写者：
- tests/test_console_danger_confirm_995.mjs（18，6676B，sha256
  5337477a0ac92ddcc70f491795ec9ee5be0c5635f3eb5c3385a9d18a749e3eaa）
- tests/test_console_archive_trigger_0949.mjs（17，6285B，sha256
  9b0ddb2b0f382427b34532f40f6607a20a60c252e0c369ee7b0c922e828d58ae）
原件自本地 corpus 镜像取回（字节与 audit 一致；中转 tests/ 无
此两件原文，archive 另有 task-1179 版 6395B 未采用）。
被测 v191 console.html 526787B sha256
d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf。
原测试未删未改，未改现网、未部署、未删文件、无密钥真值。
队列其后 cleanup_preview_873（17）、liveness_live（17）等。

## 逐件伪在哪（对 v191 实跑，见 run.log）
- danger_confirm_995：前半行为断言没问题，后半为源码正则断言
  各危险入口调用点、守卫在 apiFetch 前的位置、裸 confirm
  计数恰为 1、按钮 disabled 字面量；对 v191 31/31 过，
  脆在实现文本而非规格。
- archive_trigger_0949：模型行为断言外，含元素 id+style
  overflow-wrap 逐字、接线正则、异常区字面量对象断言；
  对 v191 18 过 2 红（总览行元素/异常区接线两项源码断言红，
  判定规格本身未坏）。

## 重写（rewritten/，各 5 项，缺省 ../console/console.html）
- test_console_danger_confirm_995_spec.mjs（3774B，sha256
  fc5d56284c476b7fc9d33a2cf17621d584ff03bbdaf4d24145acb1e157f3621e）
  单对象摘要齐全；无标题/空白/空值占位；超长标题截断总长
  受控；批量逐项；空批量/缺字段不抛错。
- test_console_archive_trigger_0949_spec.mjs（4831B，sha256
  72340fa233fc2e53493a3eaf931dd3206e3980c9389a12381f2f6413cf899df5）
  trigger 建议触发进异常计数 1、JST 时间；非 trigger 三态
  不进异常；缺失/坏 JSON/空串未知；非法 decision/level/缺
  字段/坏时间/负数/非整数不采信；次数边界如实反映。

## 实测与变异（run.log，586B，sha256
92a3ad2ec647fed640eb23f33681d0341488b6aaa4b495b8b8185c237fe669a7）
原件：danger 31/31 过；archive 18 过 2 红 exit 1。重写
5+5 全过。变异：dangerTitle 去截断 → 1 红；archive
exception 判定取反 → 3 红；恢复合跑 10/10 全过。

## 未搬运（明说）
- danger 各入口调用点/守卫位置/裸 confirm 计数/按钮禁用
  字面量断言未搬运（源码接线，非摘要规格）。
- archive 元素 style、刷新接线、异常区字面量断言未搬运。

## 编码纪律自查
- 新接口鉴权：不适用；只用桩数据，无真实密钥。
- 异常不崩：坏 JSON/非法字段/空批量/缺字段负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按 audit 队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1343/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
