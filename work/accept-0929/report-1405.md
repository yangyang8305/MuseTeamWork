# #1405 配额现状只读复核（09:09轮）

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。只读：未删任何文件（交付报告双路
放置除外）、未改现网、不动主人账号、密钥不进报告。

## 三口径现抓（时刻 JST）
- 中转清单 workspace_list_files：2026-12-15T09:20:20+09:00 JST，
  1666 件（1666/2000 = 83.3%）。
- 控制台告警 /api/alerts：2026-12-15T09:20:22+09:00 JST，
  HTTP 200，critical=0
  warning=6，workspace-quota=
  [{"level": "warning", "kind": "workspace-quota", "agent": "console", "fileCount": 1666, "fileMax": 2000, "filePct": 83.3, "title": "共享区文件数 1666/2000（83.3%）接近上限", "detail": "文件数达上限的 83.3%，上限 2000；达 95% 时报 critical", "at": null, "fingerprint": "warning:workspace-quota:console:1666"}]。
- /api/state relayFiles：2026-12-15T09:20:24+09:00 JST，
  HTTP 200，{"total": 1666, "totalBytes": 59761469}。
三口径件数对账：清单 1666 / quota fileCount
1666 / relayFiles.total
1666（抓取时刻不同，
期间并行任务交付可致小差，以清单时刻为准）。

## 与 #1398 清理第五轮删后 1647 对账
#1398 清理第五轮删后 1647/2000，现 1666 件，净增 +19 件
（此后 #1398 报告两版、#1401/#1402/#1403 交付与冒烟
回写及并行任务交付，方向与增量相符；逐件差额
未逐项核，明说）。
大类（重叠计数）：task-* 1025 件、
smoke-* 48 件、.b64 副本 649 件、
tests/ 354 件。

## 判定与余量
critical=0
（现行阈值 80%/1600 warning、95%/1900 critical，
告警 detail 口径）。距 1800 线 134 件、
距 1900 critical 线 234 件、距 2000 上限
334 件。

## 候选口径现数（只列不删）
- task≤1360 的 .b64 副本现存 291 件。
- task 1361-1375 的 .b64 副本现存 27 件。
- smoke-* 的 .b64 现存 32 件（禁删口径优先）。
本件只读不删，避免与后续清理双写。

## 编码纪律自查
- 新接口鉴权：不适用，只读三口径，无密钥真值。
- 异常不崩：三口径交叉核对并标时刻，差额口径明说。
- 状态文件原子写：不适用（只读）。同类调用点：
  清单/告警/state 三处核对。
- 测试负面/边界：1800/1900/2000 三线余量逐线给数。
- 真源/基线 sha：coding-discipline 解码 sha 见首行。
  交付 task-1405/report.md 原文+.b64 双路读回核 sha。
