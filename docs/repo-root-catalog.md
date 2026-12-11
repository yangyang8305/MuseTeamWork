# 仓库根目录条目分类盘点（repo-root-catalog）

只盘点、只出清单：未删除、未移动、未改名任何文件；密钥类只列文件名，未读内容。

计数口径：只统计根目录一层条目，含目录与隐藏文件，不递归；目录字节记 0；扩展名统计剥掉尾随 `.b64`。总管可用 `ls -a <仓库根> | wc -l`（减去 `.`/`..` 两行）复算总数，用 `ls <仓库根>/*.html` 等复算扩展名计数（注意 .b64 包装文件需按上述口径）。

## 总数

- 条目总数：**612**（文件 485，目录 127），文件字节合计 **69992637**。
- 扩展名计数（前 10）：.mjs 185、(无扩展名) 129、.html 125、.py 74、.txt 25、.json 17、.sh 16、.md 15、.log 8、.jsonl 4。

## 分类汇总

| 类别 | 计数 | 总字节 | 代表性文件名 | 处置建议 |
|---|---:|---:|---|---|
| 现行源码与脚本 | 217 | 18911755 | `a7a-put.sh`、`a7a.sh`、`alert_push.py`、`alert_watchdog.py`、`anomaly_cooccur_scan.py` | 保留 |
| 控制台历史版本 html | 97 | 21296474 | `console-v102.html`、`console-v103.html`、`console-v103.html.b64`、`console-v104.html`、`console-v106.html` | 可移出（旧版归档，最新版保留） |
| server 历史版本 mjs | 85 | 24220265 | `server-v100.mjs`、`server-v100.mjs.b64`、`server-v101.mjs`、`server-v101.mjs.b64`、`server-v102.mjs` | 可移出（旧版归档，最新版保留） |
| 测试与探针 | 7 | 115356 | `latency_test.py`、`probe-shots.mjs`、`probe_history_stats.py`、`probe_usage_390.py`、`run_tests.py` | 待主人定（现行测试保留，探针/旧结果可移出） |
| 截图与媒体 | 2 | 215802 | `shot-1600x900.png`、`shot-390.png` | 可移出（归档到媒体目录） |
| 数据与日志 | 43 | 3040043 | `.mirror_sync_cache.json`、`acceptance-443-result.json`、`alert_push_state.json`、`archive-dryrun-v3-real.json`、`browsers.json` | 待主人定（日志/冒烟记录可归档，状态数据保留） |
| 密钥类（只记文件名） | 4 | 195 | `chovy-agent-token.txt`、`fleet-ws-admin-token.txt`、`fleet-ws-token.txt`、`relay-key.txt` | 待主人定（只列名，未读内容；建议移出共享根或收紧权限） |
| 其他 | 157 | 2192747 | `.git`、`.gitignore`、`DESIGN.md`、`LICENSE`、`PRODUCT.md` | 待主人定 |
| **合计** | **612** | **69992637** | | |

分类计数之和与总数一致。

## 疑似可移出清单（仅建议，未执行）

共 200 项，字节合计 45024921（目录按 0）。移出前须确认无脚本/任务按根路径文件名引用；历史版本建议归档并保留索引，勿直接删。

