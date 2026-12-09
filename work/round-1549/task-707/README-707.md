# 任务 #707：现网 CDP 冒烟脚本进全套常跑

## 交付

- `tests/probe_console_live.py`（13158 字节，sha256 `7cea6b17…dae2c19`）
- `console_height_check.py`（26806 字节，sha256 `1bab9fc1…e404b414`）——探针复用的仓库根依赖（浏览器发现、转发代理、CDP 驱动）
- `tests/fixtures/stub_short.html`（2542 字节，sha256 `196dfd86…e9f7d38`）、`tests/fixtures/stub_tall.html`（2543 字节，sha256 `72a8f7bb…14e12ea7`）——本地桩页夹具
- `README-tests.md`（171367 字节，sha256 `782e5eb2…14f8c`）——仓库 tests/README.md 副本，已在功能点清单表里加一行接入常跑（run_tests.py 三行与 README 清单二选一，选了后者）
- 基线：共享区 `probe-v80-live.py.b64`（5781 字节，解码后 sha256 `632781e2…`，与任务所给一致）

截图只存本地 `work/probe-console-live/`，不入库、不上传。

## 跑法（仓库根目录）

```sh
python3 tests/probe_console_live.py
python3 tests/probe_console_live.py --viewports 1600x900,390x844
python3 tests/probe_console_live.py --url http://127.0.0.1:8000/tests/fixtures/stub_tall.html
```

只用标准库；经组网代理访问现网控制台；退出码 0 = PASS、1 = FAIL（有超限页）、2 = 无法执行（无浏览器、首页非 200、导航被拦等，并说明原因）。

## 高度上限口径（重要）

上限只在基准视口 **1600x900** 判定：总览 ≤1080、其余 ≤1350，与 `console_height_check.py` 同一口径；基线探针 `probe-v80-live.py` 也只在 1600x900 判高度，390 只查横向溢出。其余视口只报告高度、留截图，横向溢出记为注意、不判 FAIL。

原因：控制台是满视口应用壳，`scrollHeight` 恒等于视口高。初版脚本曾对四视口都判上限，实测逢跑必 FAIL（390 下总览 2805、2560 下各页 1440、3840 下各页 2160），已改只在 1600x900 判。

## 现网验证（2026-12-09 15:26 JST，现网控制台 v80，`http://100.126.115.63:8380`）

首页状态码 **200**，结果 **PASS**（退出 0）。

1600x900（判上限）：十页均为 scrollHeight=900，全过——总览 900（限 1080）、告警/审计/看板/评审/收件箱/项目/产出/工作区/用量均为 900（限 1350）。

其余视口只报告：390x844 总览 2805、告警 844、审计 3839、看板 9915、评审 3217、收件箱 6345、项目 844、产出 13662、工作区 23219、用量 3919（移动端堆叠，不判上限；无横向溢出）；2560x1440 各页均为 1440；3840x2160 各页均为 2160。

截图（`work/probe-console-live/`，不入库）：

- `overview-1600x900.png`（180452 字节）
- `overview-390x844.png`（73688 字节）
- `overview-2560x1440.png`（374356 字节）
- `overview-3840x2160.png`（398158 字节）

## 超限判 FAIL 验证（本地桩页，未动现网）

本地起 `python3 -m http.server 8000` 供桩页：

- 高页：`--url http://127.0.0.1:8000/tests/fixtures/stub_tall.html --viewports 1600x900` → 总览 scrollHeight=2000>1080，**FAIL，退出 1**；其余九页均为 900。
- 矮页：`--url http://127.0.0.1:8000/tests/fixtures/stub_short.html --viewports 1600x900` → 十页均为 900，**PASS，退出 0**。

控制台本体未改动。
