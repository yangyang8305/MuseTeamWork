#!/usr/bin/env python3
"""tests/test_mirror_sync.py - mirror_sync 模块合并测试（任务 #1708）。

按 #1680 test consolidation 合并计划第一批三件组：共享区 tests/ 中
mirror_sync 相关 3 件（test_mirror_sync.py /
test_mirror_sync_readme_prefix_dedup.py / test_mirror_sync_perf_790.py）
合并为一个模块文件候选，只出候选、不删原件、不合入。原文件名作
节名保追溯；测试类名、方法名与断言原文不变；三件顶层符号无同名
冲突（本轮 AST 核对），辅助与常量原名保留；导入与 sys.path
定位合并一份。perf 节专属符号 load_hash_cache 单独 try 导入：
被测件缺该符号时只让 perf 节用例报错，不拖垮其余两节
（原件三文件隔离的等价保留，不掩盖缺失——缺失仍红）。

分组（编码纪律卡第十二章单体/结合/系统）：
- 单体组：diff 计数/sha/b64 归一/冲突判定、merge_append_log
  合并去重（653/668）与同轮次前缀去重（684），纯函数判定。
- 结合组：verify-fetch、apply/prune、先删后写（616）、清单失败、
  CLI 用法错误、凭证默认值、apply 合并 README（653/668）与
  哈希缓存（790），tempfile + mock，不连现网。
- 系统组：真实快照计数（612 精简夹具 + CLI 报告），仍为夹具
  模拟、非现网真链路，明说。

检查项对账：合并前 3 件共 69 例（50+8+11）、断言调用 200 处
（148+21+31，AST 静态计数）；合并后同为 69 例、200 处
（报告附本轮实测与红件定位）。

运行：python3 -m unittest discover -s tests -v
（mirror_sync.py 须在仓库根或 PYTHONPATH 里。）
"""
import hashlib
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import mirror_sync
from mirror_sync import (
    DiffResult, MirrorSyncError, _read_secret, apply_diff, diff_manifests,
    load_manifest, merge_append_log, MERGE_APPEND_FILES,
    normalize_mirror_entries, render_report, scan_repo_dir,
    verify_unverified,
)

try:
    from mirror_sync import load_hash_cache
except ImportError:  # 被测件无哈希缓存（790 前版本）：perf 节用例报错，其余节不受影响
    load_hash_cache = None


# main 节夹具与辅助（原 test_mirror_sync.py）

