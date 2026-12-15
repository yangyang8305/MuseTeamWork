# #1403 冒烟 20261215bk 双向传文件核对

动手前已读共享区 coding-discipline.md.b64 解码版（解码 11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 源核对（双路）
- fleet-ws 原文 smoke-20261215bk.txt：51B，sha256 c17e9eed500cf77d96299218a218037e0dffbabbd7af89fdaf2c26d37265ef2c
- 中转 smoke-20261215bk.txt.b64：68 chars，解码 51B，
  sha256 同上。与任务给定一致。

## 回写（原文+.b64 双路，读回核 sha 一致）
- smoke-20261215bk-reply.txt：145B，sha256 340b365f6a769d1cfc00ea4aa41558fb76b38742f2e799d20f1d52d7d7a89035
  内容含 worker-02、源 sha256、回写时刻 2026-12-15T09:19:43+09:00 JST。
- smoke-20261215bk-reply.txt.b64：197B，sha256 5cea2080fe31c98c093984c2ac47ae14b2a05c5f3d3f73d8b9f58e8cf0826ba3
- 两件均传中转共享区与 fleet-ws，读回字节/sha 均 OK。

## 编码纪律自查
- 新接口鉴权：不适用；无真实密钥进报告/回写。
- 异常不崩：不适用（纯文件核对）。状态文件原子写：不适用。
- 同类调用点：双路取源/回写/读回均核 sha，非单路。
- 测试负面/边界/变异：不适用（冒烟核对，sha 不符即失败断言）。
- 真源/基线 sha：见上。未改现网、未部署、未删文件（中转同名覆盖前的
  delete 仅为重传同一交付路径）。
