# #1372 伪测试重写第二十二批：auto_reassign_progress 与 review_live

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1367 报告给出的队列其后两件（B 类均 14，#1267
inventory 口径）：tests/test_console_auto_reassign_
progress.mjs（34802B，sha256 722701dbe9a03fa02ea16423a9ce10c309fe4dbd96cbb67b9e6f635bc9753b9a）与
tests/test_console_review_live.mjs（19990B，
sha256 f3f83820966640cf73949e1927a0900c471b49c52ebc6de4f0a73ab65e943038）。原件自本地 corpus 镜像取回，字节
与 inventory 一致。被测为现行服务端真源（本地镜像
454226B，sha256
f5083636288cfed591bc9aa8b5c2825ebbe8e9fdb2ad127d62401a2537cf8640），
重写缺省 ../console/server.mjs。原测试未删未改，未改
现网、未部署、密钥不进报告。
队列其后下两件：test_fleet_send_topic_generic.py
（14）、test_443.mjs（13）。

## 逐件伪在哪（实跑见 run.log）
- auto_reassign_progress：绑历史服务端交付件与整机
  桩 harness（假中转/假文件服务/临时端口），现行缺省
  路径无此文件，exit 1；差分基线分支绑历史版本。
- review_live：同上，绑历史服务端交付件与基线对照
  分支，现行缺省路径无此文件，exit 1。

## 重写（rewritten/，缺省 ../console/server.mjs）
- test_console_auto_reassign_progress_spec.mjs（6745B，
  sha256 9b2302eead495979cf841918bbbe6112aa15355cbd80f5ae7fc81e13d1c178f3）6 项：窗口量级/四类事件/取最近、恰
  10 分钟边界与超窗/未来/异类/他人、坏事件负面、无
  进度照常改派、有进度暂缓发问询记审计合并计数、
  发送失败仍暂缓。
- test_console_review_live_spec.mjs（5057B，sha256
  70926a076111b9299fb6af6705082caa08425529732d6590e79e1400e6cf1ff9）5 项：分列互斥与计数、未完成不进列/空数据、
  cancelled 过审并入单计、倒序与 decided 上限 20、
  条目字段与 result 截断。

## 实测与变异（run.log，426B，sha256 f30fdad1d4e5102fb3265d931ba3f57d56e538f79fa5aeb4bb44f385046ce072）
原件两件均 exit 1。重写 6+5=11 全过。变异：进度窗口
边沿改排除 → 1 红；decided 上限 20 改 5 → 1 红；
恢复 11/11 全过。

## 未搬运（明说）
- 两件整机 HTTP 全链（假中转/临时端口/定时器）未搬运，
  只测服务端判定纯函数/暂缓分支规格。
- review 实时取数与失败回落快照路径未搬运（纯函数
  buildReviewFromData 规格）。

## 编码纪律自查
- 新接口鉴权：不适用；只用桩数据，无真实密钥。
- 异常不崩：坏事件/空数据/发送失败负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1372/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