# 真实快照精简夹具：{"repo": [[path, sha_token]], "mirror": [[path, sha_token]]}，只保留 sha 相等关系。
REAL_SNAPSHOT_FIXTURE = {"repo":[["tests/README.md","s0"],["tests/alerts-history.json","s1"],["tests/behavior_408.py","s2"],["tests/behavior_408_results.json","s3"],["tests/console_height_check.py","s4"],["tests/fixture_435_alerts.json","s5"],["tests/gen-fixture406.mjs","s6"],["tests/height_408.py","s7"],["tests/height_408_results.json","s8"],["tests/height_410.py","s9"],["tests/height_410_results.json","s10"],["tests/mutate_406.mjs","s11"],["tests/mutate_406_results.json","s12"],["tests/probe_410.py","s13"],["tests/probe_410_after.json","s14"],["tests/probe_410_breakpoint_after.json","s15"],["tests/probe_410_rca_after.json","s16"],["tests/probe_breakpoint.py","s17"],["tests/probe_rca.py","s18"],["tests/regression_410.py","s19"],["tests/regression_410_results.json","s20"],["tests/run-integration-system-phase-b.json","s21"],["tests/run-integration-system.json","s22"],["tests/run-summary.jsonl","s23"],["tests/run_fake_bus_443.mjs","s24"],["tests/serve_fixed.py","s25"],["tests/server-usage-line-fingerprint.mjs","s26"],["tests/server-usage-near-fingerprint.mjs","s27"],["tests/stub_server.mjs","s28"],["tests/test_385_flaky_diagnosis.md","s29"],["tests/test_385_flaky_fix-run1.log","s30"],["tests/test_385_flaky_fix-run2.log","s31"],["tests/test_385_flaky_fix-run3.log","s32"],["tests/test_385_flaky_run1.log","s33"],["tests/test_385_flaky_run2.log","s34"],["tests/test_385_flaky_run3.log","s34"],["tests/test_385_frontend_interaction.mjs","s35"],["tests/test_385_integration_system.py","s36"],["tests/test_406.mjs","s37"],["tests/test_406_results.json","s38"],["tests/test_408.mjs","s39"],["tests/test_408_results.json","s40"],["tests/test_410.mjs","s41"],["tests/test_410_results.json","s42"],["tests/test_420.mjs","s43"],["tests/test_423.mjs","s44"],["tests/test_428.mjs","s45"],["tests/test_430.mjs","s46"],["tests/test_435.mjs","s47"],["tests/test_437.mjs","s48"],["tests/test_443.mjs","s49"],["tests/test_445-fixture.md","s50"],["tests/test_445.mjs","s51"],["tests/test_alert_push.py","s52"],["tests/test_alert_watchdog.py","s53"],["tests/test_auto_reassign_readback_v2.mjs","s54"],["tests/test_auto_reassign_timeout.mjs","s55"],["tests/test_bridge_adapter.py","s56"],["tests/test_browser_sync.py","s57"],["tests/test_bulk_review_retry.mjs","s58"],["tests/test_bus_call.sh","s59"],["tests/test_console_auto_reassign_inquiry.mjs","s60"],["tests/test_console_auto_reassign_usage_gate.mjs","s61"],["tests/test_console_diagnosis_snapshots.mjs","s62"],["tests/test_console_diagnosis_snapshots_ui.mjs","s63"],["tests/test_console_diagnosis_ui.mjs","s64"],["tests/test_console_dispatch_pause.mjs","s65"],["tests/test_console_heartbeat_timeline.mjs","s66"],["tests/test_console_heartbeat_timeline_ui.mjs","s67"],["tests/test_console_height_check.py","s68"],["tests/test_console_inbox_dedup.mjs","s69"],["tests/test_console_member_profiles.mjs","s70"],["tests/test_console_overview_avatar.mjs","s71"],["tests/test_console_position_ui.mjs","s72"],["tests/test_console_present_376.mjs","s73"],["tests/test_console_review_bulk.mjs","s74"],["tests/test_console_review_dedup.mjs","s75"],["tests/test_console_review_owner_decision_server.mjs","s76"],["tests/test_console_review_owner_decision_ui.mjs","s77"],["tests/test_console_soul.mjs","s78"],["tests/test_console_state_relayfiles.mjs","s79"],["tests/test_console_state_slim.mjs","s80"],["tests/test_console_template_manual_usage_gate.mjs","s81"],["tests/test_console_theme_light_373.mjs","s82"],["tests/test_console_usage_auto_nudge.mjs","s83"],["tests/test_console_usage_auto_nudge_exclude_coordinator.mjs","s84"],["tests/test_console_usage_freshness.mjs","s85"],["tests/test_console_usage_spike.mjs","s86"],["tests/test_ensure_tunnel.py","s87"],["tests/test_flaky_first_run_log.mjs","s88"],["tests/test_fleet_file_double_b64.py","s89"],["tests/test_fleet_file_force_overwrite.py","s90"],["tests/test_fleet_file_get_3arg.py","s91"],["tests/test_fleet_file_listsha.py","s92"],["tests/test_fleet_file_put_conflict.py","s93"],["tests/test_fleet_file_put_double_b64.py","s94"],["tests/test_fleet_file_put_retry.py","s95"],["tests/test_fleet_file_raw.py","s96"],["tests/test_fleet_file_rawb64.py","s97"],["tests/test_fleet_file_sha_prefix.py","s98"],["tests/test_fleet_send_dispatch_log.py","s99"],["tests/test_fleet_send_dupcheck.py","s100"],["tests/test_fleet_send_timeout_confirm.py","s101"],["tests/test_fleet_send_timeout_retry.py","s102"],["tests/test_fleet_send_title.py","s103"],["tests/test_fleet_send_topic_auto_stopword.py","s104"],["tests/test_fleet_send_topic_dupcheck.py","s105"],["tests/test_fleet_send_transcript.py","s106"],["tests/test_fleet_send_transcript_isolation.py","s107"],["tests/test_fleet_state_headseq.py","s108"],["tests/test_fleet_ws.py","s109"],["tests/test_ghostbus_core.mjs","s110"],["tests/test_ghostbus_put_guard.mjs","s111"],["tests/test_latency_baseline.py","s112"],["tests/test_lease_expiry_reassign.mjs","s113"],["tests/test_liveness_gate.py","s114"],["tests/test_p0fix.py","s115"],["tests/test_p1p2fix-results.json","s116"],["tests/test_p1p2fix.py","s117"],["tests/test_restore_drill.py","s118"],["tests/test_retry_schedule.py","s119"],["tests/test_review_writeback.py","s120"],["tests/test_round_check2.py","s121"],["tests/test_run_tests_summary.py","s122"],["tests/test_run_tests_timeout.py","s123"],["tests/test_telegram_bridge.py","s124"],["tests/test_usage_autopause.mjs","s125"],["tests/test_usage_freshness.py","s126"],["tests/test_usage_history.py","s127"],["tests/test_usage_line_fingerprint.mjs","s128"],["tests/test_usage_near_fingerprint.mjs","s129"],["tests/test_usage_weekly_report.py","s130"],["tests/test_verify_restore.py","s131"],["tests/test_watch2.py","s132"],["tests/test_weekly_usage_report.py","s133"],["tests/__pycache__/test_385_integration_system.cpython-312.pyc","s134"],["tests/__pycache__/test_alert_push.cpython-312.pyc","s135"],["tests/__pycache__/test_alert_watchdog.cpython-312.pyc","s136"],["tests/__pycache__/test_bridge_adapter.cpython-312.pyc","s137"],["tests/__pycache__/test_browser_sync.cpython-312.pyc","s138"],["tests/__pycache__/test_console_height_check.cpython-312.pyc","s139"],["tests/__pycache__/test_ensure_tunnel.cpython-312.pyc","s140"],["tests/__pycache__/test_fleet_file_double_b64.cpython-312.pyc","s141"],["tests/__pycache__/test_fleet_file_force_overwrite.cpython-312.pyc","s142"],["tests/__pycache__/test_fleet_file_get_3arg.cpython-312.pyc","s143"],["tests/__pycache__/test_fleet_file_listsha.cpython-312.pyc","s144"],["tests/__pycache__/test_fleet_file_put_conflict.cpython-312.pyc","s145"],["tests/__pycache__/test_fleet_file_put_double_b64.cpython-312.pyc","s146"],["tests/__pycache__/test_fleet_file_put_retry.cpython-312.pyc","s147"],["tests/__pycache__/test_fleet_file_raw.cpython-312.pyc","s148"],["tests/__pycache__/test_fleet_file_rawb64.cpython-312.pyc","s149"],["tests/__pycache__/test_fleet_file_sha_prefix.cpython-312.pyc","s150"],["tests/__pycache__/test_fleet_send_dispatch_log.cpython-312.pyc","s151"],["tests/__pycache__/test_fleet_send_dupcheck.cpython-312.pyc","s152"],["tests/__pycache__/test_fleet_send_timeout_confirm.cpython-312.pyc","s153"],["tests/__pycache__/test_fleet_send_timeout_retry.cpython-312.pyc","s154"],["tests/__pycache__/test_fleet_send_title.cpython-312.pyc","s155"],["tests/__pycache__/test_fleet_send_topic_auto_stopword.cpython-312.pyc","s156"],["tests/__pycache__/test_fleet_send_topic_dupcheck.cpython-312.pyc","s157"],["tests/__pycache__/test_fleet_send_transcript.cpython-312.pyc","s158"],["tests/__pycache__/test_fleet_send_transcript_isolation.cpython-312.pyc","s159"],["tests/__pycache__/test_fleet_state_headseq.cpython-312.pyc","s160"],["tests/__pycache__/test_fleet_ws.cpython-312.pyc","s161"],["tests/__pycache__/test_latency_baseline.cpython-312.pyc","s162"],["tests/__pycache__/test_liveness_gate.cpython-312.pyc","s163"],["tests/__pycache__/test_p0fix.cpython-312.pyc","s164"],["tests/__pycache__/test_p1p2fix.cpython-312.pyc","s165"],["tests/__pycache__/test_restore_drill.cpython-312.pyc","s166"],["tests/__pycache__/test_retry_schedule.cpython-312.pyc","s167"],["tests/__pycache__/test_review_writeback.cpython-312.pyc","s168"],["tests/__pycache__/test_round_check2.cpython-312.pyc","s169"],["tests/__pycache__/test_round_check2_544.cpython-312.pyc","s170"],["tests/__pycache__/test_run_tests_summary.cpython-312.pyc","s171"],["tests/__pycache__/test_run_tests_timeout.cpython-312.pyc","s172"],["tests/__pycache__/test_telegram_bridge.cpython-312.pyc","s173"],["tests/__pycache__/test_usage_freshness.cpython-312.pyc","s174"],["tests/__pycache__/test_usage_history.cpython-312.pyc","s175"],["tests/__pycache__/test_usage_weekly_report.cpython-312.pyc","s176"],["tests/__pycache__/test_verify_restore.cpython-312.pyc","s177"],["tests/__pycache__/test_watch2.cpython-312.pyc","s178"],["tests/__pycache__/test_weekly_usage_report.cpython-312.pyc","s179"],["tests/fixtures/heartbeat-log.json","s180"],["tests/fixtures/member-worker-02.json","s181"],["tests/fixtures/project-demo.json","s182"],["tests/fixtures/review-bulk-tasks.json","s183"],["tests/fixtures/stub_short.html","s184"],["tests/fixtures/stub_tall.html","s185"],["tests/fixtures/task-423-duplicate-comments.json","s186"],["tests/fixtures/test_flaky_first_run_log.mjs","s88"],["tests/fixtures/live/alerts-history.json","s187"],["tests/fixtures/live/alerts-silence.json","s188"],["tests/fixtures/live/alerts.json","s189"],["tests/fixtures/live/audit.json","s190"],["tests/fixtures/live/auto-reassign.json","s191"],["tests/fixtures/live/diagnosis.json","s192"],["tests/fixtures/live/inbox.json","s193"],["tests/fixtures/live/outputs-all.json","s194"],["tests/fixtures/live/profiles.json","s195"],["tests/fixtures/live/projects.json","s196"],["tests/fixtures/live/review.json","s197"],["tests/fixtures/live/state.json","s198"],["tests/fixtures/live/task-390.json","s199"],["tests/fixtures/live/task-398.json","s200"],["tests/fixtures/live/task-401.json","s201"],["tests/fixtures/live/templates.json","s202"],["tests/fixtures/live/usage-history.json","s203"],["tests/fixtures/live/ws-root.json","s204"],["tests/fixtures/live/ws-usage.json","s205"]],"mirror":[["tests/test_review_writeback.py.b64","s206"],["tests/test_console_audit_log.mjs.b64","s207"],["tests/test_console_liveness_gate.mjs.b64","s208"],["tests/test_console_ws_usage.mjs.b64","s209"],["tests/test_console_member_uptime.mjs.b64","s210"],["tests/test_weekly_usage_report.py.b64","s211"],["tests/test_console_member_profiles.mjs.b64","s212"],["tests/test_console_template_vars.mjs.b64","s213"],["tests/test_fleet_ws_versions.mjs.b64","s214"],["tests/test_console_ws_versions.mjs.b64","s215"],["tests/test_bus_inbox_page.mjs.b64","s216"],["tests/test_console_inbox_page.mjs.b64","s217"],["tests/test_fleet_ws_orphan_fix.mjs.b64","s218"],["tests/test_console_alert_sample.mjs.b64","s219"],["tests/test_console_avatar.mjs.b64","s220"],["tests/test_console_soul.mjs.b64","s221"],["tests/test_console_ws_search.mjs.b64","s222"],["tests/test_console_uptime_sample.mjs.b64","s223"],["tests/test_console_position.mjs.b64","s224"],["tests/test_console_height_check.py.b64","s225"],["tests/test_console_member_browser.mjs.b64","s226"],["tests/test_console_position_ui.mjs.b64","s227"],["tests/test_console_diagnosis_snapshot.mjs.b64","s228"],["tests/test_console_overview_avatar.mjs.b64","s229"],["tests/test_console_dispatch_pause.mjs.b64","s230"],["tests/test_fleet_send_title.py.b64","s231"],["tests/test_fleet_send_title.py","s232"],["tests/test_console_title_wrap_responsive.mjs.b64","s233"],["tests/test_console_ui_design_371.mjs.b64","s234"],["tests/test_console_tokens_372.mjs.b64","s235"],["tests/test_console_theme_light_373.mjs.b64","s236"],["tests/test_console_present_376.mjs.b64","s237"],["tests/test_console_wide_377.mjs.b64","s238"],["tests/test_fleet_state_headseq.py.b64","s239"],["tests/test_bus_call.sh.b64","s240"],["tests/test_bus_call_results.txt.b64","s241"],["tests/test_394_fleet_file.sh.b64","s242"],["tests/test_385_integration_system.py.b64","s243"],["tests/test_browser_sync.py","s57"],["tests/test_420.mjs","s244"],["tests/test_423.mjs","s245"],["tests/test_console_usage_spike_refix.mjs","s246"],["tests/test_console_usage_nudge.mjs","s247"],["tests/test_430.mjs","s248"],["tests/test_428.mjs","s249"],["tests/test_437.mjs","s48"],["tests/fixtures/review-bulk-tasks.json","s183"],["tests/test_443.mjs.b64","s250"],["tests/run_fake_bus_443.mjs.b64","s251"],["tests/test_445.mjs.b64","s252"],["tests/test_445-fixture.md.b64","s253"],["tests/test_lease_expiry_reassign.mjs.b64","s254"],["tests/test_385_integration_system.py","s36"],["tests/test_flaky_first_run_log.mjs.b64","s88"],["tests/test_fleet_file_rawb64.py","s97"],["tests/fixtures/test_flaky_first_run_log.mjs","s88"],["tests/test_auto_reassign_timeout.mjs.b64","s255"],["tests/test_watch2.py.b64","s256"],["tests/test_a7a_put.sh","s257"],["tests/test_telegram_bridge.py.b64","s258"],["tests/test_console_review_owner_decision.mjs.b64","s259"],["tests/test_console_review_owner_decision_server.mjs.b64","s260"],["tests/test_fleet_file_put_conflict.py.b64","s261"],["tests/fixtures/heartbeat-log.json","s180"],["tests/test_console_heartbeat_timeline_ui.mjs","s67"],["tests/test_console_diagnosis_snapshots_ui.mjs","s262"],["tests/test_console_diagnosis_snapshots.mjs","s62"],["tests/test_ghostbus_core.mjs","s110"],["tests/test_bulk_review_retry.mjs.b64","s263"],["tests/test_auto_reassign_readback_v2.mjs.b64","s264"],["tests/test_ghostbus_put_guard.mjs.b64","s265"],["tests/README.md.b64","s266"],["tests/test_console_heartbeat_timeline.mjs","s66"],["tests/test_fleet_file_sha_prefix.py","s98"],["tests/test_fleet_file_get_3arg.py","s91"],["tests/test_fleet_file_raw.py.b64","s267"],["tests/test_fleet_file_listsha.py.b64","s268"],["tests/test_fleet_file_double_b64.py.b64","s269"],["tests/README.md","s270"],["tests/test_alert_push.py","s52"],["tests/test_round_check2.py.b64","s271"],["tests/test_fleet_file_force_overwrite.py.b64","s90"],["tests/test_385_flaky_run1.log","s33"],["tests/test_385_flaky_run2.log","s34"],["tests/test_385_flaky_run3.log","s34"],["tests/test_385_flaky_fix-run1.log","s30"],["tests/test_385_flaky_fix-run2.log","s31"],["tests/test_385_flaky_fix-run3.log","s32"],["tests/test_console_template_manual_usage_gate.mjs","s81"],["tests/test_385_frontend_interaction.mjs","s272"],["tests/test_385_flaky_diagnosis.md","s29"],["tests/test_385_flaky_546-run1.log","s273"],["tests/test_385_flaky_546-run2.log","s274"],["tests/test_385_flaky_546-run3.log","s275"],["tests/test_latency_baseline.py.b64","s276"],["tests/test_console_state_slim.mjs","s80"],["tests/test_fleet_send_dupcheck.py.b64","s277"],["tests/test_console_auto_reassign_usage_gate.mjs","s61"],["tests/test_console_state_relayfiles.mjs","s79"],["tests/test_usage_weekly_report.py","s130"]]}


