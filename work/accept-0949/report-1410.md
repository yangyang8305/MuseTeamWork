# #1410 共享区配额清理第六轮实删（目标 ≤1580、上限 90 件）

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。只删已验收旧任务（task 编号 ≤1360，
在任务允许的 ≤1375 内收紧）的 .b64 副本，逐件核
fleet-ws 同路径原文存在且 sha 与中转 .b64 解码一致后
才删；核不一致/查不到原文一律跳过不删。禁删名单
（一切原文、smoke-*、smoke-latest、在途/待审任务文件、
coding-discipline 与基线、task 编号>1375）零触碰。
未改现网、不动主人账号。本批 90 件（fleet 原文逐件核对，shots 类
fleet 原文缺失者跳过不删）。

## 对账
- 删前中转清单 1689 件（#1405 复核 1666/2000
  83.3% warning、critical=0 为转述基线；删前现抓
  清单为准，删后三口径现抓对账）。
- 实删成功 90 件（≤90 上限），失败 0 件
  ；核验跳过
  2 件：[["task-1172/console-overview-after-1600x900.png.b64", "fleet orig missing"], ["task-1177/measure-1177-slim.json.b64", "fleet orig missing"]]。
- 删后三口径：中转清单 2026-12-15T09:41:41+09:00 JST
  1599 件；quota 2026-12-15T09:41:42+09:00 JST HTTP 200
  [] critical=0；
  /api/state relayFiles 2026-12-15T09:41:44+09:00 JST HTTP 200
  {"total": 1599, "totalBytes": 58112492}。
- 对账：删前 1689 - 实删 90 + 期间新增 +0
  = 1599，与删后 1599 一致
  （期间新增为本报告两版与并行交付）。
- 目标判定：删后 1599 件 未达 1580，明说；
  1599/2000 = 80.0%，critical=0。

