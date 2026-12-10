# 任务 #835：fleet_send 与 fleet_state 的 mcp 非 JSON 结果处理

## 问题

中转写操作落地、响应丢失时结果文本非 JSON（如空响应、错误文本），
`fleet_send.py` 与 `fleet_state.py` 的 `mcp()` 直接 `json.loads` 抛原始
`JSONDecodeError`，调用方无法区分是未执行还是已执行但响应丢了。
`fleet_file.py` 的同款已在 #525 修掉，这两处未同步修。

## 改动

两处 `mcp()` 统一按 #525 口径处理（只改 `mcp()` 与新增
`RelayResponseError`，成功路径行为不变）：

- 空响应 → `RelayResponseError(kind="empty_response")`
- 信封损坏/非 JSON 文本 → `kind="malformed_response"`
- 信封内结果文本非 JSON → `kind="non_json_result"`
- 中转 `isError` 信封 → `kind="relay_error"`
- 超时/断连（响应丢失，写操作可能已落地）→ `kind="transport_error"`，
  信息注明 outcome unknown，不再抛裸 `URLError`/超时异常
- 结构化错误：异常带 `.tool`（调用名）、`.kind`（情形）、`.raw`
  （原始响应前 200 字）；`fleet_send.py` 的 `mcp()` 另把写死的
  `timeout=30` 改为用传入的 `timeout` 参数（默认仍 30）

## 测试

- 新测试 `tests/test_mcp_non_json_835.py`：9 项（每项覆盖两模块：
  空响应、错误文本、超时丢失、socket 超时、非 JSON 结果、isError 信封、
  raw 截断 200 字、成功路径、显式 timeout 透传），独立复跑全过，
  全程本地桩、不碰真实中转。
- 既有套件：`test_fleet_send*.py` 122 项中 120 过；另 2 项失败为基线
  已有漂移（旧 arg-guard 测试期望的用法行不含 `--high-risk`/`--baseline`，
  未改动的 #830 原版 fleet_send.py 同样 2 项失败，与本次改动无关）；
  `test_fleet_state*.py` 7 项全过。
- `python3 -m py_compile fleet_send.py fleet_state.py` 通过。

## 复跑

```sh
python3 -m unittest discover -s tests -v   # 在 task-835/ 下，9 项全过
python3 -m py_compile fleet_send.py fleet_state.py
```
