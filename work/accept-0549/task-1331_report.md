# #1331 配额清理第二轮实删报告

- 执行：worker-02；删前盘点 2026-12-14T20:52:42+00:00，删后复数 2026-12-14T20:55:14+00:00（UTC）。
- 动手前已读共享区 coding-discipline.md.b64 解码版（11090B，sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。
- 范围：只删中转共享区（配额区）；fleet-ws 只放本报告副本，不删。
  不改现网、不动主人账号、密钥不进报告。

## 计数与对账
- 删前：1940 件 / 76194955 B（任务背景 1917 为
  2026-12-15 05:09 JST round_check2 实测，其后任务文件累积至本轮删前值）。
- 实删：192 件，逐件 workspace_delete_file 返回 deleted=true，失败 0 件。
- 删后：1750 件 / 74256999 B。
- 对账：1940 - 192 + 2（期间并行新增
  smoke-20261215av.txt.b64、task-1338/功能说明书.md，均保留）= 1750。
  本报告 task-1331/report.md 原文+.b64 放置后 +2 件，仍低于 1800 目标。
- 删后构成：root 239、task-*/ 1134、
  tests/ 354、其他目录 23；
  其中 .b64 870 件。

## 三类实删
1. dated smoke 源/回写（smoke-2026*，保留件除外）：61 件。
2. task-*/ 下 .b64 副本且原文同路径在位：130 件（最旧优先，
   task-1077 至 task-1176；删前逐件取回 .b64 解码，sha256 与保留原文
   一致才删；未删 task-1281 以后及在途任务文件）。
3. 明确误放件 smoke-20261215as.txt.b64.b64：1 件。

## 保留件复核（删前/删后均在位）
- coding-discipline.md.b64、smoke-latest.json.b64 在位
  （smoke-latest.json 原文在中转区本就不存在，未删其 .b64）。
- 20261215au 源 .b64、20261215at 源 .b64 与 at 回写原文+.b64 在位
  （au/at 源原文在中转区本就不存在，源原文在 fleet-ws）；
  au 回写原文+.b64 为本轮 #1329 在途验收件，一并保留。
- standing 相关：中转区无此文件。task-1219：中转区无此目录文件。
- 回滚/备份命名件：候选内无，未删。

## 拿不准未删
- task-1173/measure-1173-now.json.b64：解码 223713B 与原文 223845B
  sha 不一致，列清单不删。
- 其余 task .b64 候选（<=1280 共 311 件中未删部分）留待后续轮次，
  本轮已达 <1800 目标，不扩大删除。

## 实删清单（192 件）

### 类1 smoke（61）
- `smoke-20261214aa-reply.txt.b64`
- `smoke-20261214aa.txt.b64`
- `smoke-20261214p-reply.txt.b64`
- `smoke-20261214p.txt.b64`
- `smoke-20261214q-reply.txt.b64`
- `smoke-20261214q.txt.b64`
- `smoke-20261214s-reply.txt.b64`
- `smoke-20261214s.txt.b64`
- `smoke-20261214t-reply.txt.b64`
- `smoke-20261214t.txt.b64`
- `smoke-20261214u-reply.txt.b64`
- `smoke-20261214u.txt.b64`
- `smoke-20261214v-reply.txt.b64`
- `smoke-20261214v.txt.b64`
- `smoke-20261214w-reply.txt.b64`
- `smoke-20261214w.txt.b64`
- `smoke-20261214x-reply.txt.b64`
- `smoke-20261214x.txt.b64`
- `smoke-20261214y-reply.txt.b64`
- `smoke-20261214y.txt.b64`
- `smoke-20261214z-reply.txt.b64`
- `smoke-20261214z.txt.b64`
- `smoke-20261215ab-reply.txt.b64`
- `smoke-20261215ab.txt.b64`
- `smoke-20261215ac-reply.txt.b64`
- `smoke-20261215ac.txt.b64`
- `smoke-20261215ad-reply.txt.b64`
- `smoke-20261215ad.txt.b64`
- `smoke-20261215ae-reply.txt.b64`
- `smoke-20261215ae.txt.b64`
- `smoke-20261215af-reply.txt.b64`
- `smoke-20261215af.txt.b64`
- `smoke-20261215ag-reply.txt.b64`
- `smoke-20261215ag.txt.b64`
- `smoke-20261215ah-reply.txt.b64`
- `smoke-20261215ah.txt.b64`
- `smoke-20261215ai-reply.txt.b64`
- `smoke-20261215ai.txt.b64`
- `smoke-20261215aj-reply.txt.b64`
- `smoke-20261215aj.txt.b64`
- `smoke-20261215ak-reply.txt.b64`
- `smoke-20261215ak.txt.b64`
- `smoke-20261215al-reply.txt.b64`
- `smoke-20261215al.txt.b64`
- `smoke-20261215am-reply.txt.b64`
- `smoke-20261215am.txt.b64`
- `smoke-20261215an-reply.txt.b64`
- `smoke-20261215an.txt.b64`
- `smoke-20261215ao-reply.txt.b64`
- `smoke-20261215ao.txt.b64`
- `smoke-20261215ap-reply.txt.b64`
- `smoke-20261215ap.txt.b64`
- `smoke-20261215aq-reply.txt`
- `smoke-20261215aq-reply.txt.b64`
- `smoke-20261215aq.txt.b64`
- `smoke-20261215ar-reply.txt`
- `smoke-20261215ar-reply.txt.b64`
- `smoke-20261215ar.txt.b64`
- `smoke-20261215as-reply.txt`
- `smoke-20261215as-reply.txt.b64`
- `smoke-20261215as.txt.b64`

