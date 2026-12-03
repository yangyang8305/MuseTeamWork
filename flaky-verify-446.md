# 定位 verify 全套偶发断言失败（任务 #447，原 #446 改派）

## 结论先行

- **复现次数：0。** 本轮共跑 5 遍全量（见下）+ 8 个文件逐个单跑，均未复现
  「expected 70 / actual undefined」断言失败。
- **未修代码。** 未复现即无确切缺陷可修；不凭猜测改测试或服务端。
- **候选文件与行号（静态定位到嫌疑处，但未获复现实证）：**
  - `test_385_backend_api-385.mjs:87`——夹具 `USAGE.history` 第二条
    `{ member: "worker-02", asof: "2026-12-01T10:00:00.000Z", week_pct: 70 }`；
    相关断言为 C9（第 410–415 行，`/api/usage/history` 原样返回，只断言
    长度 2 与成员顺序，不直接断言 70）。
  - `test_console_v36_backend.mjs:115`——夹具 `stubUsage.history` 第一条
    `{ member: "worker-02", asof: iso(NOW - 24*3600e3), week_pct: 70 }`；
    相关断言为「usage/history 返回用量历史」（第 557–563 行，只断言长度 2
    与成员均为 worker-02）与「ws 列根目录」（第 710–711 行，断言
    `usage.week_pct` 为 75 与 history 长度 2）。
  - 全库检索：含字面 `70` 的断言期望值**不存在**；含 `week_pct: 70` 的
    只有以上两处夹具；没有任何测试以 70 为期望值做 `assert.equal` /
    `deepEqual`。因此「expected 70」只能来自夹具值经变量传入的比较，
    或总管对报错的转述。

## 复现工作（跑法、次数、并行度）

执行机：本机 worker-02；Node v24.22.1；`node --test` 默认文件级并行
（并发度 = CPU 数），文件内用例顺序执行。

- 套件 A（tests36 8 文件，v36 时代基线 `server.mjs.dec` /
  `console-v36.html.dec`，即总管 13:49 轮所用基线时代）：
  - 全量 3 遍：`node --test test_*.mjs`，每遍 96 个测试。
    第 1 遍 93 通过 / 3 失败；第 2 遍 94 / 2；第 3 遍 95 / 1。
  - 单文件逐个 8/8：385 api 26/26、385 unit 26/26、385 frontend unit
    39/39、v36 frontend unit（自定义框架 97 项）通过、v36 backend
    （自定义框架 146 项）通过、v36 browser 通过、v36 system 失败
    （见下）、385 interaction 单跑通过。
- 套件 B（共享区全部 72 个 `test_*.mjs` 平铺 + 各文件所需服务端基线，
  含 tests36 与 tests/、根目录、任务子目录的测试文件）：
  - 全量 2 遍：每遍 424 个测试。第 1 遍 365 通过 / 59 失败；
    第 2 遍 366 通过 / 58 失败；两次失败的文件集合完全相同，
    唯一差别是 `test_385_frontend_interaction` 第 1 遍失败、第 2 遍通过
    （favicon 时序，见失败分类第 1 条）。
- 合计：5 遍全量 + 8 个单文件运行；「expected 70 / actual undefined」
  出现 0 次。

## 失败分类（本轮实际出现的失败，无一是 70 相关）

1. `test_385_frontend_interaction`（真浏览器测现网控制台）：全量第 1、2
   遍失败，第 3 遍与单跑通过。失败原因为现网控制台请求
   `/favicon.ico` 404 被记为一条 log error（`verdict: FAIL`），以及
   overview 页签文本长度 44 的检查；属时序/现网漂移敏感，非 70 失败。
2. `test_console_v36_system`：4 次全失败。S0 检查现网 HTML sha256 与
   本地 `console-v36.html` 不一致（现网 `39d4e449…` vs 本地
   `a270d23f…`）后 BLOCKED。现网控制台已演进到 v47/v48，v36 基线已过期，
   属环境漂移，非 70 失败。
