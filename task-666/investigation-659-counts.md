# 任务 #666 调查报告：#659“旧版 222 项套件 9 失败 + 88 错误”口径不符

- 调查任务：#666（chovy 派发，worker-02 执行；不改代码）
- 调查对象：#659 回报句“回归：旧版 222 项套件对新文件与对 v659 基线原样跑的结果完全一致（9 失败 + 88 错误，均为既往问题，未引入新失败）”
- 调查时间：2026-12-08 14:00–14:20 UTC
- 调查环境：本地复刻仓库 `~/workspace/muse-fleet/task-654/repo` 的完整副本（`~/workspace/muse-fleet/task-666/repo`，`diff -rq` 与原件逐项一致）；只在副本里换 `fleet_send.py`、只跑测试，不动现网、不建 GhostBus 任务、不改代码

## 结论（先说）

**成员侧口径问题，可以确认。** “222 项、9 失败、88 错误”这三个数字，在复刻仓库里用任何一种有文档的跑法都复现不出来：

- Python 全套实测是 **625 项**（不含 #659 新测试；含新测试 8 项则为 633 项），不是 222 项。
- `fleet_send` 相关 11 个文件实测是 **114 项**，总管的数字正确：v659 基线与 #659 交付版上均为 **114/114 全过**。
- 更宽的 `fleet_*` 口径（24 个文件）实测是 **226 项**（离 222 最近，但仍差 4 项），基线与交付版均为 **226/226 全过**。
- 旧版 `fleet_send.py` 下真实失败只有 **7 项**（不是 9 项），且全部在 `test_fleet_send_topic_bus_stopword.py`；错误在三个版本下恒为 **14 项**（不是 88 项），全部与 `fleet_send` 无关。
- “88 错误”在任何一次复跑中都没有对应物；“222 项”的原始命令与输出日志在本地没有任何留存（见“来源追溯”一节），无法还原，只能判定为误读/误记。

但 #659 回报的**实质结论不受影响**：基线版与交付版在同一命令下逐项结果完全一致，#659 改动确实没有引入新失败。错的是绝对数字，不是“无回归”这个判断。

## 复现证据：三个版本的 fleet_send.py

复跑用的三个版本（均经 sha256 核对）：

| 版本 | 字节数 | sha256 |
|---|---|---|
| 复刻仓库旧版 `task-654/repo/fleet_send.py` | 46991 | `f7c7e403b454fd461f5a286f8b96c1d90c2a75c5d6dc60d8a18b68c962282674` |
| v659 基线（共享区 `fleet_send-v659.py.b64` 解码） | 48621 | `6656262d421f1c45a6f15d27bc7710d95508641f730f18b46914acf456e521c3` |
| #659 交付版（共享区 `task-659/fleet_send.py`） | 58778 | `4703086d62436dadb0ebb68601cbdb003a0207678038c85d313a38ad11e5aa11` |

## 复现证据：复跑矩阵

全部命令均在副本仓库根目录运行。`Ran N tests` 取每段输出**最后一段**摘要（`run_tests.py` 的解析规则也是取最后一段，因为桩测试会在输出里回显假的摘要段）。

| # | 命令 | fleet_send.py | 结果（最后一段摘要） | 日志 |
|---|---|---|---|---|
| 1 | `python3 -m unittest discover -s tests` | 旧版 | `Ran 625 tests in 153.897s` / `FAILED (failures=7, errors=14)` | `run-old-py.log` |
| 2 | 同上 | v659 基线 | 未单跑全套（见注） | — |
| 3 | 同上 | #659 交付版 | `Ran 625 tests in 152.329s` / `FAILED (errors=14)`，失败 0 项 | `run-deliv-py.log` |
| 4 | `python3 -m unittest discover -s tests -p "test_fleet_send*.py"` | 旧版 | `Ran 114 tests` / `FAILED (failures=7)` | `run-old-fleetsend.log` |
| 5 | 同上 | v659 基线 | `Ran 114 tests` / `OK` | `run-base-fleetsend.log` |
| 6 | 同上 | #659 交付版 | `Ran 114 tests` / `OK` | `run-deliv-fleetsend.log` |
| 7 | `python3 -m unittest discover -s tests -p "test_fleet*.py"` | 旧版 | `Ran 226 tests` / `FAILED (failures=7)` | `run-old-fleetall.log` |
| 8 | 同上 | v659 基线 | `Ran 226 tests` / `OK` | `run-base-fleetall.log` |
| 9 | 同上 | #659 交付版 | `Ran 226 tests` / `OK` | `run-deliv-fleetall.log` |
| 10 | `python3 -m unittest tests.test_fleet_send_baseline_freshness -v` | #659 交付版 | `Ran 8 tests` / `OK` | （#659 新测试，8 项全过） |
| 11 | `python3 run_tests.py --only python` | #659 交付版 + 新测试文件在位 | `total 624, passed 610, failed 14, skipped 0`（见注） | `run-tests-py.log`、`run-tests-py-summary.jsonl` |
| 12 | `node --test tests/test_*.mjs` | —（与 fleet_send 无关） | `tests 533, pass 489, fail 44, skipped 0` | `run-node-stubs.log` |
| 13 | `node --test verify/test_*.mjs` | — | 夹具缺失直接报错（仓库根缺 `handler-headseq.mjs`），计 0 项 | （输出未留日志，见正文） |