## 删除清单（逐件：路径/字节/保留副本/原文 sha）
- task-1203/stress_test.py.b64（14552B；保留副本 fleet-ws task-1203/stress_test.py（中转原文不在位），原文 10914B sha256 13bd3cab4088116dda023a2cf2259612f94168c5530a417501880b8497e4ee0b）
- task-1203/t8_stress.py.b64（2876B；保留副本 fleet-ws task-1203/t8_stress.py（中转原文不在位），原文 2156B sha256 081fa3693d9cd40cc959493b1202d7ff6629842222f725e8c5bd656abe712d7a）
- task-1203/test-1203-mutant.log.b64（1492B；保留副本 fleet-ws task-1203/test-1203-mutant.log（中转原文不在位），原文 1117B sha256 b69ce61ba9642eff2bf19e6c73762966acc5d5980b9101ef1a8755c2d3309912）
- task-1203/test-1203-on-baseline.log.b64（149816B；保留副本 fleet-ws task-1203/test-1203-on-baseline.log（中转原文不在位），原文 112360B sha256 f0cf91f34155b8409dcd982e312416160467ae2ca1b14714075aaf40350c9a18）
- task-1203/test-1203-on-fixed.log.b64（2516B；保留副本 fleet-ws task-1203/test-1203-on-fixed.log（中转原文不在位），原文 1887B sha256 f93efb8c039fbe07f1bc7242c4e9aa90e8a92a76796056664a18ce63f61ae9ae）
- task-1203/test-1203-regression.log.b64（4892B；保留副本 fleet-ws task-1203/test-1203-regression.log（中转原文不在位），原文 3669B sha256 d95d38f92a3d44e87469580da6f7fe1009f63c5838ffce051e0ba88779ed4051）
- task-1203/tests/test_audit_phase3_1203.py.b64（11380B；保留副本 fleet-ws task-1203/tests/test_audit_phase3_1203.py（中转原文不在位），原文 8534B sha256 fee069b40c729f21103ebffc74125944fad47af7d8ff7951caf6104f1ae6fdfa）
- task-1203/watch2.py.b64（17688B；保留副本 fleet-ws task-1203/watch2.py（中转原文不在位），原文 13265B sha256 9bf443d2618ffbb1f8e49677f30b25cdfc0a68567aa1f473cbac2da29a8cff65）
- task-1205/.github/workflows/ci.yml.b64（564B；保留副本 fleet-ws task-1205/.github/workflows/ci.yml（中转原文不在位），原文 421B sha256 a4285d334ad962f1d92f151b67723bf7bcd9206f00f0c62efd00f96ae9149b61）
- task-1205/.gitignore.b64（1844B；保留副本 fleet-ws task-1205/.gitignore（中转原文不在位），原文 1381B sha256 d05b9fbb4ba1e9ebaa4220adadf31fde1c93e94a3ef214d2d856a402ae08db4d）
- task-1205/cleanup-manifest.tsv.b64（28492B；保留副本 fleet-ws task-1205/cleanup-manifest.tsv（中转原文不在位），原文 21369B sha256 ed1c7ef5e4545b9ac75cf841cb0baf40bc5d7e656c7d20d51462f560f5b50888）
- task-1205/cleanup_phase4.py.b64（3236B；保留副本 fleet-ws task-1205/cleanup_phase4.py（中转原文不在位），原文 2426B sha256 49d3f2d415a8a669b99b6340f93ffdde66c8e1d286426f90a42f4bd79b2e4998）
- task-1205/docs/split-roadmap.md.b64（852B；保留副本 fleet-ws task-1205/docs/split-roadmap.md（中转原文不在位），原文 638B sha256 1f9aabbed4e9052108a50b7208ae5461eedffd8e8bd80e85c213830a9c61178e）
- task-1205/manifest.txt.b64（6836B；保留副本 fleet-ws task-1205/manifest.txt（中转原文不在位），原文 5126B sha256 f2619e0a14a1c69f8c85d0523506b8662f2ab3cce6d490e683cd9d9b5804c4b7）
- task-1205/package.json.b64（504B；保留副本 fleet-ws task-1205/package.json（中转原文不在位），原文 376B sha256 5639f58b817da767c95dace63ada72ef13669ed14735749f6fb9f00d9e3c879d）
- task-1205/phase4_transform.py.b64（13192B；保留副本 fleet-ws task-1205/phase4_transform.py（中转原文不在位），原文 9894B sha256 bb97239a6ee3ae48d40c7dfee7c4f9f55de4c25474ac1de6bfdc24a24be0ffac）
- task-1205/tests/archive/test_console_channels.mjs.b64（14900B；保留副本 fleet-ws task-1205/tests/archive/test_console_channels.mjs（中转原文不在位），原文 11174B sha256 c506e58865ce6fe674bd2bdca2e1ab19963efa4796b0c9c797b743ff40800206）
- task-1205/tests/archive/test_console_inquiry_headseq_819.mjs.b64（27184B；保留副本 fleet-ws task-1205/tests/archive/test_console_inquiry_headseq_819.mjs（中转原文不在位），原文 20387B sha256 a279d055128dc3d1365ba4baceabb0970f599970b5ebe9c905806afef39a37ed）
- task-1205/tests/archive/test_console_topic_check.mjs.b64（23364B；保留副本 fleet-ws task-1205/tests/archive/test_console_topic_check.mjs（中转原文不在位），原文 17523B sha256 0a7f28d28b4c03dada98e74bdb816d7697e1bb92282b4d7cc30a3cabc235f417）
- task-1205/tests/archive/test_console_write_auth_808.mjs.b64（33248B；保留副本 fleet-ws task-1205/tests/archive/test_console_write_auth_808.mjs（中转原文不在位），原文 24934B sha256 05870f0ab01932654c1301e8f1256b56d0717ebf053bd03b4f8af1468b8dbbca）
- task-1205/tests/archive/test_console_ws_pagination_etag_852.mjs.b64（11000B；保留副本 fleet-ws task-1205/tests/archive/test_console_ws_pagination_etag_852.mjs（中转原文不在位），原文 8250B sha256 5bc8ed77c5b3884dcb7c6aaef7631e01cdd1eb85882d9cf7f78e67eaab64d4df）
- task-1205/tests/helpers/stub_writeback.mjs.b64（1324B；保留副本 fleet-ws task-1205/tests/helpers/stub_writeback.mjs（中转原文不在位），原文 991B sha256 38ed8dc2c753080898697bdbd1130d280887938869a6d82fe76c88841ce3888c）
- task-1205/tests/phase4-test-classification.tsv.b64（20816B；保留副本 fleet-ws task-1205/tests/phase4-test-classification.tsv（中转原文不在位），原文 15610B sha256 0a61acf6bc765ae17563c2d1c61f46f9a081486da49c2605be82de756fdf0ae9）
- task-1205/tests/test_audit_phase4_1205.py.b64（3188B；保留副本 fleet-ws task-1205/tests/test_audit_phase4_1205.py（中转原文不在位），原文 2389B sha256 749b622bba5c620034c5e0383ad8a692e52d2f463d3ce867e9c2b3746d8ca8ca）
- task-1205/tests/test_console_bind_host_786.mjs.b64（10444B；保留副本 fleet-ws task-1205/tests/test_console_bind_host_786.mjs（中转原文不在位），原文 7833B sha256 70a90375cad99dabdf4d236a51ff788c92a4d4064e96e6cb39f6c41ce36e32fe）
- task-1205/tests/test_console_board_narrative_876.mjs.b64（10056B；保留副本 fleet-ws task-1205/tests/test_console_board_narrative_876.mjs（中转原文不在位），原文 7541B sha256 0ca6e47940c4bc2b251af8f387823089d1aad9fd94dad9c91f1be30cd3f8173a）
- task-1205/tests/test_console_boot_tunnel_overview_920.mjs.b64（8152B；保留副本 fleet-ws task-1205/tests/test_console_boot_tunnel_overview_920.mjs（中转原文不在位），原文 6112B sha256 07cd4360b727d94f15138cf858129c6e0dee5352a429fe9f85d758b9de85c633）
- task-1205/tests/test_console_bulk_ops_762.mjs.b64（20244B；保留副本 fleet-ws task-1205/tests/test_console_bulk_ops_762.mjs（中转原文不在位），原文 15181B sha256 de88701f704decd51c8c4f679942a24b2efc6b51a9878509a2f25b3326d53bdb）
- task-1205/tests/test_console_button_states_858.mjs.b64（8956B；保留副本 fleet-ws task-1205/tests/test_console_button_states_858.mjs（中转原文不在位），原文 6717B sha256 d4e861a04978e0620b18d245b434a6837531bfd183b1cf7d207d9292f93f4811）
- task-1205/tests/test_console_channel_threads.mjs.b64（18820B；保留副本 fleet-ws task-1205/tests/test_console_channel_threads.mjs（中转原文不在位），原文 14114B sha256 2a6b1d7ef3e9e77fcc1926c6928adc47588809d21409d63e99132f473e9fe4a2）
- task-1205/tests/test_console_channels_routes.mjs.b64（7888B；保留副本 fleet-ws task-1205/tests/test_console_channels_routes.mjs（中转原文不在位），原文 5916B sha256 270e31169fcbb8955a2e61b571648cca600ff2e70fb7843394a0dc71c54dab65）
- task-1205/tests/test_console_cleanup_preview_873.mjs.b64（6704B；保留副本 fleet-ws task-1205/tests/test_console_cleanup_preview_873.mjs（中转原文不在位），原文 5028B sha256 fb2cbbcbaff117a7523f2b0034278671c4540152aa55fdcd6be333ced549124f）
- task-1205/tests/test_console_dep_cooldown_910.mjs.b64（6924B；保留副本 fleet-ws task-1205/tests/test_console_dep_cooldown_910.mjs（中转原文不在位），原文 5191B sha256 07fbdf21f887a04ae7e722836058928071679e76a6e15c8917b7824f9ec3699d）
- task-1205/tests/test_console_fix_batch1_936.mjs.b64（8128B；保留副本 fleet-ws task-1205/tests/test_console_fix_batch1_936.mjs（中转原文不在位），原文 6095B sha256 f764a5ba28ded48446852c579bebb3d0510b8d9dfc6f55a2c876ec16e0fcff02）
- task-1205/tests/test_console_focus_ring_868.mjs.b64（6488B；保留副本 fleet-ws task-1205/tests/test_console_focus_ring_868.mjs（中转原文不在位），原文 4865B sha256 15e4ed3a4452e7c402809adab094602b737e8e49e8750be004823736307ddcfa）
- task-1205/tests/test_console_gate_release.mjs.b64（30712B；保留副本 fleet-ws task-1205/tests/test_console_gate_release.mjs（中转原文不在位），原文 23034B sha256 b281f450bc436022346b97815f5dbc4e8db3aae75172c1884f57b3e29961910c）
- task-1205/tests/test_console_link_hover_867.mjs.b64（8428B；保留副本 fleet-ws task-1205/tests/test_console_link_hover_867.mjs（中转原文不在位），原文 6319B sha256 d5e1593309c3e0f85cfe2a7d2a1ec13e6f3b2eadf65175fe6e39508d3b308454）
- task-1205/tests/test_console_member_account_937.mjs.b64（6064B；保留副本 fleet-ws task-1205/tests/test_console_member_account_937.mjs（中转原文不在位），原文 4546B sha256 91094278f24af3e52adeaa540956b416ad34a2ca4f4447c4e01c7ce81a7ea948）
- task-1205/tests/test_console_outputs_thumb_826.mjs.b64（84964B；保留副本 fleet-ws task-1205/tests/test_console_outputs_thumb_826.mjs（中转原文不在位），原文 63721B sha256 40bc979cd68c6ae8e05623c508134565e0d0b440aeab4beae01139949cbe278a）
- task-1205/tests/test_console_preview_fingerprint_898.mjs.b64（9220B；保留副本 fleet-ws task-1205/tests/test_console_preview_fingerprint_898.mjs（中转原文不在位），原文 6915B sha256 f5ceedf8fb56c5bab9f3a65dd444bcc559666e46fb6bd20c27ffd7e4aae7dbc7）
- task-1205/tests/test_console_rate_limit_904.mjs.b64（21096B；保留副本 fleet-ws task-1205/tests/test_console_rate_limit_904.mjs（中转原文不在位），原文 15821B sha256 e073ed2cea36bb4e6df11e962d8207eb3c212683b98e34d0978771d4d27600ee）
- task-1205/tests/test_console_scan_alerts.mjs.b64（10696B；保留副本 fleet-ws task-1205/tests/test_console_scan_alerts.mjs（中转原文不在位），原文 8020B sha256 8f674b3b3e3c0cdd3ce5108e0fb37eca7483c639b9ce0b79760ad327be9a3195）
- task-1205/tests/test_console_scrollbar_870.mjs.b64（7304B；保留副本 fleet-ws task-1205/tests/test_console_scrollbar_870.mjs（中转原文不在位），原文 5476B sha256 3c095ce1111d14eccac64326121b5c7f57949691a48a5d056975089896493301）
- task-1205/tests/test_console_state_delta.mjs.b64（13184B；保留副本 fleet-ws task-1205/tests/test_console_state_delta.mjs（中转原文不在位），原文 9888B sha256 4a6afef3158a26fef90b6e3e79bf470724957b2a431f120aeae3a42052adf575）
- task-1205/tests/test_console_table_rows_864.mjs.b64（8584B；保留副本 fleet-ws task-1205/tests/test_console_table_rows_864.mjs（中转原文不在位），原文 6437B sha256 ceb6cc540fecfc9b25bee83ca9992bfbeae63a70b5d7fa67fdaafdb4f04d2a81）
- task-1205/tests/test_console_thread_stale.mjs.b64（13992B；保留副本 fleet-ws task-1205/tests/test_console_thread_stale.mjs（中转原文不在位），原文 10492B sha256 520c8bc3c7e9c13f363ae14ca7cedd0c2a3a6ede13c1b333e7bab8d413daf313）
- task-1205/tests/test_console_trash_admin_hint_855.mjs.b64（5380B；保留副本 fleet-ws task-1205/tests/test_console_trash_admin_hint_855.mjs（中转原文不在位），原文 4033B sha256 d2fa0d1b07477e7c511781d5433e120ace8fc2cfef762d4c8c5cd30b597f35fc）
- task-1205/tests/test_console_usage_forecast_824.mjs.b64（17096B；保留副本 fleet-ws task-1205/tests/test_console_usage_forecast_824.mjs（中转原文不在位），原文 12820B sha256 c7177e959e85fbc64b9e54f12291cdeff28efb9121f16c8b76d3ba38597eff03）
- task-1205/tests/test_console_usage_history_932.mjs.b64（16236B；保留副本 fleet-ws task-1205/tests/test_console_usage_history_932.mjs（中转原文不在位），原文 12176B sha256 6bf62acb3691530d4b3eabad629a1fb60221883d654fd7c3cf439c4e41be16fe）
- task-1205/tests/test_console_usage_nudge_writeback.mjs.b64（20812B；保留副本 fleet-ws task-1205/tests/test_console_usage_nudge_writeback.mjs（中转原文不在位），原文 15608B sha256 9a97b04fbb3f6fd237dabc95af33ea029f80fcd2b57a11cdfac371133f35f558）
- task-1205/tests/test_console_usage_spike_814.mjs.b64（9628B；保留副本 fleet-ws task-1205/tests/test_console_usage_spike_814.mjs（中转原文不在位），原文 7219B sha256 d7a97997582a26be339f819f6a5576fe637090137b218bd923263ab2206fb6dc）
- task-1205/tests/test_console_ws_trash_routes_779.mjs.b64（13212B；保留副本 fleet-ws task-1205/tests/test_console_ws_trash_routes_779.mjs（中转原文不在位），原文 9908B sha256 d1d06473d5a69f557affa837859f59ffe0b2bbaf2b445f6e77eba93de80f4d0b）
- task-1214/usage-forecast-check.md.b64（12172B；保留副本 fleet-ws task-1214/usage-forecast-check.md（中转原文不在位），原文 9129B sha256 2deeaa5ff5571d8bc54c703a0dde012ffc2cf1b52db93cfd6577bd381bec1a9a）
- task-1215/build1215.py.b64（7640B；保留副本 fleet-ws task-1215/build1215.py（中转原文不在位），原文 5730B sha256 8f968ab9a05285f42d85647281a1e5c5ba88a2f5d1f56a914aefd5b0e1911f5f）
- task-1215/diff-server-v131-v132.patch.b64（8520B；保留副本 fleet-ws task-1215/diff-server-v131-v132.patch（中转原文不在位），原文 6389B sha256 1470ad2015d8f075ba27e07d61d8a526ef925bab5e918cd553a91f0441369a48）
- task-1215/report.md.b64（6208B；保留副本 fleet-ws task-1215/report.md（中转原文不在位），原文 4654B sha256 4a64bf179ab09dcf57be4f2604ec157b437fc462e0d208ae57054b1af2edc246）
- task-1215/server-usage-nudge-writeback.mjs.b64（48008B；保留副本 fleet-ws task-1215/server-usage-nudge-writeback.mjs（中转原文不在位），原文 36004B sha256 f2a069294a3322115d703956878516d8457c62f8cf770f3d5ae16e3797346f6f）
- task-1215/server-v132.mjs.b64（614392B；保留副本 fleet-ws task-1215/server-v132.mjs（中转原文不在位），原文 460792B sha256 d11b1269845d3d32515296d88a4bc1d0fc4ca992cafe314c5ba3aaa24f66b208）
- task-1215/tests/test_console_usage_forecast_jump_1215.mjs.b64（10856B；保留副本 fleet-ws task-1215/tests/test_console_usage_forecast_jump_1215.mjs（中转原文不在位），原文 8142B sha256 c7c32ab482710abc266f9e4c30df308712a45ef44e037f0225a1fb80881fe856）
- task-1230/report.md.b64（44892B；保留副本 fleet-ws task-1230/report.md（中转原文不在位），原文 33667B sha256 839b81acd2666afddd3a6d770a075d36f2184b0ca6b27bd5f58f375957348040）
- task-1233/report.md.b64（8660B；保留副本 fleet-ws task-1233/report.md（中转原文不在位），原文 6494B sha256 bea786a8831e2ee03e564acef4164d85d52a3a8e7e5f2a446241635012e75ba9）
- task-1282/report.md.b64（6092B；保留副本 fleet-ws task-1282/report.md（中转原文不在位），原文 4567B sha256 1ebac5d55e2bbc1235d8fc8b8f54c3b9d3ae7454366cc254f43ec69aa853e103）
- task-1282/rewritten/test_console_button_states_858_spec.mjs.b64（10788B；保留副本 fleet-ws task-1282/rewritten/test_console_button_states_858_spec.mjs（中转原文不在位），原文 8090B sha256 ce6ffe4c32d6f623c440f2d07489269364a22c797f88a146a74491c740a0dee1）
- task-1282/rewritten/test_console_channel_threads_ui_spec.mjs.b64（13700B；保留副本 fleet-ws task-1282/rewritten/test_console_channel_threads_ui_spec.mjs（中转原文不在位），原文 10274B sha256 2072f343e83004d427240dc83ae48156c265318b1d1c43dc83bb98a2b5f26713）
- task-1282/run.log.b64（7280B；保留副本 fleet-ws task-1282/run.log（中转原文不在位），原文 5459B sha256 a60591db916477d45967ca78b743009ce636653cea642127469ccb9021ba6318）
- task-1287/deliver/selfcheck_generators.py.b64（22504B；保留副本 fleet-ws task-1287/deliver/selfcheck_generators.py（中转原文不在位），原文 16877B sha256 ce454094469adf8355e721ed653e39399a8d45abeaf632f2adc69a9a241d0e10）
- task-1287/deliver/systemd/fleet-selfcheck-daily.service.b64（1348B；保留副本 fleet-ws task-1287/deliver/systemd/fleet-selfcheck-daily.service（中转原文不在位），原文 1009B sha256 1ccd04afde3ecf247657c2d2d4adb36538de38100638c68ed3f1e60d9f2950c6）
- task-1287/deliver/systemd/fleet-selfcheck-daily.timer.b64（256B；保留副本 fleet-ws task-1287/deliver/systemd/fleet-selfcheck-daily.timer（中转原文不在位），原文 192B sha256 1fe33040cb71c0bc135e8a69b7cf961e41d85dd4ed6708c7ecf59f5cd83eee2d）
- task-1287/deliver/systemd/fleet-selfcheck-probe.service.b64（688B；保留副本 fleet-ws task-1287/deliver/systemd/fleet-selfcheck-probe.service（中转原文不在位），原文 516B sha256 ef53ba996d28d77dbbff807f7121c744b00d86bf8ad64cd89862734357a51470）
- task-1287/deliver/systemd/fleet-selfcheck-probe.timer.b64（280B；保留副本 fleet-ws task-1287/deliver/systemd/fleet-selfcheck-probe.timer（中转原文不在位），原文 210B sha256 a477eac28771ba79a220dde16c7342d2d4ab0f1395e18ad6eb2abd8cd4463162）
- task-1287/deliver/test_selfcheck_generators.py.b64（9348B；保留副本 fleet-ws task-1287/deliver/test_selfcheck_generators.py（中转原文不在位），原文 7011B sha256 9871b6028e4554d9b4256439294ce21ef1cc7ffb02767ff24eb2e544b7383002）
- task-1287/report.md.b64（5968B；保留副本 fleet-ws task-1287/report.md（中转原文不在位），原文 4474B sha256 83d5f92f6c2877a6d7b335105a534d71a9977edb60245f9c517127393f67b55b）
- task-1287/run.log.b64（4124B；保留副本 fleet-ws task-1287/run.log（中转原文不在位），原文 3092B sha256 092e4e53fec09f11c596f25e9984e02a71e80d1415f03a4ceefc1feefbeb68ab）
- task-1289/report.md.b64（928B；保留副本 fleet-ws task-1289/report.md（中转原文不在位），原文 694B sha256 11e2ae32d13b6ee1a63f2bfd62ea154e3f9cac5bcd37396866dbad17d84e2c28）
- task-1290/report.md.b64（4232B；保留副本 fleet-ws task-1290/report.md（中转原文不在位），原文 3173B sha256 a6a1f180891c5a6bbbfe9deca7a2d5109d61349e1703383817099826b77c86a4）
- task-1290/rewritten/test_410_spec.mjs.b64（8772B；保留副本 fleet-ws task-1290/rewritten/test_410_spec.mjs（中转原文不在位），原文 6577B sha256 54b3eff4fe1d69faf9257578f4d08cc69d31d4df8da3edd64ab2a9e0ba278eab）
- task-1290/rewritten/test_console_usage_spike_spec.mjs.b64（7020B；保留副本 fleet-ws task-1290/rewritten/test_console_usage_spike_spec.mjs（中转原文不在位），原文 5263B sha256 1384c5a03a536a8dc802fb39a1c6510be549cf69336aea5401294874112ad83e）
- task-1290/run.log.b64（2252B；保留副本 fleet-ws task-1290/run.log（中转原文不在位），原文 1689B sha256 6d3f96d0f668c1133371bc9aa40a0943993c8c720f79d55c86a4436f22013ed3）
- task-1291/report.md.b64（2540B；保留副本 fleet-ws task-1291/report.md（中转原文不在位），原文 1903B sha256 d8f936f1db5d8f9174f7a635fe21b3fc1bd436838f0cddb1cac4f8af2145c876）
- task-1291/run.log.b64（644B；保留副本 fleet-ws task-1291/run.log（中转原文不在位），原文 483B sha256 3cf90c8b7ca61c1d6159b67167e543d1e0efe1e06830c8f32575fdae8289fed1）
- task-1293/report.md.b64（720B；保留副本 fleet-ws task-1293/report.md（中转原文不在位），原文 540B sha256 0515507146d895e67b0e644ece4798d21e31f4a8c92de4cb3830747780e40567）
- task-1294/report.md.b64（2104B；保留副本 fleet-ws task-1294/report.md（中转原文不在位），原文 1578B sha256 7dac0366c15f2ccf2818b7f15dbc0d059437898b1aaca82682d1154ec65fcf8f）
- task-1294/rewritten/test_console_changelog_930_spec.mjs.b64（6772B；保留副本 fleet-ws task-1294/rewritten/test_console_changelog_930_spec.mjs（中转原文不在位），原文 5078B sha256 66d205fbd01123a114f5c0895591d5cc5f23ba50b698fb735eb1b7bfa2aff056）
- task-1294/rewritten/test_console_gate_release_ui_spec.mjs.b64（7756B；保留副本 fleet-ws task-1294/rewritten/test_console_gate_release_ui_spec.mjs（中转原文不在位），原文 5815B sha256 15d2fa477ee72234ff4586ce6f410496922ce2075c2e3b1120a15fdba02526a9）
- task-1294/run.log.b64（1712B；保留副本 fleet-ws task-1294/run.log（中转原文不在位），原文 1283B sha256 1984e264de9795130b07b8d1b422b70951ffc54aa61087af028f8018ed6fb0dc）
- task-1295/report.md.b64（4472B；保留副本 fleet-ws task-1295/report.md（中转原文不在位），原文 3352B sha256 a1cebb59b0ad2c3280866532e866bde434c5dc8bf1817d035f3b4c313803e2bf）
- task-1295/run.log.b64（672B；保留副本 fleet-ws task-1295/run.log（中转原文不在位），原文 502B sha256 2237a6ff0b9e91b354dbf6de5dec12b4c74993f0933101b0487d673c9a6967ef）
- task-1296/report.md.b64（572B；保留副本 fleet-ws task-1296/report.md（中转原文不在位），原文 427B sha256 7ae039c231639ddde9408e0687b234fa6a369fa5cc42ab7745bb537e7bd46b07）
- task-1297/report.md.b64（4724B；保留副本 fleet-ws task-1297/report.md（中转原文不在位），原文 3541B sha256 64ab57cb6b217b41eef0e50149f5b0d496e2404204824976b018343520c835bc）
- task-1297/rewritten/test_console_fix_batch1_936_spec.mjs.b64（8764B；保留副本 fleet-ws task-1297/rewritten/test_console_fix_batch1_936_spec.mjs（中转原文不在位），原文 6573B sha256 d088d16aa1334e5dde387f2dd6c62b202c714f8b9bb7923360c9d2bf9d3d7c33）

## 编码纪律交付前自查
- 新接口鉴权：不适用；删除走既有中转工具，密钥不进报告。
- 异常不崩：逐件核 sha 后删，失败/跳过逐件记，不整类盲删。
- 状态文件原子写：不适用。同类调用点：候选统一口径
  （task≤1360 的 .b64 且 fleet 原文 sha 一致）。
- 测试负面/边界：禁删名单零触碰，上限 90 与目标 ≤1580 双控。
- 真源/基线 sha：每件保留副本 sha 见清单。交付
  task-1410/report.md 原文+.b64 双路读回核 sha 一致。
