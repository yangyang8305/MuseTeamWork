# #1346 伪测试重写第十七批：cleanup_preview_873 与 liveness_live

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。先查后说，数字均为实测。

## 取件依据
#1267 B 类队列至 #1343 danger_confirm_995/archive_trigger_0949
后下两件（#1343 报告指明）：
- tests/test_console_cleanup_preview_873.mjs（17，5022B，sha256
  1e78d9bfeb87ed9d32b692775d2b2549e2e8d38dfa973bb46cc28ee3341da612）
- tests/test_console_liveness_live.mjs（17，25144B，sha256
  5c5b41000331f1327f49f37f9508be34292de65c0ffd0e2cd6c7128725676840）
原件自本地 corpus 镜像取回，字节与 audit 一致。被测
console v191 526787B sha256
d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf；
server-v132 460792B sha256
d11b1269845d3d32515296d88a4bc1d0fc4ca992cafe314c5ba3aaa24f66b208。
原测试未删未改，未改现网、未部署、未删文件、密钥不进报告。
队列其后 position_ui（17）等。

## 逐件伪在哪（实跑见 run.log）
- cleanup_preview_873：缺省绑 console-v115 历史文件；抽取漏
  fmtNum 桩依赖，对 v191 ReferenceError exit 1；另含页面
  id/接线源码断言。
- liveness_live：起真实服务端全链路 + 相对 v96 基线 diff/
  源码标记断言；对 server-v132 1 过 7 红 1 跳（写鉴权 401
  等与预检规格无关的红）。

## 重写（rewritten/，各 5 项，缺省 ../console/ 相对路径）
- test_console_cleanup_preview_873_spec.mjs（4284B，sha256
  3a0f0cdcda6e8e128f8a36284820e6ab69412a780b257a3bffa8c4f624d36261）
  汇总三类/总数/字节/生成时间；渲染只读无按钮；无汇总由
  candidates 推导、未知类别不计三类；坏数据无计划；零候选
  与负字节边界。
- test_console_liveness_live_spec.mjs（3970B，sha256
  9337707e7dcb17b6930d4fb91aa8d918dfa5225453c8c6dad573b143aaac8b4d）
  阈值量级；30 分钟内含恰 30 放行；超 30 拒绝报分钟；
  不存在/无 lastSeen/坏时间拒绝；未来时间在岗记 0。

## 实测与变异（run.log，512B，sha256
25dc0bec74db91b73fafa0fe70e7800bcfefccc362889a42a3f4a1ff9217eadb）
原件：cleanup exit 1（ReferenceError）；liveness 1 过 7 红
1 跳。重写 5+5 全过。变异：cleanup 推导计数 +1 → 1 红；
liveness 阈值比较取反 → 3 红；恢复合跑 10/10 全过。

## 未搬运（明说）
- cleanup 页面 id/接线/接口路径源码断言未搬运。
- liveness 实时读数全链路（readDataLive 五调用点）、v96
  diff 断言未搬运，改测预检判定规格。

## 编码纪律自查
- 新接口鉴权：不适用；只用桩数据，无真实密钥。
- 异常不崩：坏数据/坏时间/缺字段负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1346/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
