# #1393 配额清理第四轮后现状只读复核

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。只读：未删任何文件（交付报告双路
放置除外）、未改现网、不动主人账号、密钥不进报告。

## 三口径现抓（时刻 JST）
- 中转清单 workspace_list_files：2026-12-15T08:46:20+09:00 JST，
  1713 件（1713/2000 = 85.7%）。
- 控制台告警 /api/alerts：2026-12-15T08:46:21+09:00 JST，
  HTTP 200，critical=0
  warning=8，workspace-quota=
  [{"level": "warning", "kind": "workspace-quota", "agent": "console", "fileCount": 1713, "fileMax": 2000, "filePct": 85.7, "title": "共享区文件数 1713/2000（85.7%）接近上限", "detail": "文件数达上限的 85.7%，上限 2000；达 95% 时报 critical", "at": null, "fingerprint": "warning:workspace-quota:console:1713"}]。
- /api/state relayFiles：2026-12-15T08:46:23+09:00 JST，
  HTTP 200，{"total": 1713, "totalBytes": 65326401}。
三口径件数对账：清单 1713 / quota fileCount
1713 / relayFiles.total
1713（抓取时刻不同，
期间并行任务交付可致小差，以清单时刻为准）。

## 与 #1383 复核 1669 对账
#1383 复核 1669/2000，现 1713 件，净增 +44 件
（此后 #1384-#1392 交付原文+.b64 双路与冒烟回写，
方向与增量相符；逐件差额未逐项核，明说）。
大类（重叠计数）：task-* 1081 件、
smoke-* 39 件、.b64 副本 716 件、
tests/ 354 件。

## 判定与余量
critical=0
（现行阈值 80%/1600 warning、95%/1900 critical，
告警 detail 口径）。距 1800 线 87 件、
距 1900 critical 线 187 件、距 2000 上限
287 件。

## 下一轮清理候选口径与约数（只列不删）
- task≤1360 的 .b64 副本现存约 381 件（#1376 已清
  一轮后残余，逐件须核 fleet-ws 原文 sha 一致且已验收
  才可删，禁删名单优先）。
- task 1361-1375 的 .b64 副本约 27 件（验收确认后
  方可列入）。
- smoke-* 的 .b64 约 26 件（旧 dated 冒烟重复件，
  在途冒烟源/回写与 smoke-latest 禁删）。
本件不实施删除，具体件单待总管核定后另派。

## 编码纪律自查
- 新接口鉴权：不适用，只读三口径，无密钥真值。
- 异常不崩：三口径交叉核对并标时刻，差额口径明说。
- 状态文件原子写：不适用（只读）。同类调用点：
  清单/告警/state 三处核对。
- 测试负面/边界：1800/1900/2000 三线余量逐线给数。
- 真源/基线 sha：coding-discipline 解码 sha 见首行。
  交付 task-1393/report.md 原文+.b64 双路读回核 sha。
