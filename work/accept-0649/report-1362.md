# #1362 伪测试重写第二十批：ws_versions 与 trash_ui_776

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1356 报告注明队列剩余 ws_versions（16）、trash_ui_776
（15），本批即这两件：tests/test_console_ws_versions.mjs
（23072B，sha256 e403d6e465de102d8c4d1dabf68799c63b84448181a7dab8163664e7a2503c3b）、
tests/test_console_trash_ui_776.mjs（22159B，
sha256 f5ed7b697ab94d57ba4ba587fd14e294e8757683ce3b9868451fe1b7fd17c605）。原件自本地 corpus 镜像取回。被测 v191
526787B sha256
d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf。
原测试未删未改，未改现网、未部署、密钥不进报告。
队列剩余：本批后队列下件未在任务/#1356 报告中给出
（#1356 只注「等」），不臆测。

## 逐件伪在哪（实跑见 run.log）
- ws_versions：绑交付件 console-ws-versions.html 与
  server-ws-versions.mjs，现行无此文件，ENOENT exit 1。
- trash_ui_776：绑交付件 console-ui-776.html 与 CDP
  高度/溢出，现行无此文件，11 项全失败 exit 1。

## 重写（rewritten/，缺省 ../console/console.html）
- test_console_ws_versions_spec.mjs（6624B，sha256
  57b247f05407363a7229f07bd4d115f5ac32383c4f2950fcb5e758ad00da6573）6 项：
  空列表无旧版本+路径编码；列表计数/转义/已恢复/畸形
  字段不崩；读取失败与格式错误进错误态；取回取消不发
  请求；确认后取字节经上传写回刷新标已恢复；取回失败
  不写回。
- test_console_trash_ui_776_spec.mjs（7802B，sha256
  1c79859b8ec5af9aab57efcc6af2129a1e81bc0cc81bfd21906a940be356af23）5 项：
  7 天保留期量级/未超/超期/未知时间；空态/读取中/计数/
  转义/超期徽标/双按钮；读取成功与失败/格式错误；
  恢复取消不发、确认 POST 编码路径刷新；恢复失败提示、
  彻底清除只提示不发请求。

## 实测与变异（run.log，1081B，sha256
77dd6bcc012b4c01e3878fb6edd66973b4f22f2cdd5d4df0cb9405cd135b11d4）
原件两件均失败 exit 1。重写 6+5=11 全过。变异：空版本
文案改坏 → 1 红；回收站 TTL 7→30 天 → 2 红；恢复
11/11 全过。

## 未搬运（明说）
- ws_versions 服务端透传（假 fleet-ws/中转 HTTP 全链）
  未搬运，只测控制台侧版本列表/取回流程规格。
- trash 整页 CDP 高度/390 溢出/渲染断言未搬运。

## 编码纪律自查
- 新接口鉴权：不适用；只用桩数据，无真实密钥。
- 异常不崩：格式错误/畸形字段/未知时间负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1362/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