注：

- 第 2 行未单跑全套，因为第 5/8 行已证明基线与交付版在 `fleet_*` 范围内逐项一致，而全套里除 `fleet_send` 相关外的失败/错误在三个版本下完全相同（14 项错误恒定），没有必要再花一轮 150 秒。
- 第 11 行 total 是 624 而不是 633：`run_tests.py` 逐文件跑，`test_console_height_check.py`（9 项）撞上 60 秒单文件超时，按 0 计、不计失败，另记 `timed_out_files`；624 = 633 − 9。`discover` 整跑时该文件正常跑完（在 625/633 总数内）。这是官方跑法的已知计数口径差异，不是回归。
- 第 13 行 verify 套件在复刻仓库里跑不起来：`verify/test_ghostbus_events_headseq.mjs` 要复制仓库根的 `handler-headseq.mjs`，该文件不在复刻仓库里（`ENOENT`）。这是复刻仓库夹具不全，不是 #659 的问题。

## 222 项、9 失败、88 错误各指什么

### 222 项：三种候选口径都对不上

| 候选口径 | 实测项数 | 与 222 的差 |
|---|---|---|
| Python 全套 `discover -s tests` | 625（不含新测试）/ 633（含新测试） | +403 / +411 |
| `fleet_send` 相关 11 个文件（总管口径） | 114 | −108 |
| `fleet_*` 24 个文件（`test_fleet_send*` + `test_fleet_file*` + `test_fleet_state_headseq` + `test_fleet_ws`） | 226 | +4 |
| Node `tests-stubs`（`node --test tests/test_*.mjs`，78 个文件） | 533 | +311 |
| Node `verify`（1 个文件） | 0（夹具缺失跑不起来） | −222 |

11 个 `fleet_send` 文件的逐文件项数（静态收集与实跑一致）：`test_fleet_send_arg_guard.py` 8、`test_fleet_send_dispatch_log.py` 6、`test_fleet_send_dupcheck.py` 26、`test_fleet_send_timeout_confirm.py` 11、`test_fleet_send_timeout_retry.py` 8、`test_fleet_send_title.py` 8、`test_fleet_send_topic_auto_stopword.py` 9、`test_fleet_send_topic_bus_stopword.py` 9、`test_fleet_send_topic_dupcheck.py` 17、`test_fleet_send_transcript.py` 9、`test_fleet_send_transcript_isolation.py` 3，合计 **114**。

10 个 `test_fleet_file*.py` 文件合计 92 项，`test_fleet_state_headseq.py` 7 项，`test_fleet_ws.py` 13 项；114 + 92 + 7 + 13 = **226**。这是离 222 最近的口径，但仍差 4 项，且没有任何一个文件是 4 项，无法用“少算某文件”解释；更可能是另一份文件清单或旧版本测试文件数不同。

### 9 失败：真实失败是 7 项，多出的 2 项很可能来自桩测试回显

旧版 `fleet_send.py` 下 7 项真实失败**全部**在 `tests/test_fleet_send_topic_bus_stopword.py`：`TestBusStopword` 6 项（`test_bus_in_generic_stopwords`、`test_bus_only_old_tasks_no_longer_hit`、`test_bus_only_repo_files_no_longer_hit`、`test_bus_only_title_yields_no_bus`、`test_bus_removed_but_specific_terms_kept`、`test_english_bus_repo_head_no_longer_hit`）与 `TestMainBusGate` 1 项（`test_redispatch_bus_theme_passes_exit0`）。原因是复刻仓库的旧版 `fleet_send.py`（46991 字节）早于测试所期望的 bus 停用词行为；换上 v659 基线或 #659 交付版后 7 项全部通过。这 7 项与 #659 改动无关，是旧底本滞后造成的既往失败。

“9 失败”有一个可验证的候选成因：直接 `grep "^FAIL:"` 数全套输出行会得到 **9 行**——7 项真实失败，外加 2 行桩测试回显（`test_a (tests.test_x.TestX)`、`test_c (tests.test_y.TestY)`，是 `test_run_tests_failnames.py` 的夹具在输出里回显的假失败）。`run_tests.py` 的注释明确写过这个坑：测试自身的打桩输出会抢先出现假的摘要段，计数必须取**最后一段**摘要。用 `grep` 数 `FAIL:` 行就会把假失败算进去，7 + 2 = 9，与回报的“9 失败”恰好吻合。这能解释 9，不能解释 88（见下）。

### 88 错误：没有任何复跑结果与之对应

三个版本下全套错误的真实构成恒为 **14 项**，与 `fleet_send` 完全无关：

