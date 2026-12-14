# #1344 配额清理后 critical 解除只读复核

- 执行：worker-02，只读复核，未删任何文件、未改现网、无密钥真值。
- 动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
  sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。
- 背景对照：#1331 删前 1940 件、实删 192、删后 1750（报告后
  1759）；总管 round_check2 曾测 1917/2000 critical。

## 三口径对账（2026-12-14T21:05:53Z 起，UTC）
| 口径 | 时刻 | 文件数 | 备注 |
|---|---|---:|---|
| GET /api/alerts | 21:05:56.871Z | 1774/2000（88.7%） | workspace-quota 为 warning |
| GET /api/state | 21:05:59.871Z | relayFiles.total 1774 | totalBytes 74446008 |
| bus_status | 21:06 前后 | files 1775 | 与 workspace_list_files 1775 一致 |

三口径差 1 件，为采样间隔内并行任务新增（alerts/state 同为
1774，bus_status/list 稍后 1775），非口径矛盾。距 2000 上限
225~226 件。

## critical 是否消失
- /api/alerts：count 7、critical 0、warning 7（alert_at_pct 80）。
- workspace-quota 现为 warning：「共享区文件数 1774/2000
  （88.7%）接近上限」，detail 注明达 95%（1900 件）才报
  critical。结论：critical 已解除，现为 warning（≥80% 档）。
- 其余 warning 6 条与配额无关：scan.secret-hit 3、用量突增/
  增速 2（chovy）、task-stuck #1219 1；本件只读未处置。

## 保留件抽查（中转区在位）
- coding-discipline.md.b64 14788B sha256
  f1a53ae18da6cdc28322a19558d3ed9cdc4f76086a3fbec206ee41c2969925b3
- smoke-latest.json.b64 380B sha256
  17e0c7028cf0f88a680dfa16700e7f74aaf9c3bae1f02b2db67e8bc622d3d445
- smoke-20261215au.txt.b64 64B、smoke-20261215av.txt.b64 72B
  （au/av 源 .b64 在位；源原文在 fleet-ws，#1329/#1340 已核）
- smoke-20261215au-reply.txt 145B、smoke-20261215av-reply.txt
  145B 在位。

## 编码纪律自查
- 新接口鉴权：不适用，只读 GET 与 bus_status，无密钥真值进报告。
- 异常不崩：三口径逐一取数，差值注明采样时刻解释。
- 状态文件原子写：不适用（只读）。同类调用点：alerts/state/
  bus_status/list 四处交叉核对。
- 测试负面/边界：critical=0 与 warning 阈值（80%/95%）对照。
- 真源/基线 sha：保留件 sha 见上；数字均为实测并标时刻。
