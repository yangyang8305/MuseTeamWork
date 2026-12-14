# #1352 配额清理第三轮实删报告（按 #1347 候选）

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。只删 #1347 候选类，禁删名单优先；
不改现网、不动主人账号、密钥不进报告。数字实测标时刻。

## 计数与对账
- 删前 2026-12-14T21:27:53+00:00：1807 件。
- 实删 189 件（旧 dated smoke 9 + task<=1280 .b64 有原文
  副本 180），逐件 deleted=true，失败 0。
- 删后 2026-12-14T21:30:10+00:00：1619 件。
- 对账：1807 - 189 + 1（期间并行新增
  task-1353/report.md）= 1619。本报告
  原文+.b64 放置后 +2，仍远低于 1800/1900。
- 删后三口径（报告前现查）：alerts 2026-12-14T21:30:28.501Z
  critical=0 warning=8
  workspace-quota=[{'level': 'warning', 'kind': 'workspace-quota', 'agent': 'console', 'fileCount': 1620, 'fileMax': 2000, 'filePct': 81, 'title': '共享区文件数 1620/2000（81%）接近上限', 'detail': '文件数达上限的 81%，上限 2000；达 95% 时报 critical', 'at': None, 'fingerprint': 'warning:workspace-quota:console:1620'}]；
  state relayFiles={'total': 1620, 'totalBytes': 65169657}；bus_status
  files=1620。

## 保留件复核
- coding-discipline.md.b64、smoke-latest.json.b64 在位
  （smoke-latest.json 原文在中转区本不存在）。
- 20261215aw 源 .b64+回写原文+.b64、20261215ax 源 .b64
  在位（ax 回写尚未生成，#1350 待执行；源原文在 fleet-ws）。
- standing 相关中转区无此文件；无原文 .b64 未删；在途
  任务文件未删；回滚/备份件未删。
- 拿不准未删：task-1173/measure-1173-now.json.b64
  （解码 223713B 与原文 223845B 不一致）。

