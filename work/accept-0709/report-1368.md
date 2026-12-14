# #1368 自检 timer 09:00 前基线快照（只读）

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。只读：未改现网、未部署、未手动触发
timer/service、未删文件、不动主人账号、密钥不进报告。
抓取时刻 2026-12-15T07:00:26+09:00 JST，经控制台
/api/ws/file?path=<固定文件> 现抓（系统自检五项以现网
v191 五行字段为准：dep/boot/probe/archive/suite；越权
尝试为事件行非生成器产出，不在本基线内）。

## 五项基线（产出时刻/新鲜度/状态原值）
- 旧文件清理核查 dep（dep-cooldown-latest.json）：HTTP 200，111B，sha256 c7aa1fa8703e30cf84725a19d85e13da102ac8bc9da1f38f73e4dd3cb2a58c7f；产出时刻原值 checkedAt=2026-12-14T19:52:48.480752Z（JST 2026-12-15T04:52:48+09:00），抓取时 age 2.13 小时（未超 24 小时过期线）；状态原值 {"pendingCooldown": 0, "adoptable": 0, "exceptionMissingBasis": 0}
- 开机自检 boot（boot-tunnel-latest.json）：HTTP 200，125B，sha256 c24caab317e783b5d2682ab00bedd3231526e801c50ba3afb6a1c3dab80dda66；产出时刻原值 at=2026-12-14T16:52:19+00:00（JST 2026-12-15T01:52:19+09:00），抓取时 age 5.13 小时（未超 24 小时过期线）；状态原值 {"result": "PASS", "summary": "tunnel.py: ok;askpass.sh: ok;ssh: skipped;ensure_tunnel: PASS"}
- 探针 probe（probe-summary.json）：HTTP 200，344B，sha256 9d8fa13d7f24ce2ccb74a330eece36e147bef76613d543281fede05562424cbd；产出时刻原值 generatedAt=2026-12-14T21:52:07.901298+00:00（JST 2026-12-15T06:52:07+09:00），抓取时 age 0.14 小时（未超 24 小时过期线）；状态原值 {"windowHours": 24, "services": {"ghostbus": {"count": 38, "p95Ms": 378.6, "jitterMs": 119.6, "insufficient": false}, "fleet-ws": {"count": 38, "p95Ms": 439.2, "jitterMs": 179.7, "insufficient": false}, "fleet-console": {"count": 38, "p95Ms": 379.8, "jitterMs": 128.8, "insufficient": false}}}
- 归档触发判定 archive（archive-trigger-latest.json）：HTTP 200，389B，sha256 6b47a894341ff60cbd127b3d4e554a8575bddf06906f94349912a858c91ba5ec；产出时刻原值 at=2026-12-15T04:52:48+09:00（JST 2026-12-15T04:52:48+09:00），抓取时 age 2.13 小时（未超 24 小时过期线）；状态原值 {"required_consecutive": 3, "mode": "live", "decision": "insufficient-history", "reason": "last 1 entries, consecutive warn-or-above 1/3", "consecutive_warn_or_above": 1, "latest_level": "warn", "tasks": 1292, "tasks_detail": {"queued": 2, "claimed": 5, "done": 1183, "cancelled": 102, "total": 1292}, "seq": 14435, "history_entries": 1, "bad_lines": 0}
- 测试耗时趋势 suite（suite-duration-trend-latest.json）：HTTP 200，1161B，sha256 57771e47f1de5387ca9345a91e1f3b0523c48dc8470098cd071e1235b66cca5d；产出时刻原值 generatedAt=2026-12-14T19:52:48.528003Z（JST 2026-12-15T04:52:48+09:00），抓取时 age 2.13 小时（未超 24 小时过期线）；状态原值 {"window": 20, "suites": [{"suite": "node-verify", "latest": 25.318, "median": 26.046, "pct": -2.795054902864156, "diff": -0.727999999999998, "prior_samples": 20, "total_samples": 201, "verdict": "ok"}, {"suite": "probe-console-live", "latest": 48.535, "median": 50.92, "pct": -4.68381775333858, "diff": -2.385000000000005, "prior_samples": 20, "total_samples": 147, "verdict": "ok"}, {"suite": "python", "latest": 124.297, "median": 129.986, "pct": -4.376625175018843, "diff": -5.688999999999993, "prior_samples": 20, "total_samples": 222, "verdict": "ok"}, {"suite": "tests-stubs", "latest": 262.80

## probe 两件对照基线（来源：控制台 /api/ws/file 现抓）
- probe-summary.json：HTTP 200，344B，sha256 9d8fa13d7f24ce2ccb74a330eece36e147bef76613d543281fede05562424cbd，
  generatedAt=2026-12-14T21:52:07.901298+00:00，
  三服务 count 均为 38。
- probe-history.jsonl：HTTP 200，370B，sha256 cd73a301950ef547a75ff25445423ad60c010f7c7f7b8de1ab99974656468810，
  4 行，末行 at 2026-12-14T18:44:41.230381Z。
注意（实测事实，供 09:00 判读防误判）：probe-summary 的
generatedAt 带 +00:00、count 持续递增（#1327 时 34、现
38），
是 round_check 单写路在约 20 分钟一轮推进，故其 sha 在
09:00 前后本就会变，不能单以 sha 不变判 daily 是否写
probe；应看 generatedAt 格式/推进节奏是否仍为该路。
probe-history.jsonl 则应保持 370B/sha 不变，变化即
有 daily 或其他写者追加，判单写路破防。

## 09:00 后验收清单（2026-12-15 09:00 JST daily 后）
1. dep/archive/suite 三项：产出时刻应推进到 09:00 JST
   触发之后（对照上列基线时刻）；未推进判 daily 未跑
   或中途失败。boot 为开机自检产出，不要求随 daily 推进。
2. probe-history.jsonl：字节/sha 应与基线一致；
   probe-summary.json：只应见 round_check 路推进
   （+00:00 格式、count 递增），若出现 Z 后缀格式或
   与 09:00 整点对齐的改写，疑 daily 未跳过 probe。
3. timer last/next：主机侧查 fleet-selfcheck.timer，
   last 应为 2026-12-15 09:00 JST 前后、next 滚到
   2026-12-16 09:00 JST，service Result=success；
   本机无 A7A 主机直读，此项查不到、明说，需总管侧核，
   不以产出推进代替 service 成功。
4. 控制台自检五行数据时间与上述产出一致、无假绿过期
   标注矛盾。

## 编码纪律自查
- 新接口鉴权：不适用，只读现抓，无密钥真值。
- 异常不崩：五项逐项 HTTP/字节/sha/时刻齐记。
- 状态文件原子写：不适用（只读，未触发任何 unit）。
- 同类调用点：五项+probe 两件同法现抓，来源注明。
- 测试负面/边界：验收清单含未推进、history 变化、
  summary 格式异常三种失败判读；查不到的 timer 主机
  状态明说不臆测。
- 真源/基线 sha：见上。交付 task-1368/report.md 原文
  +.b64 双路读回核 sha 一致。
