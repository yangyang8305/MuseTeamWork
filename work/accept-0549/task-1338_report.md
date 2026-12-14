# #1338 交付文档 #1336 矛盾修订三件报告

修订时刻：2026-12-15 05:54 JST 前后（worker-01）。
依据 #1336 终核对报告（6914B，sha256
287d50a1738e984efe58c17f35b8e9eb723723ea6a665d7cfd1d0cdd8663d6f9，
已批准）三处矛盾逐项修订。动手前已读共享区
coding-discipline.md.b64 执行卡（.b64 14788B，sha256
f1a53ae18da6cdc28322a19558d3ed9cdc4f76086a3fbec206ee41c2969925b3；
解码 11090B，sha256
90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。
未改现网、未删共享区文件、未动主人账号；报告与三件无密钥真值，
只提变量名。配额示例时点值保留 asof 标注未动；部署件身份口径、
未回填项标注均未改。

## 基线核对（动手前 sha256sum 实测，与任务单一致）

- 功能说明书.md 11199B sha256 1c856e35958ddadd408b427d87debc83447f3d294bcb8ddfd32be4bfef19067e
- 设计手册.md 11493B sha256 d0cb13ba461c7ceaf4c8b4e1cd653ee6c035b9d66e759b816f4e7810999d5172
- 技术文档.md 19199B sha256 d0eeab40d9f65cb9605ceaa74eb034a685cebb88efe2edc9619d5b847bafc197

## 逐处修订（改前→改后原文）

### 1. 技术文档故障排查「终端无独立开关」残留旧口径

改前：
「- 写接口 401：查 X-Console-Token 与现网 CONSOLE_WRITE_AUTH，
  勿按镜像 service 的 shadow 猜；终端无独立开关。」

改后：
「- 写接口 401：查 X-Console-Token 与现网 CONSOLE_WRITE_AUTH，
  勿按镜像 service 的 shadow 猜；终端开关读
  TERMINAL_ENABLED（显式 1/true/on/yes 且写鉴权 on
  才启用，未显式设置即关），CONSOLE_TERMINAL_ENABLED
  代码不读、不生效。」

与技术文档配置节注意段及功能说明书 §10 统一。

### 2. 技术文档 env 计数 18 漏 TERMINAL_ENABLED

- 标题改前：「## 配置项（代码实际读取的 env，18 个）」
  改后：「## 配置项（代码实际读取的 env，19 个）」
- 清单改前结尾：「AUTO_REASSIGN_INTERVAL_MS。」
  改后结尾：「AUTO_REASSIGN_INTERVAL_MS、TERMINAL_ENABLED（终端开关，
  显式 1/true/on/yes 且写鉴权 on 才启用，未显式设置即关；
  现网实际值未核实）。」
- 默认值表新增一行：
  「| TERMINAL_ENABLED | 关（未显式设置即关；显式 1/true/on/yes 且写鉴权 on 才启用；现网实际值未核实） | 否 |」
  默认值按代码判定写，未显式设置即关；现网实际值未核实，
  明标未核实、不预写。
- 同节连带计数改前：「FLEET_WS_PORT 不在上表 18 个 console 代码读取清单内；」
  改后：「FLEET_WS_PORT 不在上表 19 个 console 代码读取清单内；」
- 复查：默认值表逐行数 19 行，与标题/清单计数一致。

### 3. 设计手册部署节 env 清单补注

改前：「CONSOLE_TERMINAL_ENABLED=0、」
改后：「CONSOLE_TERMINAL_ENABLED=0（代码不读、不生效，
  终端开关是 TERMINAL_ENABLED）、」

### 功能说明书

本轮三项矛盾均不在功能说明书，其 §10 口径为统一目标，
故原文不变，字节/sha 与基线相同（见交付件）。

## 改后复查

- grep 三件：「终端无独立开关」无残留；「18 个」无残留。
- TERMINAL_ENABLED 在三件中口径一致：显式 1/true/on/yes
  且写鉴权 on 才启用、未显式设置即关；
  CONSOLE_TERMINAL_ENABLED 代码不读、不生效。
- 密钥扫描：三件与本报告查令牌/密钥赋值形态，无真值命中；
  64 位十六进制仅文件 sha256；env 只列名与基线已回填的
  非令牌实际值。

## 交付件（原文+.b64 双路，task-1338/ 中转与 fleet-ws 同路径）

- 功能说明书.md 11199B sha256 1c856e35958ddadd408b427d87debc83447f3d294bcb8ddfd32be4bfef19067e
- 设计手册.md 11561B sha256 ff58532bde1bca597b27a6514731a3cf5d26ca71a857d8d0300bb5a58d5749cd
- 技术文档.md 19619B sha256 e3312eb5474d0322de9ca537127e4cccaf87646448a2fb482903a3beb474643c
- report.md 本件（字节/sha 见回报消息）

每件 .b64 为单行 base64，解码后与原文同字节同 sha；
双路读回核字节/sha 一致后回报。

## 编码纪律自查

- 先读执行卡再动手；只改三件文档文本，未改现网/代码，
  未删文件、未动主人账号（纪律一.7、六.5）。
- 基线先核 sha 再改（六.1/六.3）；每处精确匹配一次才落盘；
  改一处口径全三件搜同类对齐，改后 grep 证明旧口径
  无残留（三.2/八.11）。
- 先查后说：依据 #1336 报告与任务单；TERMINAL_ENABLED
  现网实际值查不到，明标未核实不预写（纪律九、八.15）。
- 计数逐行手数复核：默认值表 19 行与标题一致（三.4）。
- 密钥不进文档，扫描无真值命中（纪律一.7）。
- 交付原文+.b64 双路读回核 sha（六.4/六.5）。