## 实删清单（189 件）
### 旧 dated smoke（9，at/au/av 三轮）
- `smoke-20261215at-reply.txt`
- `smoke-20261215at-reply.txt.b64`
- `smoke-20261215at.txt.b64`
- `smoke-20261215au-reply.txt`
- `smoke-20261215au-reply.txt.b64`
- `smoke-20261215au.txt.b64`
- `smoke-20261215av-reply.txt`
- `smoke-20261215av-reply.txt.b64`
- `smoke-20261215av.txt.b64`
### task<=1280 .b64 副本（180，删前逐件解码核 sha 与原文一致）
- `task-1176/tests/test_usage_stale_guard_1176.mjs.b64`
- `task-1177/report-1177.md.b64`
- `task-1179/report.md.b64`
- `task-1179/tests/test_console_archive_trigger_0949.mjs.b64`
- `task-1179/tests/test_console_forbidden_overview_1049.mjs.b64`
- `task-1179/tests/test_console_overview_fold.mjs.b64`
- `task-1179/tests/test_console_overview_height_984.mjs.b64`
- `task-1179/tests/test_console_suite_duration_trend_1014.mjs.b64`
- `task-1180/diff.patch.b64`
- `task-1180/report.md.b64`
- `task-1180/tests/test_alerts_high_1180.mjs.b64`
- `task-1182/cleanup-inventory-20261214.md.b64`
- `task-1182/report.md.b64`
- `task-1183/report.md.b64`
- `task-1184/diff-console.patch.b64`
- `task-1184/diff-server.patch.b64`
- `task-1184/measure-1184.json.b64`
- `task-1184/report.md.b64`
- `task-1184/tests/test_high4_1184.mjs.b64`
- `task-1186/diff-console.patch.b64`
- `task-1186/measure-1186.json.b64`
- `task-1186/report.md.b64`
- `task-1186/tests/test_state_null_guard_1186.mjs.b64`
- `task-1195/console/console.html.b64`
- `task-1195/console/server.mjs.b64`
- `task-1195/diff-console.patch.b64`
- `task-1195/diff-fleet_send.patch.b64`
- `task-1195/diff-server.patch.b64`
- `task-1195/fleet_send.py.b64`
- `task-1195/report.md.b64`
- `task-1195/review_task.py.b64`
- `task-1195/tests/test_audit_phase1_1195.mjs.b64`
- `task-1195/tests/test_console_ws_delete_rename_999.mjs.b64`
- `task-1195/tests/test_console_ws_trash_routes_779.mjs.b64`
- `task-1195/tests/test_fleet_send_usage_stale_1195.py.b64`
- `task-1195/tests/test_review_task_1195.py.b64`
- `task-1198/diff-telegram-bridge.patch.b64`
- `task-1198/diff-watch2.patch.b64`
- `task-1198/report.md.b64`
- `task-1198/scripts/telegram-bridge.py.b64`
- `task-1198/tests/test_telegram_audit_1198.py.b64`
- `task-1198/tests/test_telegram_bridge.py.b64`
- `task-1198/tests/test_watch2.py.b64`
- `task-1198/tests/test_watch2_audit_1198.py.b64`
- `task-1198/watch2.py.b64`
- `task-1199/report.md.b64`
- `task-1202/console-v190.html.b64`
- `task-1202/console/console.html.b64`
- `task-1202/console/server.mjs.b64`
- `task-1202/delivery_gate.py.b64`
- `task-1202/diff-console.patch.b64`
- `task-1202/diff-server.patch.b64`
- `task-1202/report.md.b64`
- `task-1202/server-usage-nudge-writeback.mjs.b64`
- `task-1202/tests/test_audit_phase3_1202.mjs.b64`
- `task-1202/tests/test_delivery_gate.py.b64`
- `task-1203/report.md.b64`
- `task-1204/.env.example.b64`
- `task-1204/boot-tunnel-check.sh.b64`
- `task-1204/build1204.py.b64`
- `task-1204/console-v191.html.b64`
- `task-1204/console/console.html.b64`
- `task-1204/console/server.mjs.b64`
- `task-1204/delivery_gate.py.b64`
- `task-1204/diff-console-v189-v191.patch.b64`
- `task-1204/diff-server-v128-v130.patch.b64`
- `task-1204/fleet-trash-cleanup.sh.b64`
- `task-1204/fleet-ws.mjs.b64`
- `task-1204/fleet_file.py.b64`
- `task-1204/fleet_send.py.b64`
- `task-1204/fleet_state.py.b64`
- `task-1204/manifest.txt.b64`
- `task-1204/read_msg.py.b64`
- `task-1204/report.md.b64`
- `task-1204/run_tests.py.b64`
- `task-1204/scripts/telegram-bridge.py.b64`
- `task-1204/server-usage-nudge-writeback.mjs.b64`
- `task-1204/stress_test.py.b64`
- `task-1204/t8_stress.py.b64`
- `task-1204/tests/test_audit_phase3_1202.mjs.b64`
- `task-1204/tests/test_audit_phase3_1203.py.b64`
- `task-1204/tests/test_audit_phase3_1204.mjs.b64`
- `task-1204/tests/test_delivery_gate.py.b64`
- `task-1204/watch2.py.b64`
- `task-1205/report.md.b64`
- `task-1206/INTEGRATION.md.b64`
- `task-1206/integrate_phase4.py.b64`
- `task-1206/repo/.gitignore.b64`
- `task-1206/repo/cleanup_manifest_gen.py.b64`
- `task-1206/repo/cleanup_phase4.py.b64`
- `task-1206/repo/tests/archive-moves.tsv.b64`
- `task-1206/repo/tests/test_audit_phase4_1206.py.b64`
- `task-1208/diff-1208.patch.b64`
- `task-1208/evidence.txt.b64`
- `task-1208/integration_1208.py.b64`
- `task-1208/report.md.b64`
- `task-1208/review_task.py.b64`
- `task-1208/tests/test_review_task_1208.py.b64`
- `task-1210/build1210.py.b64`
- `task-1210/diff-server-v130-v131.patch.b64`
- `task-1210/report.md.b64`
- `task-1210/server-v131.mjs.b64`
- `task-1210/tests/test_console_dual_listen_1210.mjs.b64`
- `task-1218/fleet_send.py.b64`
- `task-1218/report.md.b64`
- `task-1218/test_fleet_send_dupcheck.py.b64`
- `task-1224/diff-repo-server-v130-to-live-v132.patch.b64`
- `task-1224/report-supplement.md.b64`
- `task-1224/report.md.b64`
- `task-1227/report.md.b64`
- `task-1227/test_console_error_state_1036.mjs.b64`
- `task-1227/test_console_skeleton_0049.mjs.b64`
- `task-1227/test_console_token_localstorage_1052.mjs.b64`
- `task-1227/test_console_write_auth_808.mjs.b64`
- `task-1229/report.md.b64`
- `task-1232/report.md.b64`
- `task-1235/report.md.b64`
- `task-1236/report.md.b64`
- `task-1237/fleet_send.py.b64`
- `task-1237/report.md.b64`
- `task-1237/test_fleet_send_force_override.py.b64`
- `task-1237/test_fleet_send_override_stats_964.py.b64`
- `task-1239/report.md.b64`
- `task-1240/report.md.b64`
- `task-1242/report.md.b64`
- `task-1243/report.md.b64`
- `task-1244/report.md.b64`
- `task-1246/archive-list.md.b64`
- `task-1246/report.md.b64`
- `task-1247/report.md.b64`
- `task-1248/report.md.b64`
- `task-1249/report.md.b64`
- `task-1249/test_385_frontend_unit.mjs.b64`
- `task-1251/report.md.b64`
- `task-1252/report.md.b64`
- `task-1253/report.md.b64`
- `task-1254/report.md.b64`
- `task-1256/report.md.b64`
- `task-1257/report.md.b64`
- `task-1258/report.md.b64`
- `task-1259/report.md.b64`
- `task-1260/report.md.b64`
- `task-1262/report.md.b64`
- `task-1262/test_mirror_sync.py.b64`
- `task-1265/report.md.b64`
- `task-1265/test_integration_system_1265.py.b64`
- `task-1266/report.md.b64`
- `task-1266/run.log.b64`
- `task-1266/run_scenarios.py.b64`
- `task-1267/report.md.b64`
- `task-1267/rewritten/test_420_spec.mjs.b64`
- `task-1267/rewritten/test_console_design_940_spec.mjs.b64`
- `task-1267/rewritten/test_console_file_row_align_948_spec.mjs.b64`
- `task-1268/report.md.b64`
- `task-1268/server.mjs.b64`
- `task-1269/report.md.b64`
- `task-1269/run.log.b64`
- `task-1271/report.md.b64`
- `task-1271/run.log.b64`
- `task-1272/report.md.b64`
- `task-1272/rewritten/test_428_spec.mjs.b64`
- `task-1272/rewritten/test_console_accent_scope_861_spec.mjs.b64`
- `task-1272/rewritten/test_console_diagnosis_ui_spec.mjs.b64`
- `task-1272/run.log.b64`
- `task-1274/report.md.b64`
- `task-1274/run.log.b64`
- `task-1276/report.md.b64`
- `task-1276/rewritten/test_385_frontend_unit_spec.mjs.b64`
- `task-1276/rewritten/test_console_channels_ui_712_spec.mjs.b64`
- `task-1276/run.log.b64`
- `task-1277/report.md.b64`
- `task-1277/run.log.b64`
- `task-1278/report.md.b64`
- `task-1278/功能说明书.md.b64`
- `task-1278/技术文档.md.b64`
- `task-1278/设计手册.md.b64`
- `task-1279/report.md.b64`
- `task-1279/run.log.b64`
- `task-1280/report.md.b64`
- `task-1280/run.log.b64`

## 编码纪律自查
- 新接口鉴权：不适用；密钥不进报告。
- 异常不崩：逐件记录成功/失败，解码不一致不删。
- 状态文件原子写：不适用，清单先落盘 plan.json 再删。
- 同类调用点：候选与禁删同一口径，禁删优先。
- 测试负面/边界：保留件逐件复核，对账计入并行新增。
- 真源/基线 sha：见上。交付 task-1352/report.md 原文+.b64
  双路读回核 sha 一致。