3. 套件 B 的 59 项失败：多为版本漂移——测试文件按自身时代的服务端基线
   编写，平铺后个别文件拿到的服务端文件版本不匹配（如
   `test_console_usage_spike_refix` 遇到 `{"error":"no route"}` 404），
   以及 6 个共享区缺失的旧基线文件（`console-v29/v30/v32-baseline.html`、
   `server-soul-guard.mjs`、`server-template-alias.mjs`、
   `server-v30-baseline.mjs`）。其中出现的 `actual: undefined` 均为
   usage-spike 指纹类断言（期望指纹字符串或 `true`），与 70 无关。
4. 对照实验：把 `server.mjs.dec` 换成 v48 服务端后，385 api 确定性失败
   3 项（C1、C18、C21，如 `expected 'nested.txt' / actual
   'dir/sub/nested.txt'`）。总管 13:49 轮后两次复跑为 408/408 全过，
   故其当时用的不是 v48 服务端；本报告的复现跑法以 v36 基线为准。

## 已排查的偶发机制（均未证实）

- **固定端口冲突**：`test_console_v36_backend` 用固定端口 8391/8392；
  全库检索无其他文件共用该端口；bus/fleet-ws 端口均为随机或 `listen(0)`。
  385 系列端口全随机（21000–32999 段），碰撞概率可忽略。
- **并行文件间共享状态**：各文件用独立临时目录、独立假中转/假 fleet-ws、
  独立服务端子进程；除 v36 backend 固定端口外无共享点；v36 backend
  的 146 项自定义用例在文件内顺序跑。
- **采样时序**：385 api 的 C3 断言 `uptime24h` 为 1，依赖 C1 先调
  `/api/state` 完成采样；文件内用例顺序执行，该依赖稳定。
  `memberUptime` 的 0.7（10 采 7 在岗）测试直接写 heartbeat 日志文件，
  不依赖定时器。
- **history 改写**：v36 与 v48 服务端的 `/api/usage/history` 均原样返回
  `usage.json` 的 history，不做过滤与改写；`usage.json` 在测试期间
  无后台改写（自动改派定时在测试里被关到 1 小时）。
- **周边界**：C6 的「本周」口径用 ISO 周；2026-12-03 为周四，无午夜/
  跨周边界因素；U10–U12 的 ISO 周断言对固定日期是确定性的。

## 408 计数说明（与总管数字的差异）

- 本地重建的 tests36 8 文件套件：`node --test` 计 96。
- 共享区 72 个测试文件全库实跑：计 424（第 1 遍）。
- 两者均不等于总管的 408。424 − 408 = 16，恰为
  `test_console_ws_versions.mjs` 的 16 项，但无证据表明总管套件
  排除了该文件；更可能的是总管 verify/ 目录构成与本地重建不完全
  一致（文件增减或版本不同）。本报告如实记录该差异，不强行凑数。
  如总管能提供 verify/ 的文件清单，可按清单精确复跑。

## 建议（给总管）

1. 下次复跑若再出现，请保留首跑完整输出（失败用例名 + 断言 diff），
   只凭「expected 70 / actual undefined」无法定位到行。
2. 可用 `--test-concurrency=1` 对照跑一遍：若串行必过、并行偶发，
   即为文件间干扰；若串行也偶发，则为文件内时序问题。
3. `test_console_v36_system` 的 S0 与 `test_385_frontend_interaction`
   的 favicon 检查已因现网演进而失真，建议更新基线或放宽后再纳入全套。

## 工作文件（本机，不上传）

- `~/workspace/muse-fleet/work-447/`：`verify/`（8 文件套件 + v36 基线）、
  `verify2/`（72 文件全库 + 各服务端基线）、`corpus/`（72 个测试文件原文）、
  日志 `run1-full.log`、`run2-full.log`、`run3-full.log`、
  `run-corpus1.log`、`run-corpus2.log`、`single-*.log`。
- 复现基线：`server.mjs.dec` = work-384 的 v36 服务端（93786 字节，
  sha256 `932965015aebd51de438076ea3e06fdf5c71836f9add4622bf4a2b3e5f9909a5`）；
  `console-v36.html.dec`（135565 字节，sha256
  `a270d23f2ceee3c993784833a51e93fbf30142ea66dc18957739380f994b5ef7`）。
