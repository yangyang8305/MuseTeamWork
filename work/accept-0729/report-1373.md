# #1373 共享区配额现状只读复核

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。只读：未删任何文件、未改现网、不动
主人账号、密钥不进报告。

## 三口径现抓（时刻 JST）
- 中转共享区清单 workspace_list_files：2026-12-15T07:21:03+09:00 JST，
  1732 件。
- fleet-ws 清单：2026-12-15T07:21:04+09:00 JST，顶层
  888 项（file 587、dir 301；口径与
  中转不同：fleet-ws 为 A7A 共享工作区顶层，中转配额
  只计中转全量文件）。
- 控制台告警 /api/alerts：2026-12-15T07:21:05+09:00 JST，
  HTTP 200，critical=0
  warning=7，workspace-quota=
  [{"level": "warning", "kind": "workspace-quota", "agent": "console", "fileCount": 1732, "fileMax": 2000, "filePct": 86.6, "title": "共享区文件数 1732/2000（86.6%）接近上限", "detail": "文件数达上限的 86.6%，上限 2000；达 95% 时报 critical", "at": null, "fingerprint": "warning:workspace-quota:console:1732"}]。
- 旁证 /api/state relayFiles={"total": 1732, "totalBytes": 66163753}
  （2026-12-15T07:21:13+09:00 JST，HTTP 200）；
  bus_status={"server": "ghostbus", "version": "0.7.0", "workspace": {"createdAt": "2026-11-29T13:16:18.952Z", "id": "default", "name": "GhostBus Workspace"}, "agents": 7, "messages": 1747, "tasks": {"total": 1375, "queued": 0, "claimed": 2, "needsApproval": 0, "done": 1271}, "files": 1732, "hasContext": false, 。

## 与 1662 对账与大类件数（中转口径）
上次 #1360 三口径 1662/2000，现中转 1732 件，
净增 +70 件（此后 #1361-#1372 多件任务交付
原文+.b64 双路与冒烟回写，方向与增量相符）。
现存大类（重叠计数，.b64 与 task-*/smoke-* 交叉）：
task-* 1112 件、smoke-* 27 件、
.b64 副本 774 件、tests/ 354 件、
其他（非 task-/smoke-）595 件。

## warning/critical 判定（现行阈值）
中转 1732/2000 = 86.6%。现行阈值：达 80%
（1600）warning、95%（1900）critical（告警 detail
口径）。现判定 warning（critical=0），
距 1800 线 68 件、距 1900 critical 线
168 件、距 2000 上限 268 件。

## 可删候选类别（只列不删）
已逼近 1800 线（余量不足 100 件），候选如下：
- 已验收旧任务的 .b64 副本（现存 774 件中
  属已过审任务者，原文在 fleet-ws 仍有副本时可清中转
  .b64）——禁删名单优先排除：回滚版、基线、未验收件、
  coding-discipline.md.b64、smoke-latest 与在途冒烟源/回写。
- 已验收旧 task-* 报告的重复副本（task-* 现 1112 件，
  按验收状态逐件核后再定，不整类删）。
本件不实施删除，具体件单待总管按禁删名单核定后另派。

## 编码纪律自查
- 新接口鉴权：不适用，只读三口径，无密钥真值。
- 异常不崩：三口径交叉核对并标时刻，口径差异明说。
- 状态文件原子写：不适用（只读）。同类调用点：
  清单/告警/state/bus_status 四处核对。
- 测试负面/边界：1800/1900/2000 三线余量逐线给数。
- 真源/基线 sha：coding-discipline 解码 sha 见首行。
  交付 task-1373/report.md 原文+.b64 双路读回核 sha。