def manifest_from_pairs(pairs):
    return {"files": [{"path": p, "bytes": 0, "sha256": s} for p, s in pairs]}


def repo_map_from_pairs(pairs):
    return {p: {"bytes": 0, "sha256": s} for p, s in pairs}


def mirror_map_from_pairs(pairs):
    return {p: {"bytes": 0, "sha256": s} for p, s in pairs}


# dedup 节常量（原 test_mirror_sync_readme_prefix_dedup.py，06:49 复现场景）

SHORT_0649 = "2026-12-09 06:49 轮：PRODUCT.md 缺陷清单 mirror_sync 行"
LONG_0649 = ("2026-12-09 06:49 轮：PRODUCT.md 缺陷清单 mirror_sync 行——"
             "同轮次前缀改写去重修（#684）")


# perf 节辅助（原 test_mirror_sync_perf_790.py）

def _write(root, rel, data):
    full = os.path.join(root, rel)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "wb") as f:
        f.write(data)
    return full


# =====================================================================
# 单体组（unit）：纯判定/合并逻辑，不连现网。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_mirror_sync.py（判定与合并部分）
# diff 计数、sha 不一致、b64 归一、冲突优先 raw、merge_append_log 653/668。
# ---------------------------------------------------------------------

class TestDiffCountsSynthetic(unittest.TestCase):
    """合成小夹具：dry-run 计数。"""

    def test_counts(self):
        repo = repo_map_from_pairs([
            ("tests/a.py", "s1"), ("tests/b.py", "s2"), ("tests/c.py", "s3"),
            ("tests/d.py", "s4"), ("tests/e.py", "s5"),
        ])
        mirror = mirror_map_from_pairs([
            ("tests/a.py", "s1"),            # 相同
            ("tests/b.py", "sX"),            # 原始文本、sha 不同 -> 修改
            ("tests/c.py.b64", "sY"),        # .b64 存放、sha 不同 -> 未核实
            ("tests/gone.py", "s9"),         # 缺失
        ])
        diff = diff_manifests(repo, mirror)
        self.assertEqual(diff.counts["added"], 2)       # d.py、e.py
        self.assertEqual(diff.counts["modified"], 1)    # b.py
        self.assertEqual(diff.counts["missing"], 1)     # gone.py
        self.assertEqual(diff.counts["unverified"], 1)  # c.py
        self.assertEqual(diff.counts["unchanged"], 1)   # a.py


class TestSha256Mismatch(unittest.TestCase):
    """sha256 不一致判定：同名不同 sha 为修改，同名同 sha 为相同。"""

    def test_same_sha_is_unchanged(self):
        diff = diff_manifests(
            repo_map_from_pairs([("tests/a.py", "abc")]),
            mirror_map_from_pairs([("tests/a.py", "abc")]))
        self.assertEqual(diff.unchanged, ["tests/a.py"])
        self.assertEqual(diff.modified, [])

    def test_different_sha_is_modified(self):
        diff = diff_manifests(
            repo_map_from_pairs([("tests/a.py", "abc")]),
            mirror_map_from_pairs([("tests/a.py", "def")]))
        self.assertEqual(diff.modified, ["tests/a.py"])
        self.assertEqual(diff.unchanged, [])


class TestB64Normalization(unittest.TestCase):
    """镜像 tests/x.b64 对应仓库 tests/x；列表 sha 不同时记未核实，不算修改。"""

    def test_b64_entry_matches_repo_path(self):
        diff = diff_manifests(
            repo_map_from_pairs([("tests/x.mjs", "abc")]),
            mirror_map_from_pairs([("tests/x.mjs.b64", "zzz")]))
        self.assertEqual(diff.added, [])
        self.assertEqual(diff.missing, [])
        self.assertEqual(diff.unverified, ["tests/x.mjs"])
        self.assertEqual(diff.modified, [])

    def test_b64_entry_same_list_sha_is_unchanged(self):
        # .b64 名存原始文本时（fleet_file.py #453）列表 sha 即内容 sha。
        diff = diff_manifests(
            repo_map_from_pairs([("tests/x.mjs", "abc")]),
            mirror_map_from_pairs([("tests/x.mjs.b64", "abc")]))
        self.assertEqual(diff.unchanged, ["tests/x.mjs"])


class TestCollision(unittest.TestCase):
    """同一归一化路径原始文本与 .b64 并存：告警并优先用原始文本比对。"""

    def test_collision_prefers_raw(self):
        mirror = mirror_map_from_pairs([
            ("tests/x.py.b64", "zzz"),
            ("tests/x.py", "abc"),
        ])
        normalized, collisions, _ = normalize_mirror_entries(mirror)
        self.assertEqual(len(collisions), 1)
        self.assertEqual(collisions[0][0], "tests/x.py")
        self.assertFalse(normalized["tests/x.py"]["stored_b64"])
        diff = diff_manifests(
            repo_map_from_pairs([("tests/x.py", "abc")]), mirror)
        self.assertEqual(diff.unchanged, ["tests/x.py"])
        self.assertEqual(diff.counts["collisions"], 1)


class TestMergeAppendLog653(unittest.TestCase):
    """任务 #653：merge_append_log 行级并集合并（纯函数）。"""

    def test_repo_extra_lines_appended_in_repo_order(self):
        # 共享区基线行全部保留、顺序不变；仓库侧多出的行按仓库顺序追加到末尾。
        mirror = "# tests 说明\n- 2026-12-08 14:49 第 1 轮\n"
        repo = "# tests 说明\n- 2026-12-08 14:49 第 1 轮\n- 2026-12-08 15:49 第 2 轮\n- 2026-12-08 16:49 第 3 轮\n"
        merged = merge_append_log(mirror, repo)
        self.assertEqual(merged, "# tests 说明\n- 2026-12-08 14:49 第 1 轮\n- 2026-12-08 15:49 第 2 轮\n- 2026-12-08 16:49 第 3 轮\n")

    def test_mirror_only_lines_kept(self):
        # 共享区独有的行保留在原位；直接覆盖会丢掉这一行。
        mirror = "base\n- mirror-only 16:49 补记\n"
        repo = "base\n- repo-new\n"
        merged = merge_append_log(mirror, repo)
        self.assertIn("- mirror-only 16:49 补记\n", merged)
        self.assertIn("- repo-new\n", merged)
        self.assertTrue(merged.index("- mirror-only 16:49 补记") <
                        merged.index("- repo-new"))

    def test_duplicate_lines_not_duplicated(self):
        # 两边都有的行只出现一次；仓库内重复的行也只追加一次。
        mirror = "a\nb\n"
        repo = "a\nb\nc\nc\n"
        self.assertEqual(merge_append_log(mirror, repo), "a\nb\nc\n")
        # 仓库是共享区的严格子集时合并结果即共享区内容（不丢行、不重复）。
        self.assertEqual(merge_append_log("a\nb\nc\n", "a\nb\n"), "a\nb\nc\n")

    def test_trailing_newline_preserved(self):
        # 任一侧以换行结尾则结果以换行结尾；两侧都没有时不补换行。
        self.assertEqual(merge_append_log("a\n", "a\nb"), "a\nb\n")
        self.assertEqual(merge_append_log("a", "a\nb\n"), "a\nb\n")
        self.assertEqual(merge_append_log("a", "b"), "a\nb")
        self.assertEqual(merge_append_log("", ""), "")


