# #1380 伪测试重写第二十三批：topic_generic 与 test_443

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1372 报告队列其后两件（#1267 inventory 口径）：
tests/test_fleet_send_topic_generic.py（B 类 14，
19932B，sha256 b81e9cb5e096bd8bc325c12a7586a827b9ecb4c4872e2adfc2f645b0ed466b22）与 tests/test_443.mjs
（B 类 13，9955B，sha256 443c6fcce1db82a9f8404dae43b78a321541e37498f29a715716e4fc1eb156d5）。原件自本地
corpus 镜像取回，字节与 inventory 一致。被测现行真源：
fleet_send.py 本地镜像 122083B sha256 520d3dad89598764a4c9608e3d51c785ff6036c5ed9600baa58626b6611e86e6，
重写缺省 ../fleet_send.py；服务端真源本地镜像
454226B sha256 f5083636288cfed591bc9aa8b5c2825ebbe8e9fdb2ad127d62401a2537cf8640，重写缺省
../console/server.mjs。原测试未删未改，未改现网、
未部署、密钥不进报告（重写只用打桩值）。
队列其后下两件：test_console_alert_level_dual_954.mjs
（13）、test_console_deeplink_988.mjs（13）。

## 逐件伪在哪（实跑见 run.log）
- topic_generic：绑历史标题/文件名清单与
  WORK/fleet_send.py 历史交付布局、既有套件子进程；
  现行缺省路径无此文件，14 项全 error，exit 1。
- test_443：绑历史基线 server-v47.mjs 与历史交付件、
  源码级 diff 逐字节剥离与精确调用点文本；现行缺省
  路径无基线文件，exit 1（ENOENT）。

## 重写（rewritten/，缺省指向现行真源）
- test_fleet_send_topic_generic_spec.py（7245B，
  sha256 dac03d54000c87c9ef99885f35d046c1aa5b8134099ffbc4fa90907e5f9b682d）10 项：通用词共享区/任务不命中且与
  generic_only 互补分区、多词通用组合不命中、单
  非通用词命中、通用+非通用组合命中且摘要保留
  通用词、空/坏输入不命中、exclude 自身跳过、提词
  剔停用词与版本号、近 30 天恰界/超窗/取消/坏日期、
  摘要计数与例子封顶。
- test_443_spec.mjs（4845B，sha256 f00a9e71cfd703fb6a58313fe6880d53dc9a492b135122c816e64e21b847d3a6）5 项：
  正文三要素与停手句、通知成功 bus_send 给原成员
  无审计、失败不抛错记 notify-failed 审计且写明
  改派不受影响、跳过三态（同成员/无原成员/console）、
  任务号 0 与空原因边界。

## 实测与变异（run.log，551B，sha256 fdf4a8ca3912ba2cf92ee6b6c3b0ac22e3ea284d8e4c2dbcc0d201348ef03bb7）
原件两件均 exit 1。重写 10+5=15 全过。变异：
_topic_match_is_hit 改通用词也算命中 → 3 红；
notifyReassign 跳过条件删同成员/console → 1 红；
恢复 15/15 全过。

## 未搬运（明说）
- topic_generic 的 main 派发/--force 越过/派发日志
  topic_check 全链与既有套件子进程未搬运，只测
  提词/命中判定/近期任务/摘要纯函数规格。
- test_443 的自动/手动改派整机调用链未搬运，只测
  buildReassignNotice/notifyReassign 行为规格。

## 编码纪律自查
- 新接口鉴权：不适用；只用桩数据/打桩密钥，无真实密钥。
- 异常不崩：空/坏输入、坏日期、发送失败负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1380/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