| 文件 | 字节 | 依据 |
|---|---:|---|
| `console-v102.html` | 233847 | 非最新历史版本，可归档 |
| `console-v103.html` | 239061 | 非最新历史版本，可归档 |
| `console-v103.html.b64` | 318748 | 非最新历史版本，可归档 |
| `console-v104.html` | 239072 | 非最新历史版本，可归档 |
| `console-v106.html` | 245493 | 非最新历史版本，可归档 |
| `console-v106.html.b64` | 327324 | 非最新历史版本，可归档 |
| `console-v107.html` | 246759 | 非最新历史版本，可归档 |
| `console-v108.html` | 249496 | 非最新历史版本，可归档 |
| `console-v108.html.b64` | 332664 | 非最新历史版本，可归档 |
| `console-v109.html` | 249694 | 非最新历史版本，可归档 |
| `console-v109.html.b64` | 332928 | 非最新历史版本，可归档 |
| `console-v110.html` | 250558 | 非最新历史版本，可归档 |
| `console-v110.html.b64` | 334080 | 非最新历史版本，可归档 |
| `console-v111.html` | 250901 | 非最新历史版本，可归档 |
| `console-v111.html.b64` | 334536 | 非最新历史版本，可归档 |
| `console-v112.html` | 251666 | 非最新历史版本，可归档 |
| `console-v112.html.b64` | 335556 | 非最新历史版本，可归档 |
| `console-v113.html` | 252717 | 非最新历史版本，可归档 |
| `console-v113.html.b64` | 336956 | 非最新历史版本，可归档 |
| `console-v114.html` | 253631 | 非最新历史版本，可归档 |
| `console-v114.html.b64` | 338176 | 非最新历史版本，可归档 |
| `console-v115.html` | 257238 | 非最新历史版本，可归档 |
| `console-v115.html.b64` | 342984 | 非最新历史版本，可归档 |
| `console-v116.html` | 260582 | 非最新历史版本，可归档 |
| `console-v116.html.b64` | 347444 | 非最新历史版本，可归档 |
| `console-v117.html` | 263665 | 非最新历史版本，可归档 |
| `console-v117.html.b64` | 351556 | 非最新历史版本，可归档 |
| `console-v118.html` | 267763 | 非最新历史版本，可归档 |
| `console-v119.html` | 271962 | 非最新历史版本，可归档 |
| `console-v120.html` | 274474 | 非最新历史版本，可归档 |
| `console-v121.html` | 275237 | 非最新历史版本，可归档 |
| `console-v122.html` | 278009 | 非最新历史版本，可归档 |
| `console-v123.html` | 284699 | 非最新历史版本，可归档 |
| `console-v124.html` | 290141 | 非最新历史版本，可归档 |
| `console-v125.html` | 299312 | 非最新历史版本，可归档 |
| `console-v126.html` | 304210 | 非最新历史版本，可归档 |
| `console-v127.html` | 312338 | 非最新历史版本，可归档 |
| `console-v128.html` | 313397 | 非最新历史版本，可归档 |
| `console-v129.html` | 313546 | 非最新历史版本，可归档 |
| `console-v130.html` | 314375 | 非最新历史版本，可归档 |
| `console-v131.html` | 315993 | 非最新历史版本，可归档 |
| `console-v18.html` | 114081 | 非最新历史版本，可归档 |
| `console-v19.html` | 117587 | 非最新历史版本，可归档 |
| `console-v20.html` | 121559 | 非最新历史版本，可归档 |
| `console-v21.html` | 125084 | 非最新历史版本，可归档 |
| `console-v21.html.b64` | 166780 | 非最新历史版本，可归档 |
| `console-v22.html` | 126363 | 非最新历史版本，可归档 |
| `console-v23.html` | 132662 | 非最新历史版本，可归档 |
| `console-v25.html` | 137574 | 非最新历史版本，可归档 |
| `console-v26.html` | 139643 | 非最新历史版本，可归档 |
| `console-v27-base.html` | 140328 | 非最新历史版本，可归档 |
| `console-v27-pause.html` | 143806 | 非最新历史版本，可归档 |
| `console-v27.html` | 140328 | 非最新历史版本，可归档 |
| `console-v30-baseline.html` | 152055 | 非最新历史版本，可归档 |
| `console-v31.html` | 152954 | 非最新历史版本，可归档 |
| `console-v32-baseline.html` | 152954 | 非最新历史版本，可归档 |
| `console-v32.html` | 152954 | 非最新历史版本，可归档 |
| `console-v33.html` | 153230 | 非最新历史版本，可归档 |
| `console-v37.html` | 139227 | 非最新历史版本，可归档 |
| `console-v38.html` | 140505 | 非最新历史版本，可归档 |
| `console-v39-fix401.html` | 143974 | 非最新历史版本，可归档 |
| `console-v40-fix408.html` | 145290 | 非最新历史版本，可归档 |
| `console-v40-live.html` | 143974 | 非最新历史版本，可归档 |
| `console-v40.html` | 143974 | 非最新历史版本，可归档 |
| `console-v42-fix.html` | 148089 | 非最新历史版本，可归档 |
| `console-v42-fix420.html` | 150828 | 非最新历史版本，可归档 |
| `console-v42.html` | 149405 | 非最新历史版本，可归档 |
| `console-v43-fix423.html` | 151162 | 非最新历史版本，可归档 |
| `console-v43.html` | 150828 | 非最新历史版本，可归档 |
| `console-v44-fix426.html` | 151375 | 非最新历史版本，可归档 |
| `console-v44-fix428.html` | 155425 | 非最新历史版本，可归档 |
| `console-v44-nudge-ui.html` | 153177 | 非最新历史版本，可归档 |
| `console-v44.html` | 151162 | 非最新历史版本，可归档 |
| `console-v45.html` | 157653 | 非最新历史版本，可归档 |
| `console-v46-bulk-ui.html` | 162520 | 非最新历史版本，可归档 |
| `console-v46.html` | 158161 | 非最新历史版本，可归档 |
| `console-v47.html` | 162520 | 非最新历史版本，可归档 |
| `console-v52.html` | 166646 | 非最新历史版本，可归档 |
| `console-v54.html` | 171975 | 非最新历史版本，可归档 |
| `console-v77.html` | 178691 | 非最新历史版本，可归档 |
| `console-v79.html` | 180189 | 非最新历史版本，可归档 |
| `console-v80.html` | 182308 | 非最新历史版本，可归档 |
| `console-v81.html` | 185348 | 非最新历史版本，可归档 |
| `console-v82.html` | 197576 | 非最新历史版本，可归档 |
| `console-v83.html` | 197576 | 非最新历史版本，可归档 |
| `console-v84.html` | 199875 | 非最新历史版本，可归档 |
| `console-v86.html` | 205565 | 非最新历史版本，可归档 |
| `console-v86.html.b64` | 274088 | 非最新历史版本，可归档 |
| `console-v88.html` | 206810 | 非最新历史版本，可归档 |
| `console-v89.html` | 208881 | 非最新历史版本，可归档 |
| `console-v90.html` | 208882 | 非最新历史版本，可归档 |
| `console-v91.html` | 208879 | 非最新历史版本，可归档 |
| `console-v92-relay.html` | 209054 | 非最新历史版本，可归档 |
| `console-v94.html` | 218435 | 非最新历史版本，可归档 |
| `console-v95.html` | 224624 | 非最新历史版本，可归档 |
| `console-v99.html` | 231711 | 非最新历史版本，可归档 |
| `probe-shots.mjs` | 2555 | 探针脚本/结果，可归档 |
| `probe_history_stats.py` | 11706 | 探针脚本/结果，可归档 |
| `probe_usage_390.py` | 7252 | 探针脚本/结果，可归档 |
| `server-v100.mjs` | 345873 | 非最新历史版本，可归档 |
| `server-v100.mjs.b64` | 461164 | 非最新历史版本，可归档 |
| `server-v101.mjs` | 350963 | 非最新历史版本，可归档 |
| `server-v101.mjs.b64` | 467952 | 非最新历史版本，可归档 |
| `server-v102.mjs` | 356182 | 非最新历史版本，可归档 |
| `server-v103.mjs` | 370738 | 非最新历史版本，可归档 |
| `server-v103.mjs.b64` | 494320 | 非最新历史版本，可归档 |
| `server-v105.mjs` | 372688 | 非最新历史版本，可归档 |
| `server-v108.mjs` | 376006 | 非最新历史版本，可归档 |
| `server-v108.mjs.b64` | 501344 | 非最新历史版本，可归档 |
| `server-v109.mjs` | 379437 | 非最新历史版本，可归档 |
| `server-v109.mjs.b64` | 505916 | 非最新历史版本，可归档 |
| `server-v110.mjs` | 388092 | 非最新历史版本，可归档 |
| `server-v110.mjs.b64` | 517456 | 非最新历史版本，可归档 |
| `server-v111.mjs` | 390882 | 非最新历史版本，可归档 |
| `server-v111.mjs.b64` | 521176 | 非最新历史版本，可归档 |
| `server-v112.mjs` | 391815 | 非最新历史版本，可归档 |
| `server-v112.mjs.b64` | 522420 | 非最新历史版本，可归档 |
| `server-v113.mjs` | 397687 | 非最新历史版本，可归档 |
| `server-v113.mjs.b64` | 530252 | 非最新历史版本，可归档 |
| `server-v114.mjs` | 403982 | 非最新历史版本，可归档 |
| `server-v115.mjs` | 404743 | 非最新历史版本，可归档 |
| `server-v116.mjs` | 407172 | 非最新历史版本，可归档 |
| `server-v117.mjs` | 410159 | 非最新历史版本，可归档 |
| `server-v18.mjs` | 96033 | 非最新历史版本，可归档 |
| `server-v19.mjs` | 103570 | 非最新历史版本，可归档 |
| `server-v20.mjs` | 114832 | 非最新历史版本，可归档 |
| `server-v21.mjs` | 119480 | 非最新历史版本，可归档 |
| `server-v21.mjs.b64` | 159308 | 非最新历史版本，可归档 |
| `server-v22.mjs` | 123425 | 非最新历史版本，可归档 |
| `server-v23.mjs` | 124722 | 非最新历史版本，可归档 |
| `server-v25.mjs` | 134263 | 非最新历史版本，可归档 |
| `server-v26.mjs` | 136546 | 非最新历史版本，可归档 |
| `server-v27-base.mjs` | 136802 | 非最新历史版本，可归档 |
| `server-v27-pause.mjs` | 142923 | 非最新历史版本，可归档 |
| `server-v27.mjs` | 136802 | 非最新历史版本，可归档 |
| `server-v28.mjs` | 140501 | 非最新历史版本，可归档 |
| `server-v29.mjs` | 146622 | 非最新历史版本，可归档 |
| `server-v30-baseline.mjs` | 146905 | 非最新历史版本，可归档 |
| `server-v30.mjs` | 146905 | 非最新历史版本，可归档 |
| `server-v31.mjs` | 147074 | 非最新历史版本，可归档 |
| `server-v44.mjs` | 156021 | 非最新历史版本，可归档 |
| `server-v45.mjs` | 163068 | 非最新历史版本，可归档 |
| `server-v46.mjs` | 165614 | 非最新历史版本，可归档 |
| `server-v47.mjs` | 169036 | 非最新历史版本，可归档 |
| `server-v48.mjs` | 172094 | 非最新历史版本，可归档 |
| `server-v49.mjs` | 173188 | 非最新历史版本，可归档 |
| `server-v50.mjs` | 179435 | 非最新历史版本，可归档 |
| `server-v51.mjs` | 187897 | 非最新历史版本，可归档 |
| `server-v52.mjs` | 191439 | 非最新历史版本，可归档 |
| `server-v54.mjs` | 198231 | 非最新历史版本，可归档 |
| `server-v55.mjs` | 199202 | 非最新历史版本，可归档 |
| `server-v57.mjs` | 205458 | 非最新历史版本，可归档 |
| `server-v58.mjs` | 208004 | 非最新历史版本，可归档 |
| `server-v59.mjs` | 211876 | 非最新历史版本，可归档 |
| `server-v60.mjs` | 214787 | 非最新历史版本，可归档 |
| `server-v61-export.mjs` | 215067 | 非最新历史版本，可归档 |
| `server-v61.mjs` | 215067 | 非最新历史版本，可归档 |
| `server-v63.mjs` | 224407 | 非最新历史版本，可归档 |
| `server-v64.mjs` | 225899 | 非最新历史版本，可归档 |
| `server-v67.mjs` | 233603 | 非最新历史版本，可归档 |
| `server-v68.mjs` | 242633 | 非最新历史版本，可归档 |
| `server-v69.mjs.b64` | 333532 | 非最新历史版本，可归档 |
| `server-v70.mjs` | 251673 | 非最新历史版本，可归档 |
| `server-v72.mjs` | 264094 | 非最新历史版本，可归档 |
| `server-v75.mjs` | 267904 | 非最新历史版本，可归档 |
| `server-v80.mjs` | 268741 | 非最新历史版本，可归档 |
| `server-v81-gate.mjs` | 278544 | 非最新历史版本，可归档 |
| `server-v81.mjs` | 280263 | 非最新历史版本，可归档 |
| `server-v82.mjs` | 293683 | 非最新历史版本，可归档 |
| `server-v83.mjs` | 296277 | 非最新历史版本，可归档 |
| `server-v84.mjs` | 300558 | 非最新历史版本，可归档 |
| `server-v85.mjs` | 312551 | 非最新历史版本，可归档 |
| `server-v87.mjs` | 317442 | 非最新历史版本，可归档 |
| `server-v87.mjs.b64` | 423256 | 非最新历史版本，可归档 |
| `server-v89.mjs` | 324871 | 非最新历史版本，可归档 |
| `server-v92.mjs` | 330327 | 非最新历史版本，可归档 |
| `server-v95.mjs` | 334709 | 非最新历史版本，可归档 |
| `server-v96.mjs` | 334797 | 非最新历史版本，可归档 |
| `server-v97.mjs` | 336877 | 非最新历史版本，可归档 |
| `server-v97.mjs.b64` | 449172 | 非最新历史版本，可归档 |
| `server-v98.mjs` | 337735 | 非最新历史版本，可归档 |
| `server-v98.mjs.b64` | 450316 | 非最新历史版本，可归档 |
| `server-v99.mjs` | 343359 | 非最新历史版本，可归档 |
| `shot-1600x900.png` | 142093 | 截图/媒体，可移入媒体归档 |
| `shot-390.png` | 73709 | 截图/媒体，可移入媒体归档 |
| `smoke-20261211j.txt` | 23 | 冒烟源/回写记录，可归档 |
| `smoke-20261211j.txt.b64` | 32 | 冒烟源/回写记录，可归档 |
| `smoke-20261211m.txt` | 23 | 冒烟源/回写记录，可归档 |
| `smoke-20261211n.txt` | 23 | 冒烟源/回写记录，可归档 |
| `smoke-20261211n.txt.b64` | 32 | 冒烟源/回写记录，可归档 |
| `smoke-20261211o.txt` | 23 | 冒烟源/回写记录，可归档 |
| `smoke-20261211o.txt.b64` | 32 | 冒烟源/回写记录，可归档 |
| `smoke-20261211p.txt` | 23 | 冒烟源/回写记录，可归档 |
| `smoke-20261211p.txt.b64` | 32 | 冒烟源/回写记录，可归档 |
| `smoke-20261211q.txt` | 23 | 冒烟源/回写记录，可归档 |
| `smoke-20261211t.txt` | 23 | 冒烟源/回写记录，可归档 |
| `smoke-20261211v-reply.txt` | 49 | 冒烟源/回写记录，可归档 |
| `smoke-20261211v.txt` | 33 | 冒烟源/回写记录，可归档 |
| `smoke-20261212a.txt` | 23 | 冒烟源/回写记录，可归档 |
| `smoke-latest.json` | 281 | 冒烟源/回写记录，可归档 |

