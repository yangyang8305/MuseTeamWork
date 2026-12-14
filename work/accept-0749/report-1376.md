# #1376 共享区配额清理第四轮实删（目标 1650 以下）

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。
只删已验收旧任务（task 编号 ≤1360）的 .b64 副本，且逐件
核 fleet-ws 原文副本存在、sha 与中转 .b64 解码一致后才删；
中转原文亦保留。禁删名单（回滚版、基线、未验收件、
coding-discipline.md.b64、smoke-latest、在途冒烟 be 源/回写、
task-1371 至 1375、docs/delivery 三件）均未动。未改现网、
不动主人账号。分两批实删（首批 89 件后因期间新增未达标，
补删 12 件），合计下表。

## 对账
- 删前 2026-12-15T07:41:39.161792+09:00：中转清单 1733 件。
- 实删成功 101 件，失败 0 件，核验跳过 0 件。
- 删后 2026-12-15T07:45:35+09:00 JST：中转清单 1644 件
  （本报告重传为同路径覆盖，件数不变）。
- 对账：删前 1733 - 实删 101 + 期间新增 +12
  = 1644，与删后 1644 一致（期间新增
  为本报告与并行任务交付）。
- 控制台 quota 告警 HTTP 200：[{"level": "warning", "kind": "workspace-quota", "agent": "console", "fileCount": 1644, "fileMax": 2000, "filePct": 82.2, "title": "共享区文件数 1644/2000（82.2%）接近上限", "detail": "文件数达上限的 82.2%，上限 2000；达 95% 时报 critical", "at": null, "fingerprint": "warning:workspace-quota:console:1644"}]；
  critical=0。
- /api/state relayFiles HTTP 200：{"total": 1644, "totalBytes": 64988732}。
- 目标判定：删后 1644 件 < 1650，达成；1644/2000 = 82.2%。

