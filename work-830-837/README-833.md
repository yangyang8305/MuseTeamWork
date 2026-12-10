# 任务 #833：密钥文件 600 权限清单核查

## 交付

- `key_perms_check.py` — 可复用核查脚本：`python3 key_perms_check.py <路径...>`，检查给定路径下全部凭证类文件（名册见脚本 docstring），输出 JSON（每项：路径/期望/实际/通过与否），有不通过时退出码 1；不读取、不打印任何令牌明文。
- `tests/test_key_perms_check_833.py` — 新测试 13 项（600 通过、644 失败、目录 700 通过、目录 755 失败、缺失文件报错、名册外文件跳过、JSON 结构、token 文件识别、pem 识别、id_ 文件识别、无明文泄漏、递归查找、空参数用法错误），独立复跑全过。
- `key-perms-report-833.md` — 核查报告：仓库整树 37 项凭证文件逐项结论（通过 5 项、不通过 32 项，全部为 660），异常项附修复命令。

## 核查结果摘要

工作区根三个凭证文件（bus-key.txt、worker-token.txt、fleet-ws-token.txt）均为 600；仓库快照与历史工作目录里的 32 个凭证文件副本均为 660，需 `chmod 600` 收紧（修复命令见报告；本任务未改动任何文件权限）。

## 复跑

```sh
python3 -m unittest discover -s tests -v   # 在 task-833/ 下，13 项全过
python3 key_perms_check.py ~/workspace/muse-fleet  # 修复后应为 37 通过、0 不通过、退出码 0
```