## 各类条目全表

### 现行源码与脚本（217 项，18911755 字节，建议：保留）

`a7a-put.sh`、`a7a.sh`、`alert_push.py`、`alert_watchdog.py`、`anomaly_cooccur_scan.py`、`archive-cold-data.py`、`archive_trigger_check.py`、`askpass.sh`、`audit_check_871.py`、`audit_sensitive_scan.py`、`board.zh.html`、`boot-tunnel-check.sh`、`boot-tunnel-check.sh.b64`、`browser_sync.py`、`bus-call.sh`、`bus_read.py`、`cdp-click.mjs`、`cdp-eval.mjs`、`cdp-newtab.mjs`、`cdp.mjs`、`cdp_type.mjs`、`console`、`console-694.html`、`console-697.html`、`console-701.html`、`console-760.html`、`console-761.html`、`console-772.html`、`console-775.html`、`console-784.html`、`console-base.html`、`console-diagnosis-snapshots.html`、`console-diagnosis-ui.html`、`console-fix406.html`、`console-fix406.html.inline.js`、`console-heartbeat-timeline.html`、`console-inbox-dedup.html`、`console-overview-slim.html`、`console-owner-decision.html`、`console-ui-660.html`、`console-ui-693.html.b64`、`console-ui-696.html.b64`、`console-ui-700.html.b64`、`console-ui-702.html.b64`、`console-ui-706.html`、`console-ui-761.html`、`console-usage-freshness.html`、`console-usage-spike.html`、`console-v40-fix408.html.inline.js`、`console-v42-fix.html.inline.js`、`console-ws-versions.html`、`console.html`、`console_height_check.py`、`coordinator-watch.sh`、`core-headseq.mjs`、`core-inbox-page.mjs`、`core-listsha256.mjs`、`core-live-20261204.mjs`、`core-live-20261205.mjs`、`core-live-20261208-641.mjs`、`core-live.mjs`、`core-put-guard.mjs`、`core.mjs`、`dep_cooldown_check.py`、`diag_bundle-2049.py`、`diag_bundle-2049.py.b64`、`diag_bundle.py`、`diagram.py`、`dispatch_demo.py`、`dispatch_reassign.py`、`dispatch_reassign2.py`、`dispatch_research.py`、`drill-ref-read.mjs`、`ensure_tunnel.sh`、`fetch_mirror_tests.py`、`fetch_shared.py`、`fleet-browser-template.sh`、`fleet-trash-cleanup.sh`、`fleet-ws-bind-810.mjs`、`fleet-ws-orphan-fix.mjs`、`fleet-ws-trash-774.mjs`、`fleet-ws-v82-scan.mjs`、`fleet-ws-versions.mjs`、`fleet-ws.mjs`、`fleet-ws.mjs.b64`、`fleet_file-listsha256.py`、`fleet_file.py`、`fleet_file.py.b64`、`fleet_send.py`、`fleet_send.py.b64`、`fleet_state.py`、`fleet_state.py.b64`、`fleet_ws-v621.py.b64`、`fleet_ws.py`、`fleet_ws.py.b64`、`ghostbus-core-2149.mjs`、`ghostbus-core-2149.mjs.b64`、`ghostbus-core-927.mjs`、`ghostbus-core-938.mjs`、`ghostbus_backup.sh`、`handler-fixed.mjs`、`handler-headseq.mjs`、`handler-live.mjs`、`heartbeat_check.py`、`history_retention_check.py`、`join-setup.sh`、`key_perms_check.py`、`latency_baseline.py`、`latency_regression_check.py`、`maintenance_window.py`、`mirror_sync.py`、`put_retry.py`、`read_msg.py`、`relay_urgency_check.py`、`relay_volume_check.py`、`restore_drill.py`、`review_task.py`、`root_cleanup_plan.py`、`round_check.py`、`round_check2-toggle-check.py`、`round_check2.py`、`round_check2.py.b64`、`scripts`、`server-788.mjs`、`server-alert-sample.mjs`、`server-archive.mjs`、`server-audit-log.mjs`、`server-audit-toggle.mjs`、`server-auto-nudge-exclude-coordinator.mjs`、`server-auto-nudge-fix.mjs`、`server-auto-reassign-fix.mjs`、`server-auto-reassign-inquiry.mjs`、`server-auto-reassign-live.mjs`、`server-auto-reassign-notify.mjs`、`server-auto-reassign-progress.mjs`、`server-auto-reassign-readback-v2.mjs`、`server-auto-reassign-timeout-fix.mjs`、`server-auto-reassign-usage-gate.mjs`、`server-auto-reassign.mjs`、`server-avatar.mjs`、`server-bind-786.mjs`、`server-bulk-762.mjs`、`server-bulk-review-retry.mjs`、`server-diagnosis-snapshot.mjs`、`server-diagnosis-snapshots.mjs`、`server-fix406.mjs`、`server-gate-95.mjs`、`server-heartbeat-timeline.mjs`、`server-lease-expiry-reassign.mjs`、`server-live-inbox-journal.mjs`、`server-live-read-v2.mjs`、`server-live-read-v3.mjs`、`server-live.mjs`、`server-liveness-794.mjs`、`server-liveness-gate.mjs`、`server-member-profiles.mjs`、`server-member-uptime.mjs`、`server-owner-decision.mjs`、`server-position.mjs`、`server-quota-alert.mjs`、`server-reassign.mjs`、`server-relayfiles-slim.mjs`、`server-report.mjs`、`server-review-bulk.mjs`、`server-review-cancelled.mjs`、`server-review-dedup.mjs`、`server-review-live.mjs`、`server-review-precheck-fix.mjs`、`server-review.mjs`、`server-shared.mjs`、`server-soul-guard.mjs`、`server-soul.mjs`、`server-state-slim.mjs`、`server-template-alias.mjs`、`server-template-manual-usage-gate.mjs`、`server-trash-779.mjs`、`server-uptime-sample.mjs`、`server-usage-line-fingerprint.mjs`、`server-usage-nudge-writeback.mjs`、`server-usage-nudge-writeback.mjs.b64`、`server-usage-nudge.mjs`、`server-usage-spike.mjs`、`server-ws-search.mjs`、`server-ws-upload.mjs`、`server-ws-usage.mjs`、`server-ws-versions.mjs`、`server.mjs`、`shot2.mjs`、`start-browser-worker-02.sh`、`start-vnc-worker-02.sh`、`stress_finalize.py`、`stress_resume.py`、`stub_server.py`、`style_review_gate.py`、`t6_reassign.py`、`t6_setup.py`、`t8_forward.py`、`t8_run.sh`、`t8_stress.py`、`tools-inbox-page.mjs`、`tools-listsha256.mjs`、`tools-live-20261205.mjs`、`tools-put-guard.mjs`、`tools.mjs`、`tunnel.py`、`usage_freshness.py`、`usage_history.py`、`usage_weekly_report.py`、`verify_headseq.py`、`verify_restore.py`、`verify_v59_live.py`、`watch-template.sh`、`watch2.py`、`watch2.py.b64`、`weekly_usage_report.py`、`workspace_quota_report.py`、`ws-file.py`