class TestMergeAppendLog668(unittest.TestCase):
    """任务 #668：merge_append_log 追加新增行时把其前的空行分隔符一并带上。"""

    def test_new_log_line_carries_blank_separator(self):
        # 缺陷 #668：镜像里别处已有空行时，旧版把新增日志前的空行分隔符
        # 当成“已在共享区集合”判重丢掉；新版把分隔符一并带上。
        mirror = "# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
        repo = ("# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
                "\n- 2026-12-08 15:49 第 2 轮\n")
        self.assertEqual(merge_append_log(mirror, repo), repo)

    def test_multiple_new_lines_each_carry_separator(self):
        # 多行新增时每条新增日志各带自己的空行分隔符。
        mirror = "# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
        repo = ("# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
                "\n- 2026-12-08 15:49 第 2 轮\n"
                "\n- 2026-12-08 16:49 第 3 轮\n")
        self.assertEqual(merge_append_log(mirror, repo), repo)

    def test_separator_not_duplicated_when_mirror_ends_with_blank(self):
        # 分隔符已在共享区原文末尾时不再重复追加，不出现连续两个空行。
        mirror = "# tests 说明\n- 2026-12-08 14:49 第 1 轮\n\n"
        repo = ("# tests 说明\n- 2026-12-08 14:49 第 1 轮\n"
                "\n- 2026-12-08 15:49 第 2 轮\n")
        merged = merge_append_log(mirror, repo)
        self.assertEqual(merged, repo)
        self.assertEqual(merged.count("\n\n"), 1)

    def test_mirror_only_lines_kept_with_separator(self):
        # 共享区独有的行保留在原位，新增日志连同分隔符追加到末尾。
        mirror = ("# tests 说明\n\n- 2026-12-08 16:49 总管补记\n"
                  "- 2026-12-08 14:49 第 1 轮\n")
        repo = ("# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
                "\n- 2026-12-08 15:49 第 2 轮\n")
        self.assertEqual(merge_append_log(mirror, repo),
                         "# tests 说明\n\n- 2026-12-08 16:49 总管补记\n"
                         "- 2026-12-08 14:49 第 1 轮\n"
                         "\n- 2026-12-08 15:49 第 2 轮\n")

    def test_no_new_lines_text_unchanged(self):
        # 无新增行时原文一字不动：仓库与共享区相同，或仓库只多一个末尾空行。
        mirror = "# tests 说明\n\n- 2026-12-08 14:49 第 1 轮\n"
        self.assertEqual(merge_append_log(mirror, mirror), mirror)
        self.assertEqual(merge_append_log(mirror, mirror + "\n"), mirror)
        self.assertEqual(merge_append_log("a\nb\n", "a\nb\n"), "a\nb\n")

    def test_trailing_newline_rule_unchanged(self):
        # 末尾换行规则不变：任一侧以换行结尾则结果以换行结尾，否则不补。
        self.assertEqual(merge_append_log("a\n", "a\n\nb"), "a\n\nb\n")
        self.assertEqual(merge_append_log("a", "a\n\nb"), "a\n\nb")
        self.assertEqual(merge_append_log("a", "a\n\nb\n"), "a\n\nb\n")
        self.assertEqual(merge_append_log("a\n\nb\n", "a\n\nb\n"), "a\n\nb\n")

    def test_duplicate_new_line_separator_appended_once(self):
        # 仓库里重复的新增行只追加一次，分隔符也只追加一次。
        self.assertEqual(merge_append_log("a\n", "a\n\nb\n\nb\n"), "a\n\nb\n")

    def test_adjacent_new_lines_share_no_separator(self):
        # 两行新增行紧邻（其间无空行）时，只有第一行带分隔符，第二行不补空行。
        self.assertEqual(merge_append_log("a\n", "a\n\nb\nc\n"), "a\n\nb\nc\n")

# ---------------------------------------------------------------------
# 节：test_mirror_sync_readme_prefix_dedup.py
# #684 merge_append_log 同轮次前缀改写去重（方案 a）。
# ---------------------------------------------------------------------

class TestReadmePrefixDedup684(unittest.TestCase):
    """任务 #684：merge_append_log 同轮次前缀改写去重（方案 a）。"""

    def test_short_then_edited_long_keeps_single_long_line(self):
        # 复现 06:49 场景：短行先同步，本地原地改长后再同步，合并后只有一条
        # 06:49 行且内容为长版（旧版会在末尾又追加一条长行，造成两条）。
        base = "# tests 说明\n"
        step1 = merge_append_log(base, base + SHORT_0649 + "\n")
        self.assertEqual(step1.count("2026-12-09 06:49 轮："), 1)
        self.assertIn(SHORT_0649, step1)
        step2 = merge_append_log(step1, base + LONG_0649 + "\n")
        self.assertEqual(step2.count("2026-12-09 06:49 轮："), 1)
        # 按行断言（长版行首与短版相同，子串断言会误判）：只剩长版一行。
        self.assertEqual([l for l in step2.splitlines()
                          if "2026-12-09 06:49 轮：" in l], [LONG_0649])

    def test_replacement_keeps_original_position(self):
        # 原地替换：改长后的行留在旧行原来的位置，不被挪到末尾。
        mirror = "# tests 说明\n" + SHORT_0649 + "\n- 2026-12-08 14:49 第 1 轮\n"
        repo = "# tests 说明\n" + LONG_0649 + "\n- 2026-12-08 14:49 第 1 轮\n"
        merged = merge_append_log(mirror, repo)
        self.assertEqual(merged, "# tests 说明\n" + LONG_0649 +
                         "\n- 2026-12-08 14:49 第 1 轮\n")

    def test_different_rounds_both_kept(self):
        # 不同轮次的两行各保留一条，互不影响。
        mirror = "# tests 说明\n2026-12-09 06:49 轮：甲\n"
        repo = ("# tests 说明\n2026-12-09 06:49 轮：甲\n"
                "2026-12-09 07:09 轮：乙\n")
        merged = merge_append_log(mirror, repo)
        self.assertEqual(merged.count("2026-12-09 06:49 轮："), 1)
        self.assertEqual(merged.count("2026-12-09 07:09 轮："), 1)
        self.assertIn("2026-12-09 06:49 轮：甲\n", merged)
        self.assertIn("2026-12-09 07:09 轮：乙\n", merged)

    def test_blank_separator_preserved_on_replace_and_append(self):
        # 空行分隔符（#668）仍保留：改长替换时行前的空行不动；新增轮次行
        # 仍连同其前的空行分隔符一起追加。
        mirror = "# tests 说明\n\n" + SHORT_0649 + "\n"
        repo = ("# tests 说明\n\n" + LONG_0649 + "\n"
                "\n2026-12-09 07:09 轮：乙\n")
        merged = merge_append_log(mirror, repo)
        self.assertEqual(merged, "# tests 说明\n\n" + LONG_0649 +
                         "\n\n2026-12-09 07:09 轮：乙\n")

    def test_existing_duplicate_prefix_lines_collapsed(self):
        # 共享区已并存短版与长版（06:49 短行在 246 行、长版在 248 行）时
        # 再同步：仓库只有长版，合并后只剩一条长版 06:49 行。
        mirror = ("# tests 说明\n" + SHORT_0649 + "\n其他行\n" +
                  LONG_0649 + "\n")
        repo = "# tests 说明\n" + LONG_0649 + "\n"
        merged = merge_append_log(mirror, repo)
        self.assertEqual(merged.count("2026-12-09 06:49 轮："), 1)
        # 按行断言（长版行首与短版相同，子串断言会误判）：只剩长版一行。
        self.assertEqual([l for l in merged.splitlines()
                          if "2026-12-09 06:49 轮：" in l], [LONG_0649])
        self.assertIn("其他行\n", merged)

    def test_old_exact_dedup_still_applies(self):
        # 旧合并口径（#653）仍过：精确相同的行不重复追加；仓库是共享区
        # 的严格子集时合并结果即共享区内容；共享区独有行保留在原位。
        self.assertEqual(merge_append_log("a\nb\n", "a\nb\nc\nc\n"),
                         "a\nb\nc\n")
        self.assertEqual(merge_append_log("a\nb\nc\n", "a\nb\n"),
                         "a\nb\nc\n")
        merged = merge_append_log("base\n- mirror-only\n",
                                  "base\n- repo-new\n")
        self.assertIn("- mirror-only\n", merged)
        self.assertTrue(merged.index("- mirror-only") <
                        merged.index("- repo-new"))

    def test_lines_without_round_prefix_use_exact_match(self):
        # 无“轮：”前缀的行仍按精确比对：同一时间戳、不同后缀的两行是两条
        # 不同的行，不触发前缀替换。
        mirror = "2026-12-09 06:49 记甲\n"
        repo = "2026-12-09 06:49 记甲\n2026-12-09 06:49 记乙\n"
        merged = merge_append_log(mirror, repo)
        self.assertIn("2026-12-09 06:49 记甲\n", merged)
        self.assertIn("2026-12-09 06:49 记乙\n", merged)

    def test_repeated_sync_is_idempotent(self):
        # 反复同步幂等：改长后多次同步，06:49 行始终只有一条长版。
        base = "# tests 说明\n"
        merged = merge_append_log(base, base + SHORT_0649 + "\n")
        repo_long = base + LONG_0649 + "\n"
        for _ in range(3):
            merged = merge_append_log(merged, repo_long)
        self.assertEqual(merged.count("2026-12-09 06:49 轮："), 1)
        self.assertEqual(merged, repo_long)

# =====================================================================
# 结合组（integration）：tempfile + mock，CLI/apply/缓存接缝。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_mirror_sync.py（apply 与 CLI 部分）
# verify-fetch、apply/prune、先删后写 616、清单失败、CLI 用法错误、凭证默认值、apply 合并 README 653/668。
# ---------------------------------------------------------------------

