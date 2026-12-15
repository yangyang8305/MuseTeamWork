# #1425 冒烟 20261215bp 双向传文件核对

动手前已读共享区 coding-discipline.md.b64 解码版（解码 11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 源核对（双路）
- fleet-ws 原文 smoke-20261215bp.txt：58B，sha256 09aced2f67b7a5f4374c4883862d51ae726eb6960d6eb048cb9260c8d67e6539
- 中转 smoke-20261215bp.txt.b64：80 chars，解码 58B，
  sha256 同上。与任务给定一致。

## 回写（原文+.b64 双路，读回核 sha 一致）
- smoke-20261215bp-reply.txt：145B，sha256 b3ffbf4e11b1160267f9f5cf027b8c25665985e7c524dcb23a9a52da7ae505cd
  内容含 worker-02、源 sha256、回写时刻 2026-12-15T10:56:27+09:00 JST。
- smoke-20261215bp-reply.txt.b64：197B，sha256 2977c11fe36fe3ddb93c45976eccfa7e652cc1f3d02cbee53f6476873f435c99
- 两件均传中转共享区与 fleet-ws，读回字节/sha 均 OK。

## 编码纪律交付前自查
- 新接口鉴权：不适用；无真实密钥进报告/回写。
- 异常不崩：不适用（纯文件核对）。状态文件原子写：不适用。
- 同类调用点：双路取源/回写/读回均核 sha，非单路。
- 测试负面/边界/变异：不适用（冒烟核对，sha 不符即失败断言）。
- 真源/基线 sha：见上。未改现网、未部署、未删文件（中转同名覆盖前的
  delete 仅为重传同一交付路径）。