### 控制台历史版本 html（97 项，21296474 字节，建议：可移出（旧版归档，最新版保留））

`console-v102.html`、`console-v103.html`、`console-v103.html.b64`、`console-v104.html`、`console-v106.html`、`console-v106.html.b64`、`console-v107.html`、`console-v108.html`、`console-v108.html.b64`、`console-v109.html`、`console-v109.html.b64`、`console-v110.html`、`console-v110.html.b64`、`console-v111.html`、`console-v111.html.b64`、`console-v112.html`、`console-v112.html.b64`、`console-v113.html`、`console-v113.html.b64`、`console-v114.html`、`console-v114.html.b64`、`console-v115.html`、`console-v115.html.b64`、`console-v116.html`、`console-v116.html.b64`、`console-v117.html`、`console-v117.html.b64`、`console-v118.html`、`console-v119.html`、`console-v120.html`、`console-v121.html`、`console-v122.html`、`console-v123.html`、`console-v124.html`、`console-v125.html`、`console-v126.html`、`console-v127.html`、`console-v128.html`、`console-v129.html`、`console-v130.html`、`console-v131.html`、`console-v132.html`、`console-v18.html`、`console-v19.html`、`console-v20.html`、`console-v21.html`、`console-v21.html.b64`、`console-v22.html`、`console-v23.html`、`console-v25.html`、`console-v26.html`、`console-v27-base.html`、`console-v27-pause.html`、`console-v27.html`、`console-v30-baseline.html`、`console-v31.html`、`console-v32-baseline.html`、`console-v32.html`、`console-v33.html`、`console-v37.html`、`console-v38.html`、`console-v39-fix401.html`、`console-v40-fix408.html`、`console-v40-live.html`、`console-v40.html`、`console-v42-fix.html`、`console-v42-fix420.html`、`console-v42.html`、`console-v43-fix423.html`、`console-v43.html`、`console-v44-fix426.html`、`console-v44-fix428.html`、`console-v44-nudge-ui.html`、`console-v44.html`、`console-v45.html`、`console-v46-bulk-ui.html`、`console-v46.html`、`console-v47.html`、`console-v52.html`、`console-v54.html`、`console-v77.html`、`console-v79.html`、`console-v80.html`、`console-v81.html`、`console-v82.html`、`console-v83.html`、`console-v84.html`、`console-v86.html`、`console-v86.html.b64`、`console-v88.html`、`console-v89.html`、`console-v90.html`、`console-v91.html`、`console-v92-relay.html`、`console-v94.html`、`console-v95.html`、`console-v99.html`