## 删前清单（逐件：路径/字节/保留副本位置）
- task-1173/measure-1173-now.json.b64（298284B；保留副本 fleet-ws task-1173/measure-1173-now.json + relay task-1173/measure-1173-now.json，原文 223713B sha256 f764733d5cc34e9c85cce1ac4658199e85ef95df22aaf9b64ca890e087a041ec）
- task-1286/report-acceptance.md.b64（5344B；保留副本 fleet-ws task-1286/report-acceptance.md + relay task-1286/report-acceptance.md，原文 4008B sha256 29b5587658c3926930e110dceb187d0bfbc61fc7f86c5905f9d4a50f51a0cab7）
- task-1301/report.md.b64（5613B；保留副本 fleet-ws task-1301/report.md + relay task-1301/report.md，原文 4208B sha256 0e2ee6cfb73adb286f916bc6360debe151268135b0c95a42a080c0f15d00087a）
- task-1301/rewritten/test_408_spec.mjs.b64（9781B；保留副本 fleet-ws task-1301/rewritten/test_408_spec.mjs + relay task-1301/rewritten/test_408_spec.mjs，原文 7333B sha256 2b6e5b867ba385938113c2cbd3deec04888b475a2552a04aea34c6e6ae6f30d4）
- task-1301/rewritten/test_console_overview_avatar_spec.mjs.b64（8401B；保留副本 fleet-ws task-1301/rewritten/test_console_overview_avatar_spec.mjs + relay task-1301/rewritten/test_console_overview_avatar_spec.mjs，原文 6299B sha256 f2fff0f67561d90ee136bba473f54d112a8066fc93d1d6181e796b59d5c29d73）
- task-1301/run.log.b64（3017B；保留副本 fleet-ws task-1301/run.log + relay task-1301/run.log，原文 2261B sha256 382531d29f4d44f16f7836c7c975d130d418076477d64269c4678145557ecc11）
- task-1302/report.md.b64（26228B；保留副本 fleet-ws task-1302/report.md + relay task-1302/report.md，原文 19669B sha256 2ea8fb8c252e06606da7660d4d7320137826faa5c7567dbf545fdcb7d7d221b1）
- task-1305/report.md.b64（6277B；保留副本 fleet-ws task-1305/report.md + relay task-1305/report.md，原文 4705B sha256 479623449bf97beb60ff3c4b936467764e9ff75c7c754ae1d3b018f94e1342c2）
- task-1305/rewritten/test_console_probe_summary_972_spec.mjs.b64（14193B；保留副本 fleet-ws task-1305/rewritten/test_console_probe_summary_972_spec.mjs + relay task-1305/rewritten/test_console_probe_summary_972_spec.mjs，原文 10643B sha256 3228c88097dda6cbbe2d9178d43561b1864a7e27b2f497143de9a9263826804f）
- task-1305/rewritten/test_console_trash_admin_hint_855_spec.mjs.b64（11133B；保留副本 fleet-ws task-1305/rewritten/test_console_trash_admin_hint_855_spec.mjs + relay task-1305/rewritten/test_console_trash_admin_hint_855_spec.mjs，原文 8349B sha256 e490f640a75e89506535bca0798c9b43baa53953dacfc3355b199a798db28059）
- task-1305/run.log.b64（4161B；保留副本 fleet-ws task-1305/run.log + relay task-1305/run.log，原文 3119B sha256 bd3a9ccc7c5fcfb36525483d738334a98fa89df9e3537102e7fd1a421af1fe0e）
- task-1306/report.md.b64（13076B；保留副本 fleet-ws task-1306/report.md + relay task-1306/report.md，原文 9806B sha256 c9f0a0a968eff01f3691c06a7b8c02077d9d759086a35ba5f434285c8a99087f）
- task-1308/report.md.b64（2680B；保留副本 fleet-ws task-1308/report.md + relay task-1308/report.md，原文 2008B sha256 55b45eb66043ed90a0e57305038edec29177fbd252ff7e15fdefd9750fd08264）
- task-1309/report.md.b64（7085B；保留副本 fleet-ws task-1309/report.md + relay task-1309/report.md，原文 5313B sha256 428da5a3fb348f6eb96afdb10119ebcf0a554e514a799148c601deb45a63f8a2）
- task-1309/rewritten/test_console_dispatch_pause_spec.mjs.b64（18685B；保留副本 fleet-ws task-1309/rewritten/test_console_dispatch_pause_spec.mjs + relay task-1309/rewritten/test_console_dispatch_pause_spec.mjs，原文 14011B sha256 b61bad39d6ddae46ac2461c8717077dc05913dd8a7deae207a8219a55e0f19ad）
- task-1309/rewritten/test_console_empty_state_963_spec.mjs.b64（8449B；保留副本 fleet-ws task-1309/rewritten/test_console_empty_state_963_spec.mjs + relay task-1309/rewritten/test_console_empty_state_963_spec.mjs，原文 6336B sha256 af2b6c1f6230691872897e55915fac09ae453e64bf0c3939627cd85869707ad3）
- task-1309/run.log.b64（5261B；保留副本 fleet-ws task-1309/run.log + relay task-1309/run.log，原文 3943B sha256 fdc32d9a9ecd645cd4765851a62b5b9042a5563bfa3df152de5061191178feb3）
- task-1310/report.md.b64（11504B；保留副本 fleet-ws task-1310/report.md + relay task-1310/report.md，原文 8627B sha256 f88bbb4ecc5550318aca69e30b55a325cdba993a74c7d6f649726f002a46e442）
- task-1312/report.md.b64（3580B；保留副本 fleet-ws task-1312/report.md + relay task-1312/report.md，原文 2683B sha256 b415ced41e535de235bc904bd97b1b1bf4fce2f7ec695be4cbc6152af385d160）
- task-1313/report.md.b64（8144B；保留副本 fleet-ws task-1313/report.md + relay task-1313/report.md，原文 6108B sha256 b1c88a1c8f488a96428a69357be832ecc99a54b33b70fff861ca55ff11817ee3）
- task-1313/rewritten/test_console_kanban_title_truncate_spec.mjs.b64（10640B；保留副本 fleet-ws task-1313/rewritten/test_console_kanban_title_truncate_spec.mjs + relay task-1313/rewritten/test_console_kanban_title_truncate_spec.mjs，原文 7978B sha256 502697b685b140c043619aaeaeda77149b0e2a69c3530461d35d319bc9fc80a0）
- task-1313/rewritten/test_console_usage_card_asof_spec.mjs.b64（12124B；保留副本 fleet-ws task-1313/rewritten/test_console_usage_card_asof_spec.mjs + relay task-1313/rewritten/test_console_usage_card_asof_spec.mjs，原文 9093B sha256 ddde5623520b8fcb41c44876e9e2388204aa80d76e3c329ac2fedddce5ded291）
- task-1313/run.log.b64（6684B；保留副本 fleet-ws task-1313/run.log + relay task-1313/run.log，原文 5011B sha256 884c34f82bae114291e98f31e84e35364056abec6f5f29115083c1dd8fb93276）
- task-1315/report.md.b64（3080B；保留副本 fleet-ws task-1315/report.md + relay task-1315/report.md，原文 2310B sha256 8aac72914dda9daa0c1f1ffc1fda586d01e727057b6859d340d7235f58c72a6e）
- task-1316/report.md.b64（9492B；保留副本 fleet-ws task-1316/report.md + relay task-1316/report.md，原文 7117B sha256 a2993fba2b92b1123907ab5f0c306c53aac71711d01490d597a06a439b7ceb16）
- task-1318/report.md.b64（3080B；保留副本 fleet-ws task-1318/report.md + relay task-1318/report.md，原文 2310B sha256 2ae1beac5b367cc34b6b76dc15ba13bcd7e17f9183c0286d01ff6b0125e3c003）
- task-1319/report.md.b64（5912B；保留副本 fleet-ws task-1319/report.md + relay task-1319/report.md，原文 4434B sha256 c09711477cc1335ba388471384bbe2f6013b3f626b76356c9001c859b4cee205）
- task-1319/rewritten/test_console_diagnosis_snapshots_ui_spec.mjs.b64（8536B；保留副本 fleet-ws task-1319/rewritten/test_console_diagnosis_snapshots_ui_spec.mjs + relay task-1319/rewritten/test_console_diagnosis_snapshots_ui_spec.mjs，原文 6400B sha256 a25c9deddcd0c74b37ca0200268c2e0c0ed998621c6f0eb203d74bf07e09994b）
- task-1319/rewritten/test_console_overview_slim_spec.mjs.b64（10384B；保留副本 fleet-ws task-1319/rewritten/test_console_overview_slim_spec.mjs + relay task-1319/rewritten/test_console_overview_slim_spec.mjs，原文 7786B sha256 aa1f050101eb6d1f4cfcaa935a0a27c953ba488088cf6c2551aae31ce1da5aa4）
- task-1319/run.log.b64（4060B；保留副本 fleet-ws task-1319/run.log + relay task-1319/run.log，原文 3045B sha256 beec2eb339ec97e806431d33da98bad2556f6f1e49426f99e4bb06561698dfa1）
- task-1320/report.md.b64（9700B；保留副本 fleet-ws task-1320/report.md + relay task-1320/report.md，原文 7274B sha256 a01479bc23f34e50aedb65f6dc6844f29b7b60239e4d03791ae6d02a6ee36b43）
- task-1321/report.md.b64（3080B；保留副本 fleet-ws task-1321/report.md + relay task-1321/report.md，原文 2310B sha256 b02eb3395583da2043d0f7f556f4aee395fc0fc88a21d64c794693c6c0ea54ab）
- task-1322/report.md.b64（5184B；保留副本 fleet-ws task-1322/report.md + relay task-1322/report.md，原文 3886B sha256 c1dffa5dced46fea6f9f623946726c949d30d10a75284c99aedb07d05768190d）
- task-1322/rewritten/test_console_board_narrative_876_spec.mjs.b64（8372B；保留副本 fleet-ws task-1322/rewritten/test_console_board_narrative_876_spec.mjs + relay task-1322/rewritten/test_console_board_narrative_876_spec.mjs，原文 6279B sha256 7a617559e0921edc15bff8577728f989acd186c9da06079feffd689e00e93d07）
- task-1322/rewritten/test_console_member_card_hierarchy_spec.mjs.b64（9260B；保留副本 fleet-ws task-1322/rewritten/test_console_member_card_hierarchy_spec.mjs + relay task-1322/rewritten/test_console_member_card_hierarchy_spec.mjs，原文 6944B sha256 d5219b5ed0bc68cdca1c656bfd33453ef7c6e4b867a7277b5dd6512f5fd9ff3a）
- task-1322/run.log.b64（4548B；保留副本 fleet-ws task-1322/run.log + relay task-1322/run.log，原文 3410B sha256 a71b2745454a8eeb295beb27cadb36c5fc39f65d910ad76982e8c32b119f9a82）
- task-1323/candidate/fleet-selfcheck.service.b64（1060B；保留副本 fleet-ws task-1323/candidate/fleet-selfcheck.service + relay task-1323/candidate/fleet-selfcheck.service，原文 793B sha256 56b83d9b13803b516b1012558a6c29064aee84eba75a3bc3fdf4e29039327aba）
- task-1323/candidate/selfcheck_generators.py.b64（24328B；保留副本 fleet-ws task-1323/candidate/selfcheck_generators.py + relay task-1323/candidate/selfcheck_generators.py，原文 18246B sha256 3d91e7c98431934f15b635330794b31c2e40b9524a55a5387f88fd36af926a22）
- task-1323/candidate/test_skip_probe.py.b64（6520B；保留副本 fleet-ws task-1323/candidate/test_skip_probe.py + relay task-1323/candidate/test_skip_probe.py，原文 4890B sha256 71dbf3f0913e764c346e0ce433013a1d0d22cdb1d603e92f9ddce7dea1831c47）
- task-1323/report.md.b64（6800B；保留副本 fleet-ws task-1323/report.md + relay task-1323/report.md，原文 5100B sha256 d144337b2599390ae1f40cd9ec7977a3f68ab83927b6a043590640f853140804）
- task-1323/run.log.b64（3760B；保留副本 fleet-ws task-1323/run.log + relay task-1323/run.log，原文 2819B sha256 aef2890bf7863a0aaa3129cd15971c176ec60353e79f89c51bfb7dca62199221）
- task-1324/report.md.b64（6160B；保留副本 fleet-ws task-1324/report.md + relay task-1324/report.md，原文 4618B sha256 e834e91b5953084aef4dde1baaa825002a7a8f3f85b5d190000ecfb03718ce7f）
- task-1324/功能说明书.md.b64（13860B；保留副本 fleet-ws task-1324/功能说明书.md + relay task-1324/功能说明书.md，原文 10395B sha256 8e69113450df69da474c58279a5211152de0696e1a063bbb07379691480427c2）
- task-1324/技术文档.md.b64（23392B；保留副本 fleet-ws task-1324/技术文档.md + relay task-1324/技术文档.md，原文 17543B sha256 d10b17c4a6dc8c84e8d416b19f570aad38caa4785a9a67d9c103d382aeb1867e）
- task-1324/设计手册.md.b64（13764B；保留副本 fleet-ws task-1324/设计手册.md + relay task-1324/设计手册.md，原文 10323B sha256 ed0bee22443b15fea93689ec8fc1819422ee3bdc667cfe063b75561c3d119f47）
- task-1325/report.md.b64（1752B；保留副本 fleet-ws task-1325/report.md + relay task-1325/report.md，原文 1313B sha256 fcc04895891e004ce88c8e737d565540c0311aa8dd80d4850c821f32b75fac71）
- task-1326/report.md.b64（4756B；保留副本 fleet-ws task-1326/report.md + relay task-1326/report.md，原文 3565B sha256 a460bbbe608ad06ab46c549fb2d1bcc37c98be4a91e16d568e665097e043c36d）
- task-1326/rewritten/test_console_preview_fingerprint_898_spec.mjs.b64（9568B；保留副本 fleet-ws task-1326/rewritten/test_console_preview_fingerprint_898_spec.mjs + relay task-1326/rewritten/test_console_preview_fingerprint_898_spec.mjs，原文 7176B sha256 eb91143db367e972154cb94ab35c2800c58acb8ab8ef8bd9d261b24154c6c37d）
- task-1326/rewritten/test_console_thread_stale_ui_spec.mjs.b64（6992B；保留副本 fleet-ws task-1326/rewritten/test_console_thread_stale_ui_spec.mjs + relay task-1326/rewritten/test_console_thread_stale_ui_spec.mjs，原文 5242B sha256 6d39be8cb597b5250e27ab5cd93e083982c70db7ba01114bacfbc6db4f4cdd0b）
- task-1326/run.log.b64（884B；保留副本 fleet-ws task-1326/run.log + relay task-1326/run.log，原文 661B sha256 86d1a252102bb8515d3304e5bcced9b42583c1309a8d4f5ec16fad5286e4e63b）
- task-1327/report.md.b64（5200B；保留副本 fleet-ws task-1327/report.md + relay task-1327/report.md，原文 3900B sha256 fa7183c62fd5f597171b85d0f23810a1b3de2fca8d4694d41271c182135d3a25）
- task-1328/report.md.b64（5072B；保留副本 fleet-ws task-1328/report.md + relay task-1328/report.md，原文 3803B sha256 78ad4bf8b375aeaf063c34b4c31e43cc4106ac417238c26cbae042ad4c6e4c7f）
- task-1328/功能说明书.md.b64（14656B；保留副本 fleet-ws task-1328/功能说明书.md + relay task-1328/功能说明书.md，原文 10991B sha256 f47f14026fab6d9da007421de6fc8b3c76c74c53b12008f36b4e2c058d29af74）
- task-1328/技术文档.md.b64（24136B；保留副本 fleet-ws task-1328/技术文档.md + relay task-1328/技术文档.md，原文 18102B sha256 beb5c565f457d4f405c6f562a11557dfbb1aee8594f5b525e172d7f43e2a28d1）
- task-1328/设计手册.md.b64（14528B；保留副本 fleet-ws task-1328/设计手册.md + relay task-1328/设计手册.md，原文 10896B sha256 9d4767fd77c7ba2f93f4bce26e459608f9f1e4e115c6a4c1139e2d2d6e4d7328）
- task-1329/report.md.b64（1833B；保留副本 fleet-ws task-1329/report.md + relay task-1329/report.md，原文 1374B sha256 cf8d97996fdcbb8f5a19c1e0ce43e25825e3e2094bdea17e42239627dbc3c3df）
- task-1330/report.md.b64（5321B；保留副本 fleet-ws task-1330/report.md + relay task-1330/report.md，原文 3989B sha256 5845eafe4739a9f2750d0de33395419528235a9572081034c01018a06290d9b6）
- task-1330/rewritten/test_console_auto_reassign_live_spec.mjs.b64（6721B；保留副本 fleet-ws task-1330/rewritten/test_console_auto_reassign_live_spec.mjs + relay task-1330/rewritten/test_console_auto_reassign_live_spec.mjs，原文 5040B sha256 79d3945e01cda5405f4485144f06f9d218494770087fefb67d23bfdb385d9ea1）
- task-1330/rewritten/test_ref_read_spec.mjs.b64（8565B；保留副本 fleet-ws task-1330/rewritten/test_ref_read_spec.mjs + relay task-1330/rewritten/test_ref_read_spec.mjs，原文 6422B sha256 27b8a354bdfd114e3adb738d5748c98d0650a57d89a32f9217db22f1321bc993）
- task-1330/run.log.b64（1041B；保留副本 fleet-ws task-1330/run.log + relay task-1330/run.log，原文 780B sha256 6fa3cbac1debe0fa0ce07c4d547bfdfc9e3636a702bb52c052ffbbdde220c3d3）
- task-1331/report.md.b64（12701B；保留副本 fleet-ws task-1331/report.md + relay task-1331/report.md，原文 9523B sha256 2a2674aae7b89cbb9d151403d126d202a4665cf5de9b8f90a425c35ce175837f）
- task-1332/report.md.b64（10292B；保留副本 fleet-ws task-1332/report.md + relay task-1332/report.md，原文 7718B sha256 b27012298cfe8e22ca01da5dc0897fa35249a98acb973ed5e838995b758b43d4）
- task-1333/report.md.b64（14304B；保留副本 fleet-ws task-1333/report.md + relay task-1333/report.md，原文 10727B sha256 b7e8e497cadc8baa19c397d0a7ac6367dc2537b76a46062d60ae63e1931e3e28）
- task-1334/report.md.b64（8668B；保留副本 fleet-ws task-1334/report.md + relay task-1334/report.md，原文 6499B sha256 6319c9b1f6e1a4adf1a0631c504b2fb04991294cf50857ece348f91108b88ed0）
- task-1334/功能说明书.md.b64（14932B；保留副本 fleet-ws task-1334/功能说明书.md + relay task-1334/功能说明书.md，原文 11199B sha256 1c856e35958ddadd408b427d87debc83447f3d294bcb8ddfd32be4bfef19067e）
- task-1334/技术文档.md.b64（25600B；保留副本 fleet-ws task-1334/技术文档.md + relay task-1334/技术文档.md，原文 19199B sha256 d0eeab40d9f65cb9605ceaa74eb034a685cebb88efe2edc9619d5b847bafc197）
- task-1334/设计手册.md.b64（15324B；保留副本 fleet-ws task-1334/设计手册.md + relay task-1334/设计手册.md，原文 11493B sha256 d0cb13ba461c7ceaf4c8b4e1cd653ee6c035b9d66e759b816f4e7810999d5172）
- task-1335/report.md.b64（10432B；保留副本 fleet-ws task-1335/report.md + relay task-1335/report.md，原文 7824B sha256 9392867074982ea6c04b66f4204eff5a6f4a8be968947e71db91334018b8463a）
- task-1336/report.md.b64（9220B；保留副本 fleet-ws task-1336/report.md + relay task-1336/report.md，原文 6914B sha256 287d50a1738e984efe58c17f35b8e9eb723723ea6a665d7cfd1d0cdd8663d6f9）
- task-1337/report.md.b64（3904B；保留副本 fleet-ws task-1337/report.md + relay task-1337/report.md，原文 2927B sha256 36c4d4f0050edc488c62c619072c998998b0c610d9053db6c4941e56428914b3）
- task-1338/report.md.b64（6420B；保留副本 fleet-ws task-1338/report.md + relay task-1338/report.md，原文 4814B sha256 322c861eb5426d1170fec8b502660dcaa42cf14b6fa30b0875a7f9ec8858bcc7）
- task-1338/功能说明书.md.b64（14932B；保留副本 fleet-ws task-1338/功能说明书.md + relay task-1338/功能说明书.md，原文 11199B sha256 1c856e35958ddadd408b427d87debc83447f3d294bcb8ddfd32be4bfef19067e）
- task-1338/技术文档.md.b64（26160B；保留副本 fleet-ws task-1338/技术文档.md + relay task-1338/技术文档.md，原文 19619B sha256 e3312eb5474d0322de9ca537127e4cccaf87646448a2fb482903a3beb474643c）
- task-1338/设计手册.md.b64（15416B；保留副本 fleet-ws task-1338/设计手册.md + relay task-1338/设计手册.md，原文 11561B sha256 ff58532bde1bca597b27a6514731a3cf5d26ca71a857d8d0300bb5a58d5749cd）
- task-1339/report.md.b64（12388B；保留副本 fleet-ws task-1339/report.md + relay task-1339/report.md，原文 9291B sha256 aa45240e2f8dfeaf691081225c683eb76e0c4659626425d48abf7e42feda8a05）
- task-1340/report.md.b64（1833B；保留副本 fleet-ws task-1340/report.md + relay task-1340/report.md，原文 1374B sha256 66aac7b72dbed3cbdff1bedf4bbf85e0348d43d45dbc5c7922bfd6b6f3d3653f）
- task-1341/report.md.b64（6344B；保留副本 fleet-ws task-1341/report.md + relay task-1341/report.md，原文 4756B sha256 c361e99a7820f0b88437416b0dd33990e5e9b1bf78ac8c619a9b95bb01f926f2）
- task-1342/report.md.b64（9912B；保留副本 fleet-ws task-1342/report.md + relay task-1342/report.md，原文 7432B sha256 3405b7169d18fa8ba0c83e7db7a8b11694f4b5c7beaa4237bf19d4e1b713718f）
- task-1343/report.md.b64（4549B；保留副本 fleet-ws task-1343/report.md + relay task-1343/report.md，原文 3410B sha256 c5f60caa7c743bcacb1d26f04b7e2cef748f03f3a2fd69a6e0de9e92c9a2295e）
- task-1343/rewritten/test_console_archive_trigger_0949_spec.mjs.b64（6445B；保留副本 fleet-ws task-1343/rewritten/test_console_archive_trigger_0949_spec.mjs + relay task-1343/rewritten/test_console_archive_trigger_0949_spec.mjs，原文 4831B sha256 72340fa233fc2e53493a3eaf931dd3206e3980c9389a12381f2f6413cf899df5）
- task-1343/rewritten/test_console_danger_confirm_995_spec.mjs.b64（5033B；保留副本 fleet-ws task-1343/rewritten/test_console_danger_confirm_995_spec.mjs + relay task-1343/rewritten/test_console_danger_confirm_995_spec.mjs，原文 3774B sha256 fc5d56284c476b7fc9d33a2cf17621d584ff03bbdaf4d24145acb1e157f3621e）
- task-1343/run.log.b64（785B；保留副本 fleet-ws task-1343/run.log + relay task-1343/run.log，原文 586B sha256 92a3ad2ec647fed640eb23f33681d0341488b6aaa4b495b8b8185c237fe669a7）
- task-1344/report.md.b64（3161B；保留副本 fleet-ws task-1344/report.md + relay task-1344/report.md，原文 2368B sha256 4f877596bf4db9097f64fc030832be3d6d98ccf5f4f0fcfed2c6dbea2f80c99b）
- task-1345/report.md.b64（1833B；保留副本 fleet-ws task-1345/report.md + relay task-1345/report.md，原文 1374B sha256 70d4d3e019017600cd30ea8ad5bfa440cf7d20178184421d116b31fcf1402bdc）
- task-1346/report.md.b64（4125B；保留副本 fleet-ws task-1346/report.md + relay task-1346/report.md，原文 3092B sha256 896d532977db5c740a19ef0e2abb6c4176b7380b5f7ee7b9a5a03e4919ae2e96）
- task-1346/rewritten/test_console_cleanup_preview_873_spec.mjs.b64（5713B；保留副本 fleet-ws task-1346/rewritten/test_console_cleanup_preview_873_spec.mjs + relay task-1346/rewritten/test_console_cleanup_preview_873_spec.mjs，原文 4284B sha256 3a0f0cdcda6e8e128f8a36284820e6ab69412a780b257a3bffa8c4f624d36261）
- task-1346/rewritten/test_console_liveness_live_spec.mjs.b64（5297B；保留副本 fleet-ws task-1346/rewritten/test_console_liveness_live_spec.mjs + relay task-1346/rewritten/test_console_liveness_live_spec.mjs，原文 3970B sha256 9337707e7dcb17b6930d4fb91aa8d918dfa5225453c8c6dad573b143aaac8b4d）
- task-1346/run.log.b64（685B；保留副本 fleet-ws task-1346/run.log + relay task-1346/run.log，原文 512B sha256 25dc0bec74db91b73fafa0fe70e7800bcfefccc362889a42a3f4a1ff9217eadb）
- task-1347/report.md.b64（5085B；保留副本 fleet-ws task-1347/report.md + relay task-1347/report.md，原文 3811B sha256 b120eb7fcf13ea65319749d6c9acbfbdda9f9a33ddb6695b6c85da235b627f4a）
- task-1348/report.md.b64（8169B；保留副本 fleet-ws task-1348/report.md + relay task-1348/report.md，原文 6125B sha256 ab353aef2d89c62978a28810fa2b3ef90a2d949c2a1126e040cfab4ecbc1979a）
- task-1349/report.md.b64（6165B；保留副本 fleet-ws task-1349/report.md + relay task-1349/report.md，原文 4621B sha256 bb3fa1ebe5f81232591a1202b5a5c73d6ab1c68e682bb47fa0756edf4ac8c488）
- task-1350/report.md.b64（1833B；保留副本 fleet-ws task-1350/report.md + relay task-1350/report.md，原文 1374B sha256 b7b1800435e88a14089104c4e038e9820448c3c1723fa383a63b7084730d5e5b）
- task-1351/report.md.b64（3793B；保留副本 fleet-ws task-1351/report.md + relay task-1351/report.md，原文 2844B sha256 f594d80ab99c985de1be9a619c91de9e9d742700e059d2bcefab930fa20b999b）
- task-1351/rewritten/test_auth_809_spec.mjs.b64（7409B；保留副本 fleet-ws task-1351/rewritten/test_auth_809_spec.mjs + relay task-1351/rewritten/test_auth_809_spec.mjs，原文 5556B sha256 41f89c4719be91d9022d397bb073c8588541ccb34fa0d5346f8d4858c50e3f75）
- task-1351/rewritten/test_console_position_ui_spec.mjs.b64（6361B；保留副本 fleet-ws task-1351/rewritten/test_console_position_ui_spec.mjs + relay task-1351/rewritten/test_console_position_ui_spec.mjs，原文 4768B sha256 6fe73c13caa829f96e6ff0c24bd0c4fd209ba2ad63d412c331c3e78131dc8dec）
- task-1351/run.log.b64（701B；保留副本 fleet-ws task-1351/run.log + relay task-1351/run.log，原文 523B sha256 abfae7fc807bbdd89dee5269823bd598023f0193cb1a2a6af7b5213ce243511a）
- task-1352/report.md.b64（12641B；保留副本 fleet-ws task-1352/report.md + relay task-1352/report.md，原文 9480B sha256 7239e3c44f822501c3bfe6c0ce2bd0c39f16471568f09764662e257639f24134）
- task-1353/report.md.b64（10144B；保留副本 fleet-ws task-1353/report.md + relay task-1353/report.md，原文 7608B sha256 491cadc159dfb9e46ab6d04a10bf83cec50923c1fafa25654ac2503faa3a0636）
- task-1354/report.md.b64（12752B；保留副本 fleet-ws task-1354/report.md + relay task-1354/report.md，原文 9564B sha256 7504505205f0a185536de8c3837d70b44c7ad7093eb79f396f337d3abf3fea91）
- task-1355/report.md.b64（1833B；保留副本 fleet-ws task-1355/report.md + relay task-1355/report.md，原文 1374B sha256 fd3d72ed228afb7a871eb50752acb08444975b9d80080297b2feebdefd352b21）
- task-1356/report.md.b64（3521B；保留副本 fleet-ws task-1356/report.md + relay task-1356/report.md，原文 2640B sha256 d58b01dfaa8ad924c1df31756adad46cc737d1343948629424f7dad0e1076e37）

## 编码纪律自查
- 新接口鉴权：不适用；删除走既有中转工具，密钥不进报告。
- 异常不崩：逐件核 sha 后删，失败/跳过逐件记，不整类盲删。
- 状态文件原子写：不适用。同类调用点：候选统一口径
  （task≤1360 的 .b64 且双路原文在位）。
- 测试负面/边界：禁删名单与近批任务排除，补删至达标。
- 真源/基线 sha：每件保留副本 sha 见清单。交付
  task-1376/report.md 原文+.b64 双路读回核 sha 一致。
