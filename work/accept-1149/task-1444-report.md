# #1444 用量预测 critical 误报根因排查（只读）

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。只读排查：未改现网、未部署、未重启、
未改告警静默清单、未动主人账号、未删文件，密钥不进报告。

用量自报（2026-12-15 11:33 JST查）：本周已用 25%；额外池已用 0%，剩余 1 B；重置时间 2026-12-21 00:46 JST。

## 现查证据（2026-12-15 11:33 JST）
- GET /api/usage/forecast HTTP 200：chovy current 67
  ratePerHour 0.77 forecast 100 hoursToReset 123.3
  willHit95 true；worker-01 current 14 rate 0.38
  forecast 63.7 hoursToReset 131.6 willHit95 false；
  worker-02 current 25 rate 0.88 forecast 100
  hoursToReset 133.2 willHit95 true。
- GET /api/state usage.members：chovy 67% asof 11:14、
  worker-01 14% asof 11:27、worker-02 25% asof 11:27，
  三人台账均新鲜（<1 小时），非旧点污染。

## 代码基线与常量登记
共享区最新整文件 server-v131（task-1210/server-v131.mjs，
457869B，sha256 9c1a4fb400cb0e628e834fe83e884483e7bdcbda3eb65c9cce913a51820f8a31）；
副本落后现网（现网已含 6ccf292 用量口径改动，成员侧无
部署件原文），但现网 forecast 输出与 v131 逻辑复算逐项
一致（下），预测逻辑未见差异。常量（v131 行号）：
- :2064 USAGE_FORECAST_WINDOW_MS=24h，注释依据：与
  #814 增速口径一致。场景依据部分成立（一天窗口看
  近期速度），但未写明为何 24h 而非 12/48h。
- :2065 USAGE_FORECAST_WARN_PCT=80、:2066
  USAGE_FORECAST_STOP_PCT=95，注释依据：与告警/停派线
  同口径（usage.json alert_at_pct/pause_at_pct 可覆盖）。
  依据成立。
- 无预测时域上限常量、无 critical 处置窗口常量：
  forecast=current+rate*hoursToReset，封顶 100，
  willHit95=forecast>=95，不看 hoursToReset 多大、
  current 多低。这是误报根源（设定值缺失）。

## 复算（台账 history 真实点，窗口=最新点前 24h）
- chovy：最早点 2026-12-14T19:38+09:00 55%，最新点
  2026-12-15T11:14+09:00 67%，span 15.60h，delta 12，
  rate 0.769/h。forecast=67+0.769*123.3=161.8→封顶
  100。触 95 只需 rate>0.227/h，实测 3.4 倍。
- worker-02：最早点 2026-12-14T19:37+09:00 11%，
  最新点 2026-12-15T11:28:40+09:00 25%，span 15.86h，
  delta 14，rate 0.883/h。forecast=25+0.883*133.2=
  142.6→封顶 100。触 95 只需 rate>0.526/h。
- worker-01：8%→14%，span 15.96h，rate 0.376/h，
  forecast 63.7，未触线（对照组，算术一致）。
逐项排除：窗口取点无误（span 约 15.6-16h，非极短
样本）；跳变率无单点污染（delta 为两日真实累积）；
重置时刻解析正确（hoursToReset 与 reset 文本手算
一致）；样本不足不成立（每人窗口内多点）；旧点污染
不成立（asof 新鲜）。算术无 bug。

## 判定：误报（critical 分级误报，非算术错误）
根因：把约 16 小时窗口测得的时钟增速线性外推
123-133 小时（窗口跨度的约 8 倍）到重置日，且
willHit95 不设时域/当前值门槛。周周期第 2 天只要
日均涨幅超过约 13 个百分点（rate>0.53/h）就必然
forecast 封顶 100 报 critical，与当前 25% 是否危险
无关；critical 在此失去处置含义（主人/总管看到
critical 却无可执行动作，只能等或静默，久之真
critical 被淹没）。chovy 67% 增速确实偏高、值得
warning 提示降速，但距重置 5.1 天报 critical 过早。

## 最小修正方案（不擅自改代码，供总管定版）
新增 USAGE_FORECAST_CRITICAL_HORIZON_H=48 与判定：
willHit95 仅当 forecast>=95 且（hoursToReset<=48
或 current>=80）时为 true；否则降为 willHit80/
warning 提示。设定值场景依据：
- 量变化速度：实测增速 0.38-0.88 点/h，48h 内最多
  涨约 18-42 点，48h 窗口足以覆盖从 80 预警线冲到
  95 停派线的全过程（15 点/0.88≈17h）。
- 谁读它做什么决定：critical 触发主人/总管立即处置
  （停派、改派、降速）；距重置 >48h 时处置手段只有
  观察与降速，属 warning 语义。
- 定错代价：定太小（如 12h）真冲线时预警太晚，
  可能来不及改派；定太大（如 120h）即现状，
  critical 泛滥被静默。48h 为两日处置提前量。
附带建议：forecast 判定补 stale 检查（current 的
asof 超 1 小时不预测触线，与新口径一致）；窗口
24h 保留但注释补场景依据。

## 复现测试
tests/test_console_usage_forecast_horizon_1444.mjs
4132B sha256 9aee3b5b75aefe7e1b9081aa6e537dac65ff5c8f85c24b643dc7981d60b891ae：规格 5 项（chovy/
worker-02 实测形态不报 willHit95、真风险 24h 内
90% 报、增速 0 不报、历史不足不预测）。对 v131
旧逻辑实跑 3/5，红 2 项即两条误报（run.log 353B
sha256 17b75c3a935e121fa197b756c943464c21a8c46616ca831e4d87ac5f60b9f633）；按上方案改后应 5/5（本轮未改
代码，未验绿，明说）。

## 编码纪律交付前自查
- 新接口鉴权：不适用，只读 GET 与本地复算。
- 异常不崩：历史不足、增速 0 负面用例实跑；
  reset 解析桩只认测试格式已注明。
- 状态文件原子写：不适用（不写状态文件）。
  同类调用点：forecast 接口与 alerts 触线判定共用
  computeUsageForecast（v131:3547），改一处两处受益；
  常量逐项登记并核依据，缺失的时域常量已点名。
- 测试负面/边界/变异：旧逻辑先红 2 项；未改代码
  故无恢复转绿，方案落地后须复跑本测试转绿。
- 真源/基线 sha：v131 基线与落后现网已明说，
  现网输出复算一致。交付 task-1444/report.md、
  run.log、tests/ 复现测试，原文+.b64 双路读回
  核 sha 一致。
