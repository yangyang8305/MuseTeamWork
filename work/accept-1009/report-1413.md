# #1413 配额现状只读复核0949

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。只读：未删任何文件（交付报告双路
放置除外）、未改现网、不动主人账号、密钥不进报告。
背景转述：#1410 删后 1599/2000 未达 1580、实删 90 失败 0。

## 三口径现抓（时刻 JST）
- 中转清单 workspace_list_files：2026-12-15T10:02:41+09:00 JST，
  1628 件（1628/2000 = 81.4%）。
- 控制台 /api/state relayFiles：2026-12-15T10:02:45+09:00 JST，
  HTTP 200，{"total": 1628, "totalBytes": 58376218}；
  附 /api/alerts：2026-12-15T10:02:46+09:00 JST，HTTP 200，
  critical=0 warning=7，
  workspace-quota=[{"level": "warning", "kind": "workspace-quota", "agent": "console", "fileCount": 1628, "fileMax": 2000, "filePct": 81.4, "title": "共享区文件数 1628/2000（81.4%）接近上限", "detail": "文件数达上限的 81.4%，上限 2000；达 95% 时报 critical", "at": null, "fingerprint": "warning:workspace-quota:console:1628"}]。
- fleet-ws 根目录 list：2026-12-15T10:02:47+09:00 JST，根层 955 项
  （文件 615、目录 340）；fleet-ws 无配额
  上限口径、list 只列根层不递归，与中转件数不可直接
  对账，明说。
三口径对账：中转清单 1628 / relayFiles.total
1628 / quota fileCount
1628（抓取时刻相差
数秒，期间并行交付可致小差）。

## 与 #1410 删后 1599 对账
现 1628 件，净增 +29 件（#1410 后 #1411/#1412
及并行任务交付与冒烟回写，方向相符；逐件差额未逐项
核，明说）。大类（重叠计数）：task-* 981 件、
smoke-* 54 件、.b64 副本 586 件、
tests/ 354 件。

## 判定与余量
warning（≥80%/1600）、
critical=0（95%/1900 critical，告警
detail 口径）。距 1800 线 172 件、距 1900
critical 线 272 件、距 2000 上限 372 件。
候选现数（只列不删）：task≤1360 的 .b64 201 件、
task 1361-1375 的 .b64 27 件。

## 编码纪律交付前自查
- 新接口鉴权：不适用，只读三口径，无密钥真值。
- 异常不崩：三口径交叉核对并标时刻，fleet 口径差异明说。
- 状态文件原子写：不适用（只读）。同类调用点：
  清单/state/alerts/fleet list 四处核对。
- 测试负面/边界：1600/1800/1900/2000 各线余量给数。
- 真源/基线 sha：coding-discipline 解码 sha 见首行。
  交付 task-1413/report.md 原文+.b64 双路读回核 sha。