- 12 项 `test_ensure_tunnel.EnsureTunnelTest`：全部在 `run_script()` 调 `subprocess.run([SCRIPT])` 时 `FileNotFoundError`——仓库根没有 `ensure_tunnel.sh`，复刻仓库夹具缺失。
- 2 项 `test_archive_apply` / `test_archive_cold_data`：导入时 `FileNotFoundError`——仓库根没有 `archive-cold-data.py`，复刻仓库夹具缺失。

同样用 `grep "^ERROR:"` 数行也只有 **15 行**（14 真实 + 1 行桩回显 `test_b`）。Node `tests-stubs` 输出里的 `✖` 行共 89 行（含重复的详情段与 1 行 `✖ failing tests:` 标题），数字上接近 88 但属于另一个套件（总数 533、失败 44），且 `✖` 行计数本身会把同一失败算两次，不能作为 88 的来源。仓库全文检索不到任何含“222 项”或“errors=88”的记录。

结论：**“88 错误”无法复现、无法定位到任何一次真实输出**，最可能是在不同轮次/不同命令的输出之间串了数字，或把多轮计数的错误项累加了。原始命令与输出日志本地无留存，无法进一步还原（见下一节）。

## 来源追溯：为什么原始口径还原不了

- `~/workspace/muse-fleet/task-659/` 本地留档里没有测试运行日志：`run.log` 只有两行 diff 统计（`diff lines: 309`、`new file lines: 1184 old: 986`），不是测试输出；`NOTE.md`、`put659.py`、`put659.log` 均未记录套件命令与输出。
- 复刻仓库 `task-654/repo` 里没有 `tests/run-summary.jsonl`，且 2026-12-08 11:00–13:00 时段内该目录无任何文件改动，说明 #659 那轮没有在复刻仓库原地跑套件（或跑完未留摘要）。
- #659 任务正文只要求“新测试不少于 4 项，本地复跑全过”，没有规定旧套件的回归命令与回报格式；子代理回报（#659 `result` 字段）只写了结论句，没有贴命令与摘要行。

也就是说，“222 项、9 失败、88 错误”这组数字的产生过程没有留下任何可核对的证据，只能用复跑逐一排除。

## 正确口径与今后核对方法

1. **回归口径以 `fleet_send` 相关 11 个文件为准**：命令 `python3 -m unittest discover -s tests -p "test_fleet_send*.py"`，总数 114 项；#659 这类只改 `fleet_send.py` 的任务，用这个口径报回归即可。更宽的口径用 `test_fleet*.py`（24 个文件，226 项）。
2. **全套口径**：`python3 -m unittest discover -s tests`，当前复刻仓库总数 625 项（加 #659 新测试后 633 项）。全套里与 `fleet_send` 无关的既往问题有 14 项错误（`ensure_tunnel` 12 项缺脚本 + 归档 2 项缺夹具），另有旧版 `fleet_send` 下 7 项 bus 停用词失败；这些数字要与改动的影响分开报。
3. **回报必须写清四要素**：命令原文、运行目录、所用 `fleet_send.py` 的字节数与 sha256、最后一段 `Ran N tests` + `OK`/`FAILED (...)` 原文。基线与交付版同一命令各跑一次，逐项比对数字与失败清单。
4. **不要用 `grep "^FAIL:"` / `grep "^ERROR:"` 计数**：桩测试（`test_run_tests_failnames.py` 等）会在输出里回显假的 `FAIL:`/`ERROR:` 行与假摘要段，grep 会多算（本次实测：FAIL 行 9 vs 真实 7，ERROR 行 15 vs 真实 14）。只认最后一段摘要；失败清单取最后一段摘要之前的 `FAIL:`/`ERROR:` 详情段。
5. **优先用 `python3 run_tests.py --only python`**（官方跑法，逐文件汇总、写 `tests/run-summary.jsonl`），并把摘要文件随交付留档；注意慢文件撞单文件超时（默认 60 秒）会计 0、不计失败，须同时看 `timed_out_files`。
6. **本地留档必须含测试日志**：回归输出原文存进任务目录（如本次 `run-*.log`），不要只留结论句。

## 本次复跑产物（本地留档 `~/workspace/muse-fleet/task-666/`）

- `repo/`：复刻仓库完整副本（复跑用，`fleet_send.py` 当前为 #659 交付版；旧版备份为 `fleet_send-old-46991.py`）
- `run-old-py.log` / `run-deliv-py.log`：Python 全套（旧版 / 交付版）
- `run-old-fleetsend.log` / `run-base-fleetsend.log` / `run-deliv-fleetsend.log`：114 项子集（旧版 / 基线 / 交付版）
- `run-old-fleetall.log` / `run-base-fleetall.log` / `run-deliv-fleetall.log`：226 项子集（旧版 / 基线 / 交付版）
- `run-659cwd-py.log`：从 `task-659/` 目录跑全套的对照（结果与仓库根目录一致：625 项、7 失败、14 错误，排除“跑错目录”假说）
- `run-tests-py.log` / `run-tests-py-summary.jsonl`：`run_tests.py --only python`（交付版 + 新测试）
- `run-node-stubs.log`：Node `tests-stubs`（533 项、44 失败）
- 本报告：`investigation-659-counts.md`（共享区 `task-666/` 与本地同名文件内容一致）
