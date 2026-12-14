# #1330 伪测试重写第十五批：test_ref_read 与 auto_reassign_live

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1267 B 类优先队列（src_asserts 降序）至 #1326
preview_fingerprint_898/thread_stale_ui 后，下两件未重写者为
tests/test_ref_read.mjs（19，15066B，sha256
a4f9de2043f8b49a74b8208878c4ed118b6ebd24c55c45ee8e523401a175f15b）、
tests/test_console_auto_reassign_live.mjs（18，30250B，sha256
2a03b49ef940d1d3ec47321f9fe4cc93b48479839210826177cf02346e5fb1a4），
均自中转 tests/ 取回。被测基线：core-live-20261208-641
（86856B，sha256 fa63f9fd3d9d5dad70e6158c3cad6ed6d9602b73292d9f18596dd03fa3232cb5）、
server-v132（460792B，sha256
d11b1269845d3d32515296d88a4bc1d0fc4ca992cafe314c5ba3aaa24f66b208，
同目录模块 server-usage-nudge-writeback.mjs 一并在位）。
原测试未删未改，未改现网、未部署、未删文件。

## 逐件伪在哪（实跑见 run.log）
- test_ref_read：绑外部夹具文件（state-with-refs.json +
  sidecars/ 三件，夹具 sha 写死在状态文件里）与历史 core 构建名
  （GB_CORE 示例 core-live-20261208-633）；对 core-641 原件
  15/15 过——规格本身没坏，脆在夹具与构建名绑定。
- auto_reassign_live：把服务端拷到临时目录起进程，服务端同目录
  模块不在位时 ERR_MODULE_NOT_FOUND 起不来（首跑 exit 1，
  run.log 附注）；模块在位时 9 过 1 跳，跳的正是相对 v69 历史
  基线的 diff 范围/源码逐字断言（基线缺失即跳过，变更探测而非
  规格）。

## 重写（rewritten/，各 6 项，含正常/边界/负面）
- test_ref_read_spec.mjs（6422B，sha256
  27b8a354bdfd114e3adb738d5748c98d0650a57d89a32f9217db22f1321bc993）
  自建夹具：畸形 ref 逐项拒绝（穿越/绝对路径/坏 sha/负 bytes）；
  读回正文/sha/UTF-8 字节一致不暴露 sidecar 名；篡改
  SIDECAR_CHECKSUM 不泄漏、缺失 SIDECAR_MISSING；删 sidecar
  后列表/历史仍报存储 sha 不伪造 text；同内容回写转原文、
  异内容 CONFLICT；原文文件与搜索摘录不受影响、ref 不伪造摘录。
  GB_CORE 或 ../core.mjs 回退。
- test_console_auto_reassign_live_spec.mjs（5040B，sha256
  79d3945e01cda5405f4485144f06f9d218494770087fefb67d23bfdb385d9ea1）
  原地导入服务端导出关卡（不起进程不联网）：窗口常量量级；
  近期进度四类事件认最新；超窗/未来/非法/他人/无关类型/空
  holder 负面；问询等待期 inquiry-waiting、问询后进度
  inquiry-answered 顺延、超时无动静 proceed。
  SERVER_UNDER_TEST 或 ../server.mjs 回退。

## 实测与变异（run.log，780B，sha256
6fa3cbac1debe0fa0ce07c4d547bfdfc9e3636a702bb52c052ffbbdde220c3d3）
原件：ref 15/15 过；auto 模块缺位 exit 1、模块在位 9 过 1 跳。
重写 6+6 全过。变异：core sidecar sha 校验取反 → 2 红；
server 近期进度窗口比较取反 → 2 红；恢复合跑 12/12 全过。

## 未搬运（明说）
- ref 原 JournalStore 压缩往返、MemoryStore、restore 三项未
  搬运（存储层规格，非 ref 读规格本身）。
- auto 原起进程全链路（假中转改派建任务、SOUL 只告警、只改派
  一次、实时回落日志）未搬运，改测其判定关卡规格；v69 diff
  范围断言未搬运（变更探测）。

## 编码纪律自查
- 新接口鉴权：不适用；只用桩数据，无真实密钥，数据文件指临时目录。
- 异常不崩：篡改/缺失/畸形/未来时间/非法时间负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列逐项核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1330/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
