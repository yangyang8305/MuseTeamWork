# 审计日志敏感值扫描（audit_sensitive_scan.py）

扫描已落盘的审计/日志类文本文件（JSON、JSONL、纯文本）里疑似凭证值，
输出脱敏报告。与共享区写入时的密钥扫描告警（#714）分工不同：本脚本
管已落盘文件，可对历史审计文件做事后排查。纯 Python 标准库，零依赖。

## 用法

```
audit_sensitive_scan.py [--json] <文件...>
```

## 识别类别

| 类别 | 规则 |
|---|---|
| `key-value` | 键值对形式的 `token`/`key`/`password`/`secret` 后跟非空值；含复合键名（`api_key`、`access_token`、`client_secret`、`apiKey` 等下划线/连字符/驼峰形式）与 JSON 形 `"token": "value"`；或 `Bearer <value>` |
| `hex-long` | 长十六进制串（>=32 位）；即使标注为 sha256 上下文（如 `sha256=<64位>`）也报，人工再判 |
| `jwt` | JWT 形：三段 base64url、点号分隔、每段 >=8 字符 |
| `private-key` | 私钥头标记 `-----BEGIN ... PRIVATE KEY-----` |

- 已脱敏值不报：`***`（及全星号）、`[redacted]`、`<redacted>`、
  空值、`null`。
- 同一处命中只报一次：重叠时更具体的类别优先
  （`private-key` > `jwt` > `key-value` > `hex-long`），
  如 `token=<64位hex>` 只报 `key-value`，`Bearer <jwt>` 只报 `jwt`。
- 非敏感键名不误报：键名须以敏感词为独立成分，`monkey=...` 不报。

## 报告格式

报告只含文件、行号、类别、命中值长度、命中值 sha256 前 8 位；
绝不打印命中值本身或其任何片段（长度与指纹足够定位与去重）。

文本形（每命中一行）：

```
<file>:<line>: <category> length=<n> sha256=<前8位>
```

无命中时打印 `no findings (N file(s) scanned)`。

`--json` 输出机器可读汇总：`files`（入参文件列表）、`findings`
数组（每项 `file`/`line`/`category`/`length`/`sha256_prefix`）、
`counts`（按类别计数，四类齐全）、`total`、`errors`
（读不了的文件及原因）。

## 退出码

| 码 | 含义 |
|---|---|
| 0 | 无命中 |
| 10 | 有命中 |
| 1 | 文件缺失/读不了（其余文件照常扫描并报告；优先于 10） |
| 2 | 参数错（无文件、未知选项） |

## 注意

- 本脚本只读入参文件；扫描真实审计文件时，回报只带计数与指纹，
  不要把文件内容带进回报。
- `hex-long` 对 sha256 摘要等合法长十六进制也会报，属有意保守：
  审计内容里出现长十六进制串值得人工确认来源。
