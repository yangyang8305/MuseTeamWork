# #1427 共享区配额清理第八轮实删（目标 ≤1500、上限 90 件）

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。口径：只删已 done 任务 task≤1422 的
.b64 副本，逐件核保留副本（fleet-ws 原文优先、否则中转
原文）sha 与 .b64 解码一致后才删，不一致跳过；禁删
一切原文、smoke-*、tests/、shots 类 fleet 原文缺失件
（本轮候选直接排除 shots/screenshots）、在途/未批准
任务文件、task>1422，零触碰。背景转述：10:51 JST 总管
实查 relayFiles 1580/2000（asof 转述），#1418 删后 1564。
未改现网、未部署、未动主人账号、未改控制台 UI。

## 对账
- 删前三口径：中转清单 2026-12-15T11:02:10+09:00 JST
  1599 件；quota 2026-12-15T11:02:12+09:00 JST
  HTTP 200 []
  critical=0；/api/state relayFiles
  2026-12-15T11:02:13+09:00 JST HTTP 200
  {"total": 1599, "totalBytes": 58976183}。
- 实删成功 48 件（≤90 上限），失败 0 件
  ；核验跳过
  2 件：[["task-1172/console-overview-after-1600x900.png.b64", "no retained orig with matching sha"], ["task-1177/measure-1177-slim.json.b64", "no retained orig with matching sha"]]。
- 删后三口径：中转清单 2026-12-15T11:04:13+09:00 JST
  1551 件；quota 2026-12-15T11:04:15+09:00 JST
  HTTP 200 []
  critical=0；/api/state relayFiles
  2026-12-15T11:04:17+09:00 JST HTTP 200
  {"total": 1551, "totalBytes": 58546126}。
- 对账：删前 1599 - 实删 48 + 期间新增 +0
  = 1551，与删后 1551 一致
  （期间新增为本报告两版与并行交付）。
- 目标判定：删后 1551 件 未达 1500，明说：task≤1422 非 shots 候选已删尽（实删 48 件，未达 90 上限），剩余 .b64 为 shots 类 fleet 原文缺失件及 2 件核验跳过，按禁删口径不可删；
  1551/2000 = 77.5%，critical=0。

