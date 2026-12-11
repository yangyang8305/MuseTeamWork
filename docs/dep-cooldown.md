# 依赖更新冷却期清单

对象：依赖更新冷却期（均衡迭代清单安全与权限类，2026-12-11
考察轮新增，来源 Uptime Kuma 2.5.0——npm 新版等 14 天才采用，
防供应链投毒在曝光窗口内被装进生产）。

## 现行依赖盘点结果（2026-12-11）

结论：**零第三方依赖**。仓库现行代码只用 Node 内置模块、
仓内相对导入与 Python 标准库，没有需要登记版本/冷却的
第三方包。随附清单 `deps-902.json` 的 `dependencies` 为空，
与盘点一致。

证据（查了什么、没查到什么）：

- 依赖清单文件：fleet-ws 共享工作区根目录 535 项及
  `scripts/`、`docs/`、`tests/` 三个子目录清单，中转共享区
  文件清单 1740 项，逐名核对
  `package.json` / `package-lock.json` / `yarn.lock` /
  `pnpm-lock.yaml` / `requirements*.txt` / `pyproject.toml` /
  `Pipfile` / `Pipfile.lock` / `poetry.lock` / `setup.py` /
  `Gemfile` / `go.mod` / `Cargo.toml` / `composer.json`：
  全部不存在。
- import 语句：取代表性现行源码逐行看导入——
  `server-v111.mjs` 仅 `node:http`、`node:fs`、`node:os`、
  `node:path`、`node:crypto`、`node:zlib`、
  `node:child_process`、`node:url` 与相对导入
  `./server-usage-nudge-writeback.mjs`；
  `fleet-ws-v99.mjs` 仅 `node:http`、`node:fs`、`node:path`、
  `node:crypto`；`run_tests.py` 仅标准库
  （`argparse`、`glob`、`json`、`os`、`re`、`shutil`、
  `subprocess`、`sys`、`tempfile`、`base64`、
  `concurrent.futures`、`datetime`）。
- 总管初查「仓库根无 package.json/requirements/pyproject」
  与本次复核一致，且全仓清单与导入面复核后结论不变。

注意：本机/运行环境自带工具（如 Node、Python 本身）不在
本清单范围；本清单管的是仓库代码引入的第三方包。

## 冷却规则

- 候选新版发布**未满 14 天**：只记清单，不升级；核查脚本
  判「待冷却」并给出可采用日期（发布日 + 14 天）。
- 满 14 天：判「可采用」，可按正常评审升级。
- 日期以 **Asia/Tokyo 自然日**为准：发布时间带时区时先换算
  到 Asia/Tokyo 再取日期；「今天」默认 Asia/Tokyo 当天。
  恰满 14 天（今天 − 发布日 = 14）即算满。
- 发布时间查不到/没登记：判「未知」，**不默认放行**，
  先补发布时间再判定。

## 安全例外口径

- 安全修复可免冷却立即采用，判「例外可采用」，但**必须**
  在清单里带 CVE 号（`CVE-YYYY-NNNN`）或 GHSA 号
  （`GHSA-xxxx-xxxx-xxxx`），并在升级记录里注明。
- 声称安全修复却缺号或号格式不对：判「例外缺依据」，
  按阻断处理，补齐号再议。
- 例外只免冷却，不免评审与测试。

## 升级前操作步骤

1. 在依赖清单 JSON 里登记/更新该项：名称、当前版本、
   候选新版本、候选发布时间（查 registry 发布时间填入；
   脚本不连网、不自己抓）、是否安全修复及 CVE/GHSA 号。
2. 跑核查：`python3 dep_cooldown_check.py <清单.json>`
   （脚本放仓库根；测试可 `--today YYYY-MM-DD` 注入日期）。
3. 看退出码：0 = 全部可采用/例外可采用（含空清单）；
   1 = 有待冷却/例外缺依据/未知，逐项看输出处理；
   2 = 参数或清单格式错误，先修清单。
4. 退出码 0 后再走正常升级评审；升级后把清单的当前版本
   更新为新版本，候选字段清空或换下一候选。

## 将来引入依赖时如何登记

- 引入第一个第三方包时，同批提交：依赖清单文件本身
  （如 `package.json`/`requirements.txt`）、本目录清单
  JSON 中新增该项（名称/版本/来源文件写进本文件盘点表），
  并跑一次核查脚本把输出附在评审里。
- 盘点表格式（有依赖后按此填）：

  | 名称 | 当前版本 | 来源文件 | 候选版本 | 候选发布时间 | 判定 |
  | --- | --- | --- | --- | --- | --- |
  | （现无） | — | — | — | — | — |
