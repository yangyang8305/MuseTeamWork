# 交付清单证据槽审计 deliveries_audit.py

只读审计 deliveries/ 下 .md/.txt/.json 交付清单，每件检查五槽：任务号、状态、测试数字、截图/文件路径、提交哈希（文件 sha256 不冒充提交哈希）。

用法：`python3 deliveries_audit.py [目录] [--format json] [--json-out PATH]`
退出码：0 全部齐全；1 有缺槽/空/格式坏；2 目录不存在或无清单。
2026-12-12 首跑真实目录：146 件，齐全 9，缺槽 137（多为缺提交哈希槽）。
