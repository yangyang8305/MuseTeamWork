# #1351 伪测试重写第十八批：position_ui 与 auth_809

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。先查后说，数字实测。

## 取件依据
#1267 B 类队列至 #1346 cleanup_preview_873/liveness_live 后
下两件：tests/test_console_position_ui.mjs（17，14772B，
sha256 4ba9cbd2d3d5494c80c9914ee5f00762b9030a19a7cc9c3dbd557aa6a5d44f93）、
tests/test_auth_809.mjs（16，11312B，sha256
69daba253f5d84fd748c5db822a71546adf8de3260bc1a1a0b67d9264bcfb129）。
原件自本地 corpus 镜像取回，字节与 audit 一致。被测 v191
526787B sha256
d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf。
原测试未删未改，未改现网、未部署、未删文件、密钥不进报告
（重写令牌均为桩值）。队列其后 heartbeat_timeline_ui（16）等。

## 逐件伪在哪（实跑见 run.log）
- position_ui：绑 console-v23 历史文件与整页假 DOM，现行
  直接 ENOENT exit 1。
- auth_809：缺省绑 console-v99，含 apiFetch 调用处数恰 65
  等源码计数断言，对 v191 失败 exit 1。

## 重写（rewritten/，各 5 项，缺省 ../console/console.html）
- test_console_position_ui_spec.mjs（4768B，sha256
  6fe73c13caa829f96e6ff0c24bd0c4fd209ba2ad63d412c331c3e78131dc8dec）
  职位档案优先回退 agents；按职位筛选/清空/隔离；模板带
  职位默认选、无该职位 null；停派不作默认；畸形数据不抛错
  （注：档案含 null 条目实测会抛错，负面按真实数据形态出题）。
- test_auth_809_spec.mjs（5556B，sha256
  41f89c4719be91d9022d397bb073c8588541ccb34fa0d5346f8d4858c50e3f75）
  读不加头写加头、非 /api/ 不加头；取消合成 401 不发请求；
  首次输入记住；401 重输只重试一次、再 401 清除不循环；
  业务 403 不清令牌。

## 实测与变异（run.log，523B，sha256
abfae7fc807bbdd89dee5269823bd598023f0193cb1a2a6af7b5213ce243511a）
原件：position ENOENT exit 1；auth 对 v191 失败。重写
5+5 全过。变异：职位筛选比较取反 → 1 红；isWrite 判定
取反 → 5 红；恢复合跑 10/10 全过。

## 未搬运（明说）
- position 整页渲染/派发提交假 DOM 全链路未搬运。
- auth 静态结构计数、密码框/锁定按钮 DOM 断言未搬运。

## 编码纪律自查
- 新接口鉴权：测鉴权规格本身，只用桩令牌无真值。
- 异常不崩：取消/401/403/畸形数据负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1351/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
