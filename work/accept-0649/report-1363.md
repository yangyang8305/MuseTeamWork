# #1363 用量新鲜度复核 age 近 12 小时

动手前已读共享区 coding-discipline.md.b64 解码版（解码 11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。只读：未改台账、未改现网、不动主人账号、
密钥不进报告；本报告数字为现抓接口原始字段的计算，不以自报
冒充原始输出证明。

## 现抓（时刻 JST）
- /api/state：抓取 2026-12-15T06:51:35+09:00 JST
  （2026-12-14T21:51:35+00:00 UTC），HTTP 200，
  state.now=2026-12-14T21:51:38.317Z，seq=15708。
- /api/alerts：抓取 2026-12-15T06:51:38+09:00 JST，
  HTTP 200，alerts.now=2026-12-14T21:51:39.500Z，
  critical=0 warning=6。

## 三人 age（asof 按 JST 解析，与 usageFreshness 规格一致）
- chovy：55%，asof 原文「2026-12-14 19:38 自查」（按 JST 解析 2026-12-14T19:38+09:00），age 11.23 小时，距 12 小时线 0.77 小时，距 24 小时线 12.77 小时；extra「已用 5%，剩 4.7B」，reset「2026-12-20 14:49 JST」。
- worker-01：8%，asof 原文「2026-12-14 19:34 消息 1542 自报」（按 JST 解析 2026-12-14T19:34+09:00），age 11.29 小时，距 12 小时线 0.71 小时，距 24 小时线 12.71 小时；extra「0% 已用，剩 1B」，reset「2026-12-20 23:11 JST」。
- worker-02：12%，asof 原文「2026-12-14 21:04 原始输出」（按 JST 解析 2026-12-14T21:04+09:00），age 9.79 小时，距 12 小时线 2.21 小时，距 24 小时线 14.21 小时；extra「0% 已用，剩 1B」，reset「2026-12-20 15:46 UTC」。

对照任务已知 06:29 轮（age chovy 10.88/worker-01 10.94/
worker-02 9.44 小时，三人 55/8/12%）：本次三人百分比与 asof
未变，age 随抓取时刻顺延，三人均仍在 12 小时线内、更在
现网 24 小时过期线内；chovy 与 worker-01 距 12 小时线均
不足 1 小时（见上精确余量），worker-02 余量较大。

## stale 告警核对
/api/alerts 现有 kind：scan.secret-hit, scan.secret-hit, scan.secret-hit, 用量突增, 用量增速, workspace-quota。
无 stale/用量过期类告警（stale 命中 0 件）；现有
warning 为 scan.secret-hit、用量突增/增速、workspace-quota，
与新鲜度无关。12 小时口径仍未见落地为告警（现网过期线
24 小时，任务已知）。

## 编码纪律自查
- 新接口鉴权：不适用，只读现抓，无密钥真值进报告。
- 异常不崩：asof 解析断言、两接口 HTTP 状态与时刻齐记。
- 状态文件原子写：不适用（只读）。同类调用点：state 与
  alerts 两处交叉核对。
- 测试负面/边界：12/24 双线余量逐人给数，stale 无告警
  明说而非省略。
- 真源/基线 sha：coding-discipline 解码 sha 见首行。交付
  task-1363/report.md 原文+.b64 双路读回核 sha 一致。
