# #1417 伪测试重写第三十一批：state_delta 与 state_relayfiles

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1412 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_state_delta.mjs（C 类 0，9929B，
sha256 1cc85a9d1a28a8bc315b8eb40453817bad20da5d4deafa827b10d64069a3c19f，与 inventory 9929 一致）与
tests/test_console_state_relayfiles.mjs（C 类 1，16530B，
sha256 714ab7018eb560fda4411f3eef005a5b27b21a4c064317d26d113d6b21a29147，与 inventory 16530 一致）。
前端 console 真源仍 console-v191（共享区清单无更高版；
解码 526787B sha256 d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf）；两件被测实为服务端
函数，取共享区最高版 server-v128.mjs.b64 解码 451523B
sha256 a8221db4ab92017f3ff066c5ddae4e9d6af61a3f749b4535fe75fdc16609b395（文件头自述为候选、基于 server v126，
此为转述文件头），重写缺省 ../server/server.mjs。
原测试未删未改，未改现网、未部署、未动主人账号、
未改控制台 UI、密钥不进报告。
队列其后下两件：test_console_state_slim.mjs（C 类 1）、
test_console_table_rows_864.mjs（B 类 11）。

## 逐件伪在哪（实跑见 run.log）
- state_delta：绑已不存在的 server-v81.mjs 布局与
  桩数据精确计数（seq 3598、11 任务计数、与全量
  逐字节对比）；原件缺 server-v81.mjs exit 1。
- state_relayfiles：绑已不存在的
  server-relayfiles-slim.mjs/server-v61 基线布局、
  823 文件精确计数、80KB 体积与缓存读次；原件缺
  stub_ports.mjs exit 1。

## 重写（rewritten/，缺省 ../server/server.mjs）
- test_console_state_delta_spec.mjs（3947B，sha256
  2e126a5649d469ea6f980f7df0b214e4fe4e5323414f62dd88f9db8953650a74）6 项：parseSinceSeq 合法/非法、等 seq 小
  响应且不构建全量、未来/旧 seq、未带/非法回全量、
  seq=0 边界与 seq 缺失回全量。期望手算（seq 42）。
- test_console_state_relayfiles_spec.mjs（4973B，sha256
  9fa8da6b4e3027c52677fa512733f313e23b8f1b41cef5fb61014dd8d63ad935）6 项：列表排序与三形态、摘要手算
  total=4/totalBytes=35、空/缺失/无 bytes 时
  totalBytes=null、分页缺省/切片/尾页/越界、limit
  上限 200 与非法回落/字符串数字。

## 实测与变异（run.log，388B，sha256 dc4c92d891ccd40ea12c4c79770eb04f9461441698f162eb61dfbeb863d1eb63）
原件 delta exit 1、relayfiles exit 1。重写 6+6=12
全过。变异：buildStateDelta 的 sinceSeq>=seq 改 >
→ 2 红；relayFilesPage 的 limit 上限 200→250
→ 1 红；恢复 12/12 全过。

## 未搬运（明说）
- delta 全量字段构成、缓存、buildStateDeltaLive 与
  HTTP 层未搬运，只测 parse/差量判定规格。
- relayfiles HTTP /api/files、缓存读次、v61 基线
  diff 与体积恒等式未搬运，只测三纯函数规格。
- 观察未断言：relayFilesList 对 bytes=0 登记现行
  实现回 null（|| 口径），规格未定，未写进断言。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只抽纯函数+桩，无真实密钥。
- 异常不崩：非法 sinceSeq、seq 缺失、空/缺失 files、
  非法分页参数负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列
  与 inventory 字节核对，console/server 版本查清单。
- 测试负面/边界/变异：见上，变异各一处变红、恢复
  转绿，期望值手算不抄实现输出。
- 真源/基线 sha：见取件依据。交付 task-1417/
  report.md、run.log、rewritten/ 两件原文+.b64
  双路（中转+fleet-ws 同路径），读回核字节/sha 一致。