### server 历史版本 mjs（85 项，24220265 字节，建议：可移出（旧版归档，最新版保留））

`server-v100.mjs`、`server-v100.mjs.b64`、`server-v101.mjs`、`server-v101.mjs.b64`、`server-v102.mjs`、`server-v103.mjs`、`server-v103.mjs.b64`、`server-v105.mjs`、`server-v108.mjs`、`server-v108.mjs.b64`、`server-v109.mjs`、`server-v109.mjs.b64`、`server-v110.mjs`、`server-v110.mjs.b64`、`server-v111.mjs`、`server-v111.mjs.b64`、`server-v112.mjs`、`server-v112.mjs.b64`、`server-v113.mjs`、`server-v113.mjs.b64`、`server-v114.mjs`、`server-v115.mjs`、`server-v116.mjs`、`server-v117.mjs`、`server-v118.mjs`、`server-v18.mjs`、`server-v19.mjs`、`server-v20.mjs`、`server-v21.mjs`、`server-v21.mjs.b64`、`server-v22.mjs`、`server-v23.mjs`、`server-v25.mjs`、`server-v26.mjs`、`server-v27-base.mjs`、`server-v27-pause.mjs`、`server-v27.mjs`、`server-v28.mjs`、`server-v29.mjs`、`server-v30-baseline.mjs`、`server-v30.mjs`、`server-v31.mjs`、`server-v44.mjs`、`server-v45.mjs`、`server-v46.mjs`、`server-v47.mjs`、`server-v48.mjs`、`server-v49.mjs`、`server-v50.mjs`、`server-v51.mjs`、`server-v52.mjs`、`server-v54.mjs`、`server-v55.mjs`、`server-v57.mjs`、`server-v58.mjs`、`server-v59.mjs`、`server-v60.mjs`、`server-v61-export.mjs`、`server-v61.mjs`、`server-v63.mjs`、`server-v64.mjs`、`server-v67.mjs`、`server-v68.mjs`、`server-v69.mjs.b64`、`server-v70.mjs`、`server-v72.mjs`、`server-v75.mjs`、`server-v80.mjs`、`server-v81-gate.mjs`、`server-v81.mjs`、`server-v82.mjs`、`server-v83.mjs`、`server-v84.mjs`、`server-v85.mjs`、`server-v87.mjs`、`server-v87.mjs.b64`、`server-v89.mjs`、`server-v92.mjs`、`server-v95.mjs`、`server-v96.mjs`、`server-v97.mjs`、`server-v97.mjs.b64`、`server-v98.mjs`、`server-v98.mjs.b64`、`server-v99.mjs`