## 删除清单（逐件：路径/字节/保留副本/原文 sha）
- task-1397/run.log.b64（473B；保留副本 fleet-ws task-1397/run.log + relay task-1397/run.log，原文 354B sha256 cc56ba8174c7343c96fe8039b7e4d63cd3fd7abe9ab72f59ddc45e25dcc8aaab）
- task-1398/report.md.b64（47417B；保留副本 fleet-ws task-1398/report.md + relay task-1398/report.md，原文 35560B sha256 a76c294e4d1cc354ddca326f43b79272b8b403b5786debb9c0ac19b28f88154b）
- task-1399/report.md.b64（7820B；保留副本 fleet-ws task-1399/report.md + relay task-1399/report.md，原文 5864B sha256 2485d7306168a5dc95563db53d3609561d1990af9f69023cc450621c7f357cee）
- task-1400/report.md.b64（6720B；保留副本 fleet-ws task-1400/report.md + relay task-1400/report.md，原文 5039B sha256 7e050f8522c53aff999e10d27ca014b61b64066136cbf19b7e49f246f619fc0b）
- task-1400/功能说明书.md.b64（16756B；保留副本 fleet-ws task-1400/功能说明书.md + relay task-1400/功能说明书.md，原文 12566B sha256 0cf17901e9c37a80edef5c4e66cc32ad43f2c48020ebeaa9c7073e126423cf1a）
- task-1400/技术文档.md.b64（29248B；保留副本 fleet-ws task-1400/技术文档.md + relay task-1400/技术文档.md，原文 21935B sha256 669a98b8366b33f628422e16bdaee15f77fd613d01fb331e8d6ba0465c6f570a）
- task-1400/设计手册.md.b64（17524B；保留副本 fleet-ws task-1400/设计手册.md + relay task-1400/设计手册.md，原文 13141B sha256 29965c53e1fc2f4cb86b1a39838d09ac2bb5f3d39e202d80c65f5b35c23bbb09）
- task-1401/report.md.b64（1833B；保留副本 fleet-ws task-1401/report.md + relay task-1401/report.md，原文 1374B sha256 d757776c74deb3fc29e3fcee713ee2064a77af9b1772318969ccb91baf6c2c9d）
- task-1402/report.md.b64（4981B；保留副本 fleet-ws task-1402/report.md + relay task-1402/report.md，原文 3735B sha256 41d5782c776fedc36da5acfef2eb5fcdf450b5345f694983c1df6a16a01fcde1）
- task-1403/report.md.b64（1833B；保留副本 fleet-ws task-1403/report.md + relay task-1403/report.md，原文 1374B sha256 d3b3ce3c10beed07f145504e2d79d2e2d771b508c9b028634a87388e7bdb520b）
- task-1404/report.md.b64（3881B；保留副本 fleet-ws task-1404/report.md + relay task-1404/report.md，原文 2910B sha256 71e5273361d1e48f2e11b03b20a3a7d5a5705f18d9bbe71b7fb81cd66e91cd2c）
- task-1404/rewritten/test_console_scan_alerts_spec.mjs.b64（5613B；保留副本 fleet-ws task-1404/rewritten/test_console_scan_alerts_spec.mjs + relay task-1404/rewritten/test_console_scan_alerts_spec.mjs，原文 4207B sha256 5ce4f17b657476af109fa138e5a20b761eb3606f279e26b4a49bd92d01ca78b8）
- task-1404/rewritten/test_console_scrollbar_870_spec.mjs.b64（5117B；保留副本 fleet-ws task-1404/rewritten/test_console_scrollbar_870_spec.mjs + relay task-1404/rewritten/test_console_scrollbar_870_spec.mjs，原文 3837B sha256 0293ef4a003ff3993cc4c39c187022462f68985897d117a4a24b9353e2c10aa5）
- task-1404/run.log.b64（493B；保留副本 fleet-ws task-1404/run.log + relay task-1404/run.log，原文 368B sha256 08511c85506bc73b196b8d0bcdde71bc208dda76bb263e073883b7bcbf18c078）
- task-1405/report.md.b64（3349B；保留副本 fleet-ws task-1405/report.md + relay task-1405/report.md，原文 2511B sha256 cf2a116d87c478bdcf6a22957340cf6eae12d98256c79383f7abfd163cadc24b）
- task-1406/report.md.b64（9180B；保留副本 fleet-ws task-1406/report.md + relay task-1406/report.md，原文 6884B sha256 e64066ab56b386f4d7675f09858025c3e5e8a3346cb76489a14d126aeb1bf8da）
- task-1407/report.md.b64（8488B；保留副本 fleet-ws task-1407/report.md + relay task-1407/report.md，原文 6364B sha256 bfae3e5bbee5dc178d9680c46b9206fd959f3e20eb5028a49589952be405b97b）
- task-1408/report.md.b64（1833B；保留副本 fleet-ws task-1408/report.md + relay task-1408/report.md，原文 1374B sha256 7866beb496da8bad0008032781833f735357f65e151f564bb5c014786db0b9f3）
- task-1409/report.md.b64（3865B；保留副本 fleet-ws task-1409/report.md + relay task-1409/report.md，原文 2898B sha256 4ea39ac449a02866bbb5fab3a314258bae556ab63c1c41c5cf2df218b4934819）
- task-1409/rewritten/test_console_search_highlight_850_spec.mjs.b64（3993B；保留副本 fleet-ws task-1409/rewritten/test_console_search_highlight_850_spec.mjs + relay task-1409/rewritten/test_console_search_highlight_850_spec.mjs，原文 2994B sha256 594980c7745a7cf9deea4f22e71844bf0d314ea5874d32ec0f9d1b4c63c90f94）
- task-1409/rewritten/test_console_silence_get_readonly_788_spec.mjs.b64（8045B；保留副本 fleet-ws task-1409/rewritten/test_console_silence_get_readonly_788_spec.mjs + relay task-1409/rewritten/test_console_silence_get_readonly_788_spec.mjs，原文 6032B sha256 19b8e93adfeb441ac7e0c813b3e9627fec75428418ac971d7efcc9d258552bae）
- task-1409/run.log.b64（481B；保留副本 fleet-ws task-1409/run.log + relay task-1409/run.log，原文 360B sha256 f3d3e28919762ddf147ca35ada07584919670aa6c2407289cc0fee6ab892812a）
- task-1410/report.md.b64（31173B；保留副本 fleet-ws task-1410/report.md + relay task-1410/report.md，原文 23378B sha256 e0aeac44b04fec2bd5cc532f90c5722b58b88d1cc7a0f7478c68e734ec76b126）
- task-1411/report.md.b64（1833B；保留副本 fleet-ws task-1411/report.md + relay task-1411/report.md，原文 1374B sha256 1ebd9e707110f29fac8723d0d84dd17130f74cf950efce83bca98dc5fee13d2e）
- task-1412/report.md.b64（4073B；保留副本 fleet-ws task-1412/report.md + relay task-1412/report.md，原文 3054B sha256 755cb2c813b050128d8f7dbce3e15fe396a9dca82321184e9ba25d979b12496c）
- task-1412/rewritten/test_console_soul_spec.mjs.b64（7421B；保留副本 fleet-ws task-1412/rewritten/test_console_soul_spec.mjs + relay task-1412/rewritten/test_console_soul_spec.mjs，原文 5564B sha256 3777482fbab3d621f7d1bea1dcdde3ba0113005928b39486ef7ab5d1f3e79ede）
- task-1412/rewritten/test_console_spacing_scale_761_spec.mjs.b64（5661B；保留副本 fleet-ws task-1412/rewritten/test_console_spacing_scale_761_spec.mjs + relay task-1412/rewritten/test_console_spacing_scale_761_spec.mjs，原文 4244B sha256 30ff818ea2d25086aaa3378e336f93efc6646578041ffab68620e1a176457497）
- task-1412/run.log.b64（473B；保留副本 fleet-ws task-1412/run.log + relay task-1412/run.log，原文 353B sha256 928798b4deb3b0b3b72dd92bcfd51204027d541c299e2f315eb012bae465ba1a）
- task-1413/report.md.b64（3389B；保留副本 fleet-ws task-1413/report.md + relay task-1413/report.md，原文 2540B sha256 7eb4d4de8924478a87bfa0f321cf47f54625fd40b8a454788198657495ebd16a）
- task-1414/report.md.b64（9908B；保留副本 fleet-ws task-1414/report.md + relay task-1414/report.md，原文 7431B sha256 d32881a5191b1ab8d3d5812806b2d12bde01e99b8beea7f4e7e12817adf7c5a0）
- task-1415/report.md.b64（6556B；保留副本 fleet-ws task-1415/report.md + relay task-1415/report.md，原文 4917B sha256 349cd0acbb00561a1d4784bd51dae77ada2079f920603cc149bca198844d5673）
- task-1415/功能说明书.md.b64（17216B；保留副本 fleet-ws task-1415/功能说明书.md + relay task-1415/功能说明书.md，原文 12911B sha256 67d5a7a42757b1049532f9c2a1605c21110b3bd056619b4bc6d575290d444b3d）
- task-1415/技术文档.md.b64（30324B；保留副本 fleet-ws task-1415/技术文档.md + relay task-1415/技术文档.md，原文 22743B sha256 357beb4194a47a06aa18e6c0430aeb43f203b7692808737636bdd76bcb6e4584）
- task-1415/设计手册.md.b64（18168B；保留副本 fleet-ws task-1415/设计手册.md + relay task-1415/设计手册.md，原文 13625B sha256 f7a5005c0bb468a64031ccbcb48c03f5b9261e04b4b48aa5402806e07567c869）
- task-1416/report.md.b64（1845B；保留副本 fleet-ws task-1416/report.md + relay task-1416/report.md，原文 1383B sha256 5e9fb08008195b94d050fe24207e4625c20d56a86ec9d5d71958baf89b668912）
- task-1417/report.md.b64（5057B；保留副本 fleet-ws task-1417/report.md + relay task-1417/report.md，原文 3792B sha256 ea09a94d44bcfa50987f3cfcaa4df2f65ef7895351dbf3c744efefe021b26c73）
- task-1417/rewritten/test_console_state_delta_spec.mjs.b64（5265B；保留副本 fleet-ws task-1417/rewritten/test_console_state_delta_spec.mjs + relay task-1417/rewritten/test_console_state_delta_spec.mjs，原文 3947B sha256 2e126a5649d469ea6f980f7df0b214e4fe4e5323414f62dd88f9db8953650a74）
- task-1417/rewritten/test_console_state_relayfiles_spec.mjs.b64（6633B；保留副本 fleet-ws task-1417/rewritten/test_console_state_relayfiles_spec.mjs + relay task-1417/rewritten/test_console_state_relayfiles_spec.mjs，原文 4973B sha256 9fa8da6b4e3027c52677fa512733f313e23b8f1b41cef5fb61014dd8d63ad935）
- task-1417/run.log.b64（521B；保留副本 fleet-ws task-1417/run.log + relay task-1417/run.log，原文 388B sha256 dc4c92d891ccd40ea12c4c79770eb04f9461441698f162eb61dfbeb863d1eb63）
- task-1418/report.md.b64（30181B；保留副本 fleet-ws task-1418/report.md + relay task-1418/report.md，原文 22633B sha256 366975c897663a4c3bd669fc013a8c11d0cb4c02e5d6efb77e3d76560bd691d2）
- task-1419/report.md.b64（9116B；保留副本 fleet-ws task-1419/report.md + relay task-1419/report.md，原文 6835B sha256 9e26064da956af7d40ef94436ac92f1b327607d9cc488c508a7e4220761daceb）
- task-1420/report-supplement.md.b64（6396B；保留副本 fleet-ws task-1420/report-supplement.md + relay task-1420/report-supplement.md，原文 4796B sha256 e2112311f66f244cd4478a8bf989ae931045c23ed7e6ccae46fe86ed2ae6c6d2）
- task-1420/report.md.b64（11764B；保留副本 fleet-ws task-1420/report.md + relay task-1420/report.md，原文 8822B sha256 825a5d0e38698ee0031aef37eb6e2b6fb47223aea9cce8a6ebbd3f305fb053c9）
- task-1421/report.md.b64（1845B；保留副本 fleet-ws task-1421/report.md + relay task-1421/report.md，原文 1383B sha256 22f8ec96ecc0a501e626b12f87d35eec20c90152930f5e18a9b1ac9fdc4e8975）
- task-1422/report.md.b64（6229B；保留副本 fleet-ws task-1422/report.md + relay task-1422/report.md，原文 4671B sha256 df7925e2035b69cf34f4e778bde15340bdada592b713c7bbfa03c2ae349bee4d）
- task-1422/rewritten/test_console_state_slim_spec.mjs.b64（11121B；保留副本 fleet-ws task-1422/rewritten/test_console_state_slim_spec.mjs + relay task-1422/rewritten/test_console_state_slim_spec.mjs，原文 8339B sha256 63ceea6d73eba55caff396f913a469a730a7a961f1ba031b4173f12ddae25146）
- task-1422/rewritten/test_console_table_rows_864_spec.mjs.b64（8361B；保留副本 fleet-ws task-1422/rewritten/test_console_table_rows_864_spec.mjs + relay task-1422/rewritten/test_console_table_rows_864_spec.mjs，原文 6270B sha256 f827e14a5768eebf4e230497556ed447300b06f08a5c057a3f1951685c8112e8）
- task-1422/run.log.b64（585B；保留副本 fleet-ws task-1422/run.log + relay task-1422/run.log，原文 438B sha256 4608a1263c0ee1271e347e3bf499482e7897c53e55c0bb71bc2df7c5e1cf4bef）

## 编码纪律交付前自查
- 新接口鉴权：不适用；删除走既有中转工具，密钥不进报告。
- 异常不崩：逐件核 sha 后删，失败/跳过逐件记，不整类盲删。
- 状态文件原子写：不适用。同类调用点：候选统一口径
  （task≤1422 非 shots .b64 且保留副本 sha 一致）。
- 测试负面/边界：禁删名单零触碰，上限 90 与目标 ≤1500 双控，
  未达目标明说。
- 真源/基线 sha：每件保留副本 sha 见清单。交付
  task-1427/report.md 原文+.b64 双路读回核 sha 一致。