class TestVerifyFetch(unittest.TestCase):
    """--verify-fetch：取回解码后把未核实逐项定性为相同或修改。"""

    def setUp(self):
        self.repo = repo_map_from_pairs([
            ("tests/a.mjs", "aaa"), ("tests/b.mjs", "bbb"),
            ("tests/c.mjs", "ccc"),
        ])
        self.mirror = mirror_map_from_pairs([
            ("tests/a.mjs.b64", "zzz"),
            ("tests/b.mjs.b64", "yyy"),
            ("tests/c.mjs.b64", "xxx"),
        ])
        self.diff = diff_manifests(self.repo, self.mirror)
        self.assertEqual(self.diff.unverified,
                         ["tests/a.mjs", "tests/b.mjs", "tests/c.mjs"])

    def test_fetch_reclassifies(self):
        def fetch(path):
            # a 与仓库内容相同，b 不同，c 取回失败。
            if path == "tests/a.mjs.b64":
                return b"content-a"  # sha 不等于 "aaa"，下面用 mock 改写
            if path == "tests/b.mjs.b64":
                return b"content-b"
            raise RuntimeError("network down")

        # 用真实 sha 构造可核对的内容：改写 repo 的 sha 为内容的 sha。
        import hashlib
        self.repo["tests/a.mjs"]["sha256"] = hashlib.sha256(b"content-a").hexdigest()
        self.repo["tests/b.mjs"]["sha256"] = hashlib.sha256(b"other").hexdigest()
        self.diff = diff_manifests(self.repo, self.mirror)
        unchanged, modified, still, errors = verify_unverified(
            self.diff, self.repo, fetch)
        self.assertEqual(unchanged, ["tests/a.mjs"])
        self.assertEqual(modified, ["tests/b.mjs"])
        self.assertEqual(still, ["tests/c.mjs"])
        self.assertIn("tests/c.mjs", errors)
        self.assertEqual(self.diff.modified, ["tests/b.mjs"])
        self.assertEqual(self.diff.unchanged, ["tests/a.mjs"])


class TestApply(unittest.TestCase):
    """--apply 写路径、缺失只列不删、--prune 保护、只碰 tests/。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo_root = self.tmp.name
        os.makedirs(os.path.join(self.repo_root, "tests"))
        for name, content in (("a.py", b"aaa"), ("b.py", b"bbb")):
            with open(os.path.join(self.repo_root, "tests", name), "wb") as f:
                f.write(content)
        self.repo = scan_repo_dir(self.repo_root)
        self.mirror = mirror_map_from_pairs([
            ("tests/a.py", "different-sha"),  # 修改
            ("tests/gone.py", "s9"),          # 缺失
        ])
        self.diff = diff_manifests(self.repo, self.mirror)
        self.puts = []
        self.deletes = []

    def tearDown(self):
        self.tmp.cleanup()

    def test_apply_write_paths(self):
        result = apply_diff(self.diff, self.repo_root,
                            lambda p, t: self.puts.append((p, t)),
                            lambda p: self.deletes.append(p))
        written_paths = [p for p, _ in result.written]
        # 新增 b.py 与修改 a.py 写到 tests/<名>，缺失 gone.py 不写不删。
        self.assertEqual(sorted(written_paths), ["tests/a.py", "tests/b.py"])
        self.assertEqual([p for p, _ in self.puts],
                         ["tests/b.py", "tests/a.py"])
        self.assertEqual(dict(self.puts)["tests/a.py"], "aaa")
        self.assertEqual(dict(self.puts)["tests/b.py"], "bbb")
        # 修改文件先删后写（任务 #616）：写 a.py 前先删旧条目。
        self.assertEqual(self.deletes, ["tests/a.py"])
        self.assertEqual(result.deleted, [])

    def test_missing_listed_not_deleted_without_prune(self):
        apply_diff(self.diff, self.repo_root,
                   lambda p, t: self.puts.append((p, t)),
                   lambda p: self.deletes.append(p))
        self.assertNotIn("tests/gone.py", self.deletes)
        self.assertIn("tests/gone.py", self.diff.missing)

    def test_prune_without_confirm_refused(self):
        with self.assertRaises(MirrorSyncError):
            apply_diff(self.diff, self.repo_root,
                       lambda p, t: self.puts.append((p, t)),
                       lambda p: self.deletes.append(p),
                       prune=True, confirm=False)
        self.assertEqual(self.deletes, [])

    def test_prune_with_confirm_deletes_only_missing(self):
        result = apply_diff(self.diff, self.repo_root,
                            lambda p, t: self.puts.append((p, t)),
                            lambda p: self.deletes.append(p),
                            prune=True, confirm=True)
        self.assertEqual(result.deleted, ["tests/gone.py"])
        # 剪枝只删缺失的 gone.py；修改 a.py 的先删后写另记一笔删（不在
        # result.deleted 里，那是剪枝计数），顺序在剪枝之前。
        self.assertEqual(self.deletes,
                         ["tests/a.py", "tests/gone.py"])

    def test_non_utf8_file_skipped_not_written(self):
        with open(os.path.join(self.repo_root, "tests", "bin.dat"), "wb") as f:
            f.write(b"\xff\xfe\x00binary")
        repo = scan_repo_dir(self.repo_root)
        diff = diff_manifests(repo, self.mirror)
        result = apply_diff(diff, self.repo_root,
                            lambda p, t: self.puts.append((p, t)),
                            lambda p: self.deletes.append(p))
        self.assertNotIn("tests/bin.dat", [p for p, _ in self.puts])
        self.assertIn("tests/bin.dat", [p for p, _ in result.skipped])

    def test_apply_refuses_non_tests_path(self):
        bad = DiffResult(added=["other/x.py"], modified=[], missing=[],
                         unverified=[], unchanged=[], collisions=[],
                         ignored_outside=0)
        with self.assertRaises(MirrorSyncError):
            apply_diff(bad, self.repo_root,
                       lambda p, t: self.puts.append((p, t)),
                       lambda p: self.deletes.append(p))


class TestApplyDeleteThenWrite616(unittest.TestCase):
    """任务 #616 回归：剪枝删实际路径、修改先删后写、.b64 修改项刷新。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo_root = self.tmp.name
        os.makedirs(os.path.join(self.repo_root, "tests"))
        self.calls = []  # ("put"/"delete", path) 按调用顺序记

    def tearDown(self):
        self.tmp.cleanup()

    def _write_repo(self, name, content):
        with open(os.path.join(self.repo_root, "tests", name), "wb") as f:
            f.write(content)

    def _apply(self, diff, prune=False, confirm=False):
        return apply_diff(
            diff, self.repo_root,
            lambda p, t: self.calls.append(("put", p, t)),
            lambda p: self.calls.append(("delete", p)),
            prune=prune, confirm=confirm)

    # a) 剪枝删 normalized[path][path] 实际存储路径（.b64 后缀），不是归一化路径。
    def test_prune_deletes_b64_stored_path(self):
        diff = diff_manifests(
            repo_map_from_pairs([]),
            mirror_map_from_pairs([
                ("tests/test_console_position.mjs.b64", "s224"),
                ("tests/old_raw.py", "s9"),
            ]))
        self.assertEqual(diff.missing,
                         ["tests/old_raw.py", "tests/test_console_position.mjs"])
        result = self._apply(diff, prune=True, confirm=True)
        deletes = [p for kind, p in self.calls if kind == "delete"]
        self.assertEqual(deletes, ["tests/old_raw.py",
                                   "tests/test_console_position.mjs.b64"])
        self.assertEqual(result.deleted, ["tests/old_raw.py",
                                          "tests/test_console_position.mjs.b64"])

    # b) 修改文件先删后写：删在写之前，删的是旧条目，写的是归一化路径。
    def test_modified_delete_before_write_in_order(self):
        self._write_repo("a.py", b"aaa-new")
        self._write_repo("b.py", b"bbb")
        repo = scan_repo_dir(self.repo_root)
        mirror = mirror_map_from_pairs([
            ("tests/a.py", "different-sha"),  # 修改
        ])
        diff = diff_manifests(repo, mirror)
        result = self._apply(diff)
        order = [(kind, p) for kind, p, *_ in self.calls]
        self.assertEqual(order, [("put", "tests/b.py"),
                                 ("delete", "tests/a.py"),
                                 ("put", "tests/a.py")])
        self.assertEqual([p for p, _ in result.written],
                         ["tests/b.py", "tests/a.py"])
        self.assertEqual(result.errors, [])

    # b) 修改文件删失败也不中断：仍尝试 put，写成功就不记错误。
    def test_modified_delete_failure_still_puts(self):
        self._write_repo("a.py", b"aaa-new")
        repo = scan_repo_dir(self.repo_root)
        mirror = mirror_map_from_pairs([("tests/a.py", "different-sha")])
        diff = diff_manifests(repo, mirror)
        puts = []
        result = apply_diff(
            diff, self.repo_root,
            lambda p, t: puts.append((p, t)),
            lambda p: (_ for _ in ()).throw(RuntimeError("not found")))
        self.assertEqual(puts, [("tests/a.py", "aaa-new")])
        self.assertEqual(result.written, [("tests/a.py", 7)])
        self.assertEqual(result.errors, [])

    # c) --verify-fetch 重定性为修改的 .b64 条目：先删 .b64 再以仓库原文写回。
    def test_b64_modified_refresh_after_verify_fetch(self):
        import hashlib
        self._write_repo("x.mjs", b"new-content")
        repo = scan_repo_dir(self.repo_root)
        mirror = mirror_map_from_pairs([("tests/x.mjs.b64", "zzz")])
        diff = diff_manifests(repo, mirror)
        self.assertEqual(diff.unverified, ["tests/x.mjs"])
        unchanged, modified, still, errors = verify_unverified(
            diff, repo, lambda p: b"old-content")
        self.assertEqual(modified, ["tests/x.mjs"])
        self.assertEqual(still, [])
        self.assertEqual(errors, {})
        self.assertEqual(diff.modified, ["tests/x.mjs"])
        result = self._apply(diff)
        order = [(kind, p) for kind, p, *_ in self.calls]
        self.assertEqual(order, [("delete", "tests/x.mjs.b64"),
                                 ("put", "tests/x.mjs")])
        self.assertEqual({c[1]: c[2] for c in self.calls if c[0] == "put"}
                         ["tests/x.mjs"], "new-content")
        self.assertEqual([p for p, _ in result.written], ["tests/x.mjs"])
        self.assertEqual(result.errors, [])

    # a+b) 剪枝混合路径：原始文本缺失删归一化路径，.b64 缺失删 .b64 路径。
    def test_prune_mixed_raw_and_b64(self):
        diff = diff_manifests(
            repo_map_from_pairs([]),
            mirror_map_from_pairs([
                ("tests/a.py", "s1"),
                ("tests/b.mjs.b64", "s2"),
            ]))
        result = self._apply(diff, prune=True, confirm=True)
        self.assertEqual(result.deleted,
                         ["tests/a.py", "tests/b.mjs.b64"])