### 测试与探针（7 项，115356 字节，建议：待主人定（现行测试保留，探针/旧结果可移出））

`latency_test.py`、`probe-shots.mjs`、`probe_history_stats.py`、`probe_usage_390.py`、`run_tests.py`、`stress_test.py`、`tests`

### 截图与媒体（2 项，215802 字节，建议：可移出（归档到媒体目录））

`shot-1600x900.png`、`shot-390.png`

### 数据与日志（43 项，3040043 字节，建议：待主人定（日志/冒烟记录可归档，状态数据保留））

`.mirror_sync_cache.json`、`acceptance-443-result.json`、`alert_push_state.json`、`archive-dryrun-v3-real.json`、`browsers.json`、`chovy-last-event.json`、`deps.json`、`dispatch-log.jsonl`、`dispatch-transcript.jsonl`、`fleet_send_overrides.jsonl`、`latency-baseline.jsonl`、`latency-test-results.json`、`latency-test.log`、`restore-drill-results.json`、`smoke-20261211j.txt`、`smoke-20261211j.txt.b64`、`smoke-20261211m.txt`、`smoke-20261211n.txt`、`smoke-20261211n.txt.b64`、`smoke-20261211o.txt`、`smoke-20261211o.txt.b64`、`smoke-20261211p.txt`、`smoke-20261211p.txt.b64`、`smoke-20261211q.txt`、`smoke-20261211t.txt`、`smoke-20261211v-reply.txt`、`smoke-20261211v.txt`、`smoke-20261212a.txt`、`smoke-latest.json`、`stress-results-r3.json`、`stress-results.json`、`stress-test-run2.log`、`stress-test-run2b.log`、`stress-test.log`、`t6-results.json`、`t8-forward.log`、`t8-probe.log`、`t8-run60.log`、`t8-stress-results-214-215.json`、`t8-stress-results.json`、`t8-stress.log`、`usage-history-live.json`、`usage.json`