### 类3 误放件（1）
- `smoke-20261215as.txt.b64.b64`

### 类2 task .b64 副本（130）
- `task-1077/report.md.b64`
- `task-1078/report.md.b64`
- `task-1079/report.md.b64`
- `task-1081/report.md.b64`
- `task-1082/report.md.b64`
- `task-1083/report.md.b64`
- `task-1085/report.md.b64`
- `task-1086/report.md.b64`
- `task-1089/report.md.b64`
- `task-1090/report.md.b64`
- `task-1093/report.md.b64`
- `task-1094/docs/ops-index.md.b64`
- `task-1094/report.md.b64`
- `task-1095/report.md.b64`
- `task-1097/report.md.b64`
- `task-1098/report.md.b64`
- `task-1099/report.md.b64`
- `task-1101/report.md.b64`
- `task-1104/report.md.b64`
- `task-1105/report.md.b64`
- `task-1108/report.md.b64`
- `task-1109/report.md.b64`
- `task-1110/baseline_sync.py.b64`
- `task-1110/report.md.b64`
- `task-1112/report.md.b64`
- `task-1113/report.md.b64`
- `task-1114/report.md.b64`
- `task-1116/report.md.b64`
- `task-1117/report.md.b64`
- `task-1118/report.md.b64`
- `task-1120/report.md.b64`
- `task-1124/report.md.b64`
- `task-1125/report.md.b64`
- `task-1126/report.md.b64`
- `task-1128/report.md.b64`
- `task-1129/report.md.b64`
- `task-1130/report.md.b64`
- `task-1132/report.md.b64`
- `task-1133/deliverable_dual_patrol.py.b64`
- `task-1133/report.md.b64`
- `task-1133/smoke_dual_check.py.b64`
- `task-1133/watch2.py.b64`
- `task-1134/report.md.b64`
- `task-1137/report.md.b64`
- `task-1138/deliverable_dual_patrol.py.b64`
- `task-1138/report.md.b64`
- `task-1138/smoke_dual_check.py.b64`
- `task-1138/watch2.py.b64`
- `task-1140/diff.patch.b64`
- `task-1140/report.md.b64`
- `task-1140/tests/test_review_code_scroll_175.mjs.b64`
- `task-1141/report.md.b64`
- `task-1141/round_check2.py.b64`
- `task-1141/tests/test_round_check_p95_regression_line.py.b64`
- `task-1143/diff.patch.b64`
- `task-1143/report.md.b64`
- `task-1143/tests/test_alert_ops_col_176.mjs.b64`
- `task-1144/claimed_age_check.py.b64`
- `task-1144/report.md.b64`
- `task-1144/tests/test_claimed_age_check.py.b64`
- `task-1145/report.md.b64`
- `task-1145/result_deliverable_check.py.b64`
- `task-1145/tests/test_result_deliverable_check.py.b64`
- `task-1147/diff.patch.b64`
- `task-1147/report.md.b64`
- `task-1147/tests/test_alert_history_col_177.mjs.b64`
- `task-1148/docs/ops-index.md.b64`
- `task-1148/docs/smoke-dual-check.md.b64`
- `task-1148/report.md.b64`
- `task-1148/tests/test_smoke_dual_check_doc.py.b64`
- `task-1149/report.md.b64`
- `task-1149/review_wait_report.py.b64`
- `task-1149/tests/test_review_wait_report.py.b64`
- `task-1151/diff.patch.b64`
- `task-1151/report.md.b64`
- `task-1151/tests/test_narrow_table_178.mjs.b64`
- `task-1152/credential_perm_scan.py.b64`
- `task-1152/report.md.b64`
- `task-1152/tests/test_credential_perm_scan.py.b64`
- `task-1153/report.md.b64`
- `task-1153/review_wait_report.py.b64`
- `task-1153/tests/test_review_wait_report.py.b64`
- `task-1155/diff.patch.b64`
- `task-1155/report.md.b64`
- `task-1155/tests/test_ws_table_179.mjs.b64`
- `task-1156/docs/credential-perm-scan.md.b64`
- `task-1156/docs/ops-index.md.b64`
- `task-1156/report.md.b64`
- `task-1156/tests/test_credential_perm_scan_doc.py.b64`
- `task-1157/report.md.b64`
- `task-1157/round_check2.py.b64`
- `task-1157/tests/test_round_check_jitter_regression_line.py.b64`
- `task-1159/diff.patch.b64`
- `task-1159/report.md.b64`
- `task-1159/tests/test_float_btn_180.mjs.b64`
- `task-1160/report.md.b64`
- `task-1160/round_check2.py.b64`
- `task-1160/tests/test_round_check_timing_line.py.b64`
- `task-1161/report.md.b64`
- `task-1161/smoke_latest_freshness_check.py.b64`
- `task-1161/tests/test_smoke_latest_freshness_check.py.b64`
- `task-1163/diff.patch.b64`
- `task-1163/report.md.b64`
- `task-1163/tests/test_ws_header_181.mjs.b64`
- `task-1164/report.md.b64`
- `task-1164/round_check2.py.b64`
- `task-1164/tests/test_round_check_smoke_freshness.py.b64`
- `task-1165/docs/ops-index.md.b64`
- `task-1165/docs/round-check-ops.md.b64`
- `task-1165/report.md.b64`
- `task-1165/tests/test_round_check_ops_doc.py.b64`
- `task-1167/diff.patch.b64`
- `task-1167/report.md.b64`
- `task-1167/tests/test_nav_scroll_hint_182.mjs.b64`
- `task-1168/report.md.b64`
- `task-1168/round_check2.py.b64`
- `task-1168/tests/test_round_check_timing_trend.py.b64`
- `task-1169/diff.patch.b64`
- `task-1169/report.md.b64`
- `task-1169/tests/test_ov_diag_card_183.mjs.b64`
- `task-1170/report.md.b64`
- `task-1170/tests/test_usage_selfreport_check.py.b64`
- `task-1170/usage_selfreport_check.py.b64`
- `task-1172/report.md.b64`
- `task-1172/server-usage-nudge-writeback.mjs.b64`
- `task-1172/server-v114.mjs.b64`
- `task-1172/tests/test_usage_writeback_1172.mjs.b64`
- `task-1172/usage.json.b64`
- `task-1176/diff.patch.b64`
- `task-1176/report.md.b64`

## 编码纪律自查
- 新接口鉴权：不适用，未新增接口；密钥/token 不进报告。
- 异常不崩：逐件记录删除成功/失败（失败 0）；解码核对不一致者不删。
- 状态文件原子写：不适用（删除操作，清单先落盘 plan.json 再删）。
- 同类调用点：三类候选同一删除口径，保留名单优先于可删名单。
- 测试负面/边界：保留件逐件复核在位；对账计入并行新增。
- 真源/基线 sha：coding-discipline 解码 sha 见上；数字均为实测并标时刻。