class TestListingFailure(unittest.TestCase):
    """清单读失败处理：损坏/缺失的清单报错、不写任何东西。"""

    def test_corrupt_manifest_raises(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json",
                                         delete=False) as f:
            f.write("{not json")
            bad = f.name
        try:
            with self.assertRaises(MirrorSyncError):
                load_manifest(bad)
        finally:
            os.unlink(bad)

    def test_missing_manifest_file_returns_1(self):
        out = io.StringIO()
        with redirect_stdout(out):
            rc = mirror_sync.main(["--repo-manifest", "/nonexistent/r.json",
                                   "--mirror-listing", "/nonexistent/m.json"])
        self.assertEqual(rc, 1)

    def test_mcp_listing_failure_raises(self):
        with mock.patch.object(mirror_sync, "mcp_call",
                               side_effect=RuntimeError("bus down")):
            with self.assertRaises(MirrorSyncError):
                mirror_sync.fetch_mirror_listing("worker-02", "tok")


class TestCliUsageErrors(unittest.TestCase):
    """用法错误：--prune 缺 --yes、--apply 缺 --repo-dir 时退出码 2。"""

    def test_prune_without_yes_exits_2(self):
        self.assertEqual(mirror_sync.main(
            ["--repo-dir", "/tmp", "--apply", "--prune"]), 2)

    def test_apply_without_repo_dir_exits_2(self):
        self.assertEqual(mirror_sync.main(["--apply"]), 2)


class TestCredentialDefaults(unittest.TestCase):
    """任务 #619：_read_secret 默认文件名须与仓库实际凭证文件名一致
    （relay-key.txt / chovy-agent-token.txt），环境变量仍可覆盖，
    缺凭证时报错信息须含正确文件名。"""

    def _no_cred_env(self):
        # 只清掉凭证相关的四个变量，其余环境不动。
        return mock.patch.dict(os.environ, {}, clear=False), (
            os.environ.pop("BUS_KEY", None),
            os.environ.pop("BUS_KEY_FILE", None),
            os.environ.pop("BUS_TOKEN", None),
            os.environ.pop("BUS_TOKEN_FILE", None),
        )

    def test_default_key_file_matches_repo(self):
        # 不带环境变量时默认读 ./relay-key.txt。
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, "relay-key.txt"), "w",
                      encoding="utf-8") as f:
                f.write("RELAY-KEY\n")
            old = os.getcwd()
            try:
                os.chdir(d)
                _, saved = self._no_cred_env()
                try:
                    self.assertEqual(
                        _read_secret("BUS_KEY", "BUS_KEY_FILE",
                                     "relay-key.txt"), "RELAY-KEY")
                finally:
                    for k, v in zip(("BUS_KEY", "BUS_KEY_FILE", "BUS_TOKEN",
                                     "BUS_TOKEN_FILE"), saved):
                        if v is not None:
                            os.environ[k] = v
            finally:
                os.chdir(old)

    def test_default_token_file_matches_repo(self):
        # 不带环境变量时默认读 ./chovy-agent-token.txt。
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, "chovy-agent-token.txt"), "w",
                      encoding="utf-8") as f:
                f.write("AGENT-TOKEN\n")
            old = os.getcwd()
            try:
                os.chdir(d)
                _, saved = self._no_cred_env()
                try:
                    self.assertEqual(
                        _read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                                     "chovy-agent-token.txt"), "AGENT-TOKEN")
                finally:
                    for k, v in zip(("BUS_KEY", "BUS_KEY_FILE", "BUS_TOKEN",
                                     "BUS_TOKEN_FILE"), saved):
                        if v is not None:
                            os.environ[k] = v
            finally:
                os.chdir(old)

    def test_env_value_still_overrides_default(self):
        # BUS_KEY / BUS_TOKEN 直接给值时优先于默认文件。
        with mock.patch.dict(os.environ, {"BUS_KEY": "  ENV-KEY  ",
                                          "BUS_TOKEN": "ENV-TOKEN"}):
            self.assertEqual(
                _read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt"),
                "ENV-KEY")
            self.assertEqual(
                _read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                             "chovy-agent-token.txt"), "ENV-TOKEN")

    def test_env_file_still_overrides_default(self):
        # BUS_KEY_FILE / BUS_TOKEN_FILE 指向别处时优先于默认文件。
        # 直接给值的变量优先于文件变量（test_watch2 在导入时
        # setdefault 了 BUS_KEY，全套合跑时它会泄漏进来），
        # 本项测的是文件变量，故先清掉直接给值的变量。
        with tempfile.TemporaryDirectory() as d:
            kp = os.path.join(d, "custom-key.txt")
            tp = os.path.join(d, "custom-token.txt")
            with open(kp, "w", encoding="utf-8") as f:
                f.write("CUSTOM-KEY\n")
            with open(tp, "w", encoding="utf-8") as f:
                f.write("CUSTOM-TOKEN\n")
            saved_key = os.environ.pop("BUS_KEY", None)
            saved_token = os.environ.pop("BUS_TOKEN", None)
            try:
                with mock.patch.dict(os.environ, {"BUS_KEY_FILE": kp,
                                                  "BUS_TOKEN_FILE": tp}):
                    self.assertEqual(
                        _read_secret("BUS_KEY", "BUS_KEY_FILE", "relay-key.txt"),
                        "CUSTOM-KEY")
                    self.assertEqual(
                        _read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                                     "chovy-agent-token.txt"), "CUSTOM-TOKEN")
            finally:
                if saved_key is not None:
                    os.environ["BUS_KEY"] = saved_key
                if saved_token is not None:
                    os.environ["BUS_TOKEN"] = saved_token

    def test_missing_credential_error_names_correct_file(self):
        # 缺凭证时报错须含正确文件名，不再报 bus-key.txt / worker-token.txt。
        with tempfile.TemporaryDirectory() as d:
            old = os.getcwd()
            try:
                os.chdir(d)
                _, saved = self._no_cred_env()
                try:
                    with self.assertRaises(FileNotFoundError) as cm:
                        _read_secret("BUS_KEY", "BUS_KEY_FILE",
                                     "relay-key.txt")
                    self.assertIn("relay-key.txt", str(cm.exception))
                    with self.assertRaises(FileNotFoundError) as cm:
                        _read_secret("BUS_TOKEN", "BUS_TOKEN_FILE",
                                     "chovy-agent-token.txt")
                    self.assertIn("chovy-agent-token.txt", str(cm.exception))
                finally:
                    for k, v in zip(("BUS_KEY", "BUS_KEY_FILE", "BUS_TOKEN",
                                     "BUS_TOKEN_FILE"), saved):
                        if v is not None:
                            os.environ[k] = v
            finally:
                os.chdir(old)

    def test_docstring_defaults_match_repo(self):
        # 模块 docstring 里的默认值说明须与新默认值同步。
        self.assertIn("relay-key.txt", mirror_sync.__doc__)
        self.assertIn("chovy-agent-token.txt", mirror_sync.__doc__)
        self.assertNotIn("bus-key.txt", mirror_sync.__doc__)
        self.assertNotIn("worker-token.txt", mirror_sync.__doc__)