### 密钥类（只记文件名）（4 项，195 字节，建议：待主人定（只列名，未读内容；建议移出共享根或收紧权限））

`chovy-agent-token.txt`、`fleet-ws-admin-token.txt`、`fleet-ws-token.txt`、`relay-key.txt`

### 其他（157 项，2192747 字节，建议：待主人定）

`.git`、`.gitignore`、`DESIGN.md`、`LICENSE`、`PRODUCT.md`、`README.md`、`README.md.b64`、`STATUS.md`、`__pycache__`、`browser-sync.service`、`browser-sync.timer`、`chovy-seq.txt`、`concept-brief-infographic.txt`、`concept-brief.txt`、`console-shots`、`count-caliber-report.md`、`deliveries`、`diagnosis-01-vs-02.md`、`docs`、`flaky-verify-446.md`、`fleet-browser-template-join-setup.txt`、`fleet-trash-cleanup.service`、`fleet-trash-cleanup.timer`、`ghostbus-backup.service`、`ghostbus-backup.timer`、`height-after.txt`、`height-before.txt`、`incoming`、`join-instruction-template.md`、`join-worker-03.txt`、`live`、`live406`、`relay-install-pack.md`、`server-scan-alerts-716.patch`、`server-trash-cleanup-audit-785.patch`、`shots`、`standing-01-corrected.md`、`t8-forward.pid`、`task-331`、`task-590`、`task-591`、`task-605-review`、`task-612`、`task-616`、`task-625`、`task-631`、`task-633`、`task-635`、`task-636`、`task-637`、`task-639`、`task-640`、`task-641`、`task-645`、`task-647`、`task-651`、`task-653`、`task-656`、`task-659`、`task-661`、`task-663`、`task-664`、`task-665`、`task-666`、`task-668`、`task-671`、`task-675`、`task-677`、`task-680`、`task-683`、`task-684`、`task-685`、`task-761`、`task-796`、`task-821`、`ui-design-v103.md.b64`、`usage-ledger.md`、`usage_weekly_report_README.md`、`verify`、`work`、`work-398`、`work-398v39`、`work-401`、`work-408`、`work-413`、`work-415`、`work-45`、`work-473`、`work-477-479`、`work-484-485`、`work-488`、`work-489`、`work-492`、`work-493`、`work-495`、`work-498`、`work-505-509-510`、`work-588`、`work-693-694`、`work-696-697`、`work-700`、`work-701-702`、`work-711-714`、`work-728`、`work-733`、`work-737`、`work-741`、`work-775-776`、`work-781-782`、`work-784-786`、`work-788`、`work-792`、`work-794`、`work-795`、`work-796`、`work-803`、`work-804`、`work-806`、`work-810-818`、`work-819-820`、`work-821-822-824`、`work-825-826-829`、`work-830-837`、`work-838-840`、`work-841`、`work-843-844`、`work-846-847`、`work-849-850`、`work-852-853`、`work-861-862`、`work-864-865`、`work-867-868`、`work-870-871`、`work-876`、`work-879-881`、`work-930`、`work-932`、`work-934`、`work-936`、`work-937`、`work-938`、`work-940`、`work-940-accept`、`work-941`、`work-942-accept`、`work-943`、`work-943-accept`、`work-945`、`work-947`、`work-948`、`work-949-report.md`、`work-951`、`work-954`、`work-957`、`work-960`、`work-dispatch-beauty`、`work-v54`

