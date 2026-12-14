# #1370 守门用量真源加固

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。候选件基于 task-1237 版 fleet_send.py
（119543B，sha256 4d55c8f2789a52e28b51f3e88d439255443772d40070d9b0f12ed967ecd7db41，现网 fetch+本地回落逻辑
所在版；中转根 fleet_send.py 为旧小版无 fetch，未作基线，
明说）。未改现网、未部署，候选待总管验收合入。

## 加固内容（只动 usage_guard，新增 _parse_usage_asof）
1. latest 按 asof 取最大、不按列表序：旧值排在后面不得
   覆盖新值（#1369 回显 week_pct=80 旧值情形）；asof
   带时区按原时区、无时区按 JST、带自由文本后缀可解析，
   解析不到不覆盖已有可解析记录。
2. 回落本地 console/usage.json 时 info 带
   source=local-fallback 与 file_mtime（UTC ISO）；现网
   路径 info 带 source=live。查无成员/文件不可读的
   warning info 同样带 source（本地时带 mtime）。
3. 本地数据超 24 小时（以成员 asof 计、解析不到以文件
   mtime 计）不拦派、只告警：info stale=true + warning；
   恰 24 小时不算超、新鲜本地数据到线仍拦。现网数据
   不受此条影响。
now 可注入供单测，生产调用签名兼容（新增可选参数）。

## 单测与变异（run.log，752B，sha256 42393828baae7c24ef0021416313324518d9084ba47992b0ae6ecb673a5183f4）
tests/test_usage_guard_1370.py（4847B，sha256
e05ba7d18d60bf0be54ed80c323129a5db7d6dfeb053bfb9327c967cfed53f5e）注入假来源 4 项全过：asof 最大（含 80 旧值
在后、新值到线仍拦）、回落 source/mtime、本地超 24h
只告警（含恰 24h 边界）、asof 解析负面。
变异：latest 改回列表序 → 1 红且复现 week_pct=80 旧值；
恢复 4/4 全过。候选 fleet_send.py 122083B，sha256
520d3dad89598764a4c9608e3d51c785ff6036c5ed9600baa58626b6611e86e6，py_compile 通过。

## 编码纪律自查
- 新接口鉴权：不适用；单测注入假来源、无真实密钥，
  抽取函数执行不读凭证文件。
- 异常不崩：fetch 失败回落、文件不可读、asof 解析不到
  均有路径与负面测试。
- 状态文件原子写：不适用（只读守门，不写状态）。
- 同类调用点：usage_guard 各返回路径统一带 source；
  只动守门一处，不动其他四道守门。
- 测试负面/边界/变异：见上，变异复现事故值后变红。
- 真源/基线 sha：见首段。交付 task-1370/ fleet_send.py、
  tests/test_usage_guard_1370.py、run.log、report.md
  原文+.b64 双路读回核 sha 一致。