class TestApplyMergeReadme653(unittest.TestCase):
    """任务 #653：--apply 写 tests/README.md 时合并（选方案 a），
    不覆盖共享区侧的 chronological log 行；其他文件仍直接覆盖。"""

    README_REPO = ("# tests 说明\n"
                   "- 2026-12-08 14:49 第 1 轮\n"
                   "- 2026-12-08 15:49 第 2 轮\n")
    README_MIRROR = ("# tests 说明\n"
                     "- 2026-12-08 14:49 第 1 轮\n"
                     "- 2026-12-08 16:49 总管补记\n")

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo_root = self.tmp.name
        os.makedirs(os.path.join(self.repo_root, "tests"))
        with open(os.path.join(self.repo_root, "tests", "README.md"),
                  "w", encoding="utf-8") as f:
            f.write(self.README_REPO)
        with open(os.path.join(self.repo_root, "tests", "other.py"),
                  "w", encoding="utf-8") as f:
            f.write("new-other\n")
        self.repo = scan_repo_dir(self.repo_root)
        # README.md 与 other.py 都是修改（同名、sha 不同）。
        self.mirror = mirror_map_from_pairs([
            ("tests/README.md", "old-readme-sha"),
            ("tests/other.py", "old-other-sha"),
        ])
        self.diff = diff_manifests(self.repo, self.mirror)
        self.assertIn("tests/README.md", self.diff.modified)
        self.assertIn("tests/other.py", self.diff.modified)
        self.puts = []
        self.deletes = []
        self.fetched = []

    def tearDown(self):
        self.tmp.cleanup()

    def _fetch_mirror(self, path):
        self.fetched.append(path)
        if path in ("tests/README.md", "tests/README.md.b64"):
            return self.README_MIRROR.encode("utf-8")
        if path == "tests/other.py":
            return b"old-other\n"
        raise FileNotFoundError(path)

    def _apply(self, fetch_fn):
        return apply_diff(self.diff, self.repo_root,
                          lambda p, t: self.puts.append((p, t)),
                          lambda p: self.deletes.append(p),
                          fetch_fn=fetch_fn)

    def test_repo_appended_log_line_survives_apply(self):
        # 仓库侧先追加一行 log 再跑 --apply：跑完该行仍在写回内容里，
        # 且共享区侧独有的行也合进来（直接覆盖会丢掉共享区那行）。
        result = self._apply(self._fetch_mirror)
        written = dict(self.puts)["tests/README.md"]
        self.assertIn("- 2026-12-08 15:49 第 2 轮\n", written)
        self.assertIn("- 2026-12-08 16:49 总管补记\n", written)
        self.assertEqual(written, "# tests 说明\n"
                                  "- 2026-12-08 14:49 第 1 轮\n"
                                  "- 2026-12-08 16:49 总管补记\n"
                                  "- 2026-12-08 15:49 第 2 轮\n")
        self.assertIn("tests/README.md", result.merged)
        self.assertEqual(self.fetched, ["tests/README.md"])

    def test_mirror_only_lines_merged_in(self):
        # 共享区侧的新行合进来：合并结果同时含两边独有的行，且只出现一次。
        result = self._apply(self._fetch_mirror)
        written = dict(self.puts)["tests/README.md"]
        self.assertEqual(written.count("- 2026-12-08 14:49 第 1 轮\n"), 1)
        self.assertIn("- 2026-12-08 16:49 总管补记\n", written)
        self.assertIn("- 2026-12-08 15:49 第 2 轮\n", written)
        self.assertIn("tests/README.md", result.merged)

    def test_normal_file_still_plain_overwrite(self):
        # 非白名单文件不受影响：other.py 直接以仓库内容覆盖，
        # 共享区侧旧内容不合并进来；写入计数不变。
        result = self._apply(self._fetch_mirror)
        self.assertEqual(dict(self.puts)["tests/other.py"], "new-other\n")
        self.assertNotIn("tests/other.py", result.merged)
        self.assertEqual(self.fetched, ["tests/README.md"])
        self.assertEqual(sorted(p for p, _ in result.written),
                         ["tests/README.md", "tests/other.py"])
        # 合并写入的字节数按实际写回的合并文本计。
        self.assertEqual(dict(result.written)["tests/README.md"],
                         len(dict(self.puts)["tests/README.md"].encode("utf-8")))

    def test_fetch_failure_falls_back_to_plain_write(self):
        # 取回失败时退回直接覆盖（旧行为），不报错、不中断其余文件。
        def failing_fetch(path):
            raise RuntimeError("mirror unreachable")
        result = self._apply(failing_fetch)
        self.assertEqual(dict(self.puts)["tests/README.md"], self.README_REPO)
        self.assertNotIn("tests/README.md", result.merged)
        self.assertEqual(result.errors, [])
        self.assertEqual(dict(self.puts)["tests/other.py"], "new-other\n")

    def test_no_fetch_fn_falls_back_to_plain_write(self):
        # 不传 fetch_fn（旧调用方）时保持直接覆盖，行为不变。
        result = apply_diff(self.diff, self.repo_root,
                            lambda p, t: self.puts.append((p, t)),
                            lambda p: self.deletes.append(p))
        self.assertEqual(dict(self.puts)["tests/README.md"], self.README_REPO)
        self.assertNotIn("tests/README.md", result.merged)

    def test_merge_via_stored_b64_path(self):
        # 共享区以 tests/README.md.b64 存放时：清单 sha 不同先记未核实，
        # --verify-fetch 取回定性为修改后，--apply 合并：取回用 .b64 实际路径，
        # 先删后写删 .b64 路径，写回归一化路径，内容为合并结果。
        mirror = mirror_map_from_pairs([
            ("tests/README.md.b64", "old-readme-b64-sha"),
            ("tests/other.py", "old-other-sha"),
        ])
        diff = diff_manifests(self.repo, mirror)
        self.assertIn("tests/README.md", diff.unverified)
        resolved_unchanged, resolved_modified, still, errors = (
            verify_unverified(diff, self.repo, self._fetch_mirror))
        self.assertEqual(resolved_modified, ["tests/README.md"])
        self.assertEqual(still, [])
        self.assertEqual(errors, {})
        self.fetched.clear()
        result = apply_diff(diff, self.repo_root,
                            lambda p, t: self.puts.append((p, t)),
                            lambda p: self.deletes.append(p),
                            fetch_fn=self._fetch_mirror)
        self.assertEqual(self.fetched, ["tests/README.md.b64"])
        self.assertIn("tests/README.md.b64", self.deletes)
        written = dict(self.puts)["tests/README.md"]
        self.assertIn("- 2026-12-08 15:49 第 2 轮\n", written)
        self.assertIn("- 2026-12-08 16:49 总管补记\n", written)
        self.assertIn("tests/README.md", result.merged)


class TestApplyMergeReadme668(unittest.TestCase):
    """任务 #668：--apply 合并 tests/README.md 时，新增日志的空行分隔符在位。"""

    README_REPO = ("# tests 说明\n\n"
                   "- 2026-12-08 14:49 第 1 轮\n"
                   "\n- 2026-12-08 15:49 第 2 轮\n")
    README_MIRROR = ("# tests 说明\n\n"
                     "- 2026-12-08 14:49 第 1 轮\n"
                     "- 2026-12-08 16:49 总管补记\n")

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo_root = self.tmp.name
        os.makedirs(os.path.join(self.repo_root, "tests"))
        with open(os.path.join(self.repo_root, "tests", "README.md"),
                  "w", encoding="utf-8") as f:
            f.write(self.README_REPO)
        self.repo = scan_repo_dir(self.repo_root)
        self.mirror = mirror_map_from_pairs([
            ("tests/README.md", "old-readme-sha"),
        ])
        self.diff = diff_manifests(self.repo, self.mirror)
        self.assertIn("tests/README.md", self.diff.modified)
        self.puts = []
        self.deletes = []
        self.fetched = []

    def tearDown(self):
        self.tmp.cleanup()

    def _fetch_mirror(self, path):
        self.fetched.append(path)
        if path in ("tests/README.md", "tests/README.md.b64"):
            return self.README_MIRROR.encode("utf-8")
        raise FileNotFoundError(path)

    def test_new_log_line_keeps_blank_separator_via_apply(self):
        # 真实形态：镜像里已有空行，仓库新增一行日志并以空行分隔；
        # --apply 合并写回后分隔符在位（旧版会丢掉这个空行）。
        result = apply_diff(self.diff, self.repo_root,
                            lambda p, t: self.puts.append((p, t)),
                            lambda p: self.deletes.append(p),
                            fetch_fn=self._fetch_mirror)
        written = dict(self.puts)["tests/README.md"]
        self.assertEqual(written, "# tests 说明\n\n"
                                  "- 2026-12-08 14:49 第 1 轮\n"
                                  "- 2026-12-08 16:49 总管补记\n"
                                  "\n- 2026-12-08 15:49 第 2 轮\n")
        self.assertIn("tests/README.md", result.merged)
        self.assertEqual(self.fetched, ["tests/README.md"])

# ---------------------------------------------------------------------
# 节：test_mirror_sync_perf_790.py
# #790 哈希缓存：结果一致、命中跳过哈希、变更仍校验。
# ---------------------------------------------------------------------

class PerfCacheTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = os.path.join(self.tmp.name, "repo")
        self.cache = os.path.join(self.tmp.name, "cache.json")
        _write(self.repo, "tests/a.py", b"print('a')\n" * 10)
        _write(self.repo, "tests/sub/b.mjs", b"// b\n" * 20)
        _write(self.repo, "tests/README.md", b"# log\n\n- one\n")
        _write(self.repo, "tests/data.bin", bytes(range(256)) * 4)

    def tearDown(self):
        self.tmp.cleanup()

    def test_scan_results_identical_cached_vs_uncached(self):
        """优化前后结果一致：缓存扫描与全量扫描返回同一清单。"""
        uncached = scan_repo_dir(self.repo)
        cached = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertEqual(cached, uncached)
        warm = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertEqual(warm, uncached)

    def test_cache_hit_skips_hashing(self):
        """缓存命中路径：第二次扫描不再调 sha256（不读盘、不哈希）。"""
        scan_repo_dir(self.repo, cache_path=self.cache)
        calls = []
        real_sha256 = hashlib.sha256

        def counting(data=b"", *a, **k):
            calls.append(1)
            return real_sha256(data, *a, **k)

        with mock.patch.object(hashlib, "sha256", counting):
            result = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertEqual(calls, [])
        self.assertEqual(result, scan_repo_dir(self.repo))

    def test_changed_size_file_is_rehashed(self):
        """变更文件仍被校验：改了字节数的文件重算哈希、比对判为修改。"""
        before = scan_repo_dir(self.repo, cache_path=self.cache)
        _write(self.repo, "tests/a.py", b"print('a changed')\n" * 10)
        after = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertNotEqual(after["tests/a.py"]["sha256"],
                            before["tests/a.py"]["sha256"])
        mirror = {p: {"bytes": v["bytes"], "sha256": v["sha256"]}
                  for p, v in before.items()}
        diff = diff_manifests(after, mirror)
        self.assertIn("tests/a.py", diff.modified)

    def test_changed_mtime_file_is_rehashed(self):
        """变更文件仍被校验：同字节数、只改 mtime 的文件也重算哈希。"""
        before = scan_repo_dir(self.repo, cache_path=self.cache)
        p = _write(self.repo, "tests/sub/b.mjs", b"// B\n" * 20)
        # 新内容与旧内容等长（同字节数），只改 mtime。
        self.assertEqual(os.path.getsize(p), before["tests/sub/b.mjs"]["bytes"])
        after = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertNotEqual(after["tests/sub/b.mjs"]["sha256"],
                            before["tests/sub/b.mjs"]["sha256"])

    def test_same_size_same_mtime_uses_cache(self):
        """缓存命中语义：内容变了但字节数与 mtime 都还原时命中旧哈希。

        这是与 make 同款的已知取舍（见 mirror_sync.py 模块说明）：
        正常写入一定会改 mtime_ns，所以日常同步不受影响。
        """
        before = scan_repo_dir(self.repo, cache_path=self.cache)
        p = _write(self.repo, "tests/a.py", b"print('a')\n" * 9 + b"print('A')\n")
        rec = load_hash_cache(self.cache)["tests/a.py"]
        st = os.stat(p)
        self.assertEqual(st.st_size, rec["bytes"])  # 新内容与旧内容等长
        os.utime(p, ns=(st.st_atime_ns, rec["mtime_ns"]))  # 把 mtime 还原
        after = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertEqual(after["tests/a.py"]["sha256"],
                         before["tests/a.py"]["sha256"])

    def test_corrupt_cache_falls_back_to_full_scan(self):
        """缓存损坏时退回全量重算，结果仍正确，且缓存被重建。"""
        scan_repo_dir(self.repo, cache_path=self.cache)
        with open(self.cache, "w", encoding="utf-8") as f:
            f.write("{not json!!!")
        result = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertEqual(result, scan_repo_dir(self.repo))
        # 损坏的缓存已被有效缓存重建。
        self.assertEqual(load_hash_cache(self.cache).keys(),
                         set(result.keys()))

    def test_diff_identical_cached_vs_uncached(self):
        """优化前后比对一致：新增/修改/缺失/未核实/相同计数全相同。"""
        repo_map = scan_repo_dir(self.repo, cache_path=self.cache)
        mirror = {}
        for p, v in repo_map.items():
            mirror[p] = {"bytes": v["bytes"], "sha256": v["sha256"]}
        mirror["tests/a.py"]["sha256"] = "0" * 64          # 修改
        mirror["tests/gone.py"] = {"bytes": 1, "sha256": "1" * 64}  # 缺失
        mirror["tests/sub/b.mjs.b64"] = {"bytes": 9, "sha256": "2" * 64}  # 冲突
        del mirror["tests/data.bin"]                          # 新增
        mirror["tests/README.md.b64"] = {"bytes": 9, "sha256": "3" * 64}
        diff_cached = diff_manifests(
            scan_repo_dir(self.repo, cache_path=self.cache), mirror)
        diff_plain = diff_manifests(scan_repo_dir(self.repo), mirror)
        self.assertEqual(diff_cached.counts, diff_plain.counts)
        self.assertEqual(diff_cached.added, diff_plain.added)
        self.assertEqual(diff_cached.modified, diff_plain.modified)
        self.assertEqual(diff_cached.missing, diff_plain.missing)
        self.assertEqual(diff_cached.unchanged, diff_plain.unchanged)

    def test_apply_identical_cached_vs_uncached(self):
        """优化前后写入一致：同一批改动写出的字节与合并结果相同。"""
        repo_map = scan_repo_dir(self.repo, cache_path=self.cache)
        mirror = {p: {"bytes": v["bytes"], "sha256": v["sha256"]}
                  for p, v in repo_map.items()}
        mirror["tests/README.md"]["sha256"] = "0" * 64  # 改动，触发合并写入
        mirror["tests/new.py"] = {"bytes": 1, "sha256": "1" * 64}
        del mirror["tests/data.bin"]  # 新增
        _write(self.repo, "tests/new.py", b"# new\n")

        def run(repo_map):
            d = diff_manifests(repo_map, mirror)
            puts, deletes = {}, []
            res = apply_diff(
                d, self.repo,
                lambda p, t: puts.setdefault(p, t),
                lambda p: deletes.append(p),
                fetch_fn=lambda p: b"# log\n")
            return puts, deletes, res

        puts_c, del_c, res_c = run(scan_repo_dir(self.repo,
                                                 cache_path=self.cache))
        puts_p, del_p, res_p = run(scan_repo_dir(self.repo))
        self.assertEqual(puts_c, puts_p)
        self.assertEqual(del_c, del_p)
        self.assertEqual(res_c.written, res_p.written)
        self.assertEqual(res_c.merged, res_p.merged)
        self.assertIn("tests/README.md", res_c.merged)
        self.assertTrue(puts_c["tests/README.md"].startswith("# log\n"))
        self.assertIn("- one", puts_c["tests/README.md"])

    def test_deleted_file_pruned_from_cache(self):
        """仓库删掉的文件，下次扫描后不再留在缓存里。"""
        scan_repo_dir(self.repo, cache_path=self.cache)
        os.unlink(os.path.join(self.repo, "tests/data.bin"))
        scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertNotIn("tests/data.bin", load_hash_cache(self.cache))

    def test_no_cache_file_without_cache_path(self):
        """不给 cache_path 时不建缓存文件（旧行为完全不变）。"""
        scan_repo_dir(self.repo)
        self.assertFalse(os.path.exists(self.cache))
        listing = os.path.join(self.tmp.name, "listing.json")
        with open(listing, "w", encoding="utf-8") as f:
            json.dump({"count": 0, "files": []}, f)
        rc = mirror_sync.main([
            "--repo-dir", self.repo, "--mirror-listing", listing,
            "--no-hash-cache", "--dry-run"])
        self.assertEqual(rc, 0)
        self.assertFalse(os.path.exists(self.cache))

    def test_cli_default_cache_path_written(self):
        """CLI 默认在仓库根写 .mirror_sync_cache.json，且二次运行复用。"""
        listing = os.path.join(self.tmp.name, "listing.json")
        repo_map = scan_repo_dir(self.repo)
        with open(listing, "w", encoding="utf-8") as f:
            json.dump({"count": len(repo_map), "files": [
                {"path": p, "bytes": v["bytes"], "sha256": v["sha256"]}
                for p, v in sorted(repo_map.items())]}, f)
        default_cache = os.path.join(self.repo, ".mirror_sync_cache.json")
        token_file = os.path.join(self.tmp.name, "token.txt")
        with open(token_file, "w", encoding="utf-8") as f:
            f.write("dummy-token-for-test\n")
        # --apply 启动时要读 token 文件（本测试零改动，不会真的调 MCP）。
        with mock.patch.dict(os.environ,
                             {"BUS_TOKEN_FILE": token_file}):
            rc = mirror_sync.main([
                "--repo-dir", self.repo, "--mirror-listing", listing,
                "--apply"])
        self.assertEqual(rc, 0)
        self.assertTrue(os.path.exists(default_cache))
        self.assertEqual(set(load_hash_cache(default_cache).keys()),
                         set(repo_map.keys()))

# =====================================================================
# 系统组（system）：真实快照夹具计数 + CLI 报告（夹具模拟，非现网）。
# =====================================================================


# ---------------------------------------------------------------------
# 节：test_mirror_sync.py（真实快照部分）
# #612 真实快照精简夹具期望计数：新增 141、缺失 30、修改 8、未核实 31、相同 28、冲突 3。
# ---------------------------------------------------------------------

class TestRealSnapshotCounts(unittest.TestCase):
    """真实快照 diff 计数：与 mirror-listing.json / repo-tests-manifest.json 一致。"""

    def test_counts(self):
        repo = repo_map_from_pairs(REAL_SNAPSHOT_FIXTURE["repo"])
        mirror = mirror_map_from_pairs(REAL_SNAPSHOT_FIXTURE["mirror"])
        diff = diff_manifests(repo, mirror)
        self.assertEqual(len(repo), 208)
        self.assertEqual(len(mirror), 100)  # 共享区 tests/ 条目（含 .b64）
        self.assertEqual(diff.counts["added"], 141)
        self.assertEqual(diff.counts["missing"], 30)
        self.assertEqual(diff.counts["modified"], 8)
        self.assertEqual(diff.counts["unverified"], 31)
        self.assertEqual(diff.counts["unchanged"], 28)
        self.assertEqual(diff.counts["collisions"], 3)

    def test_cli_report_counts(self):
        # 把夹具写成清单文件，走一次完整命令行 dry-run，报告计数须一致。
        with tempfile.TemporaryDirectory() as d:
            rp = os.path.join(d, "repo.json")
            mp = os.path.join(d, "mirror.json")
            with open(rp, "w", encoding="utf-8") as f:
                json.dump(manifest_from_pairs(REAL_SNAPSHOT_FIXTURE["repo"]), f)
            with open(mp, "w", encoding="utf-8") as f:
                json.dump(manifest_from_pairs(REAL_SNAPSHOT_FIXTURE["mirror"]), f)
            out = io.StringIO()
            with redirect_stdout(out):
                rc = mirror_sync.main(["--repo-manifest", rp,
                                       "--mirror-listing", mp])
            self.assertEqual(rc, 0)
            report = out.getvalue()
            for expected in ("新增（仓库有、镜像无）：141 个",
                             "修改（同名、原始文本 sha 不同）：8 个",
                             "缺失（镜像有、仓库无，只列出、不删除）：30 个",
                             "未核实（.b64 存放、列表 sha 不同，须取回解码才能定性）：31 个",
                             "相同：28 个"):
                self.assertIn(expected, report)


if __name__ == "__main__":
    unittest.main()
