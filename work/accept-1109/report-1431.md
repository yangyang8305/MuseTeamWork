# #1431 伪测试重写第三十四批：task_review_live 与 template_manual_usage_gate

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1426 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_task_review_live.mjs（C 类 0，14649B，
sha256 4befc75bbb939b635f7945a843f270164f2c4d0c75dadc80865d18904789f048，与 inventory 14649 一致）与
tests/test_console_template_manual_usage_gate.mjs（B+C 类 12，
25501B，sha256 d5da7f529882fbe9ca47b51acec497d5d031f87e3465f53f7d6e53db547b2fe0，
与 inventory 25501 一致）。服务端真源取共享区最新整文件
server-v131（task-1210/server-v131.mjs，457869B，
sha256 9c1a4fb400cb0e628e834fe83e884483e7bdcbda3eb65c9cce913a51820f8a31；共享区清单无更高版整文件，
仅有 v132 diff patch，未用）。两件均为服务端规格，
未用前端文件。重写缺省路径指向仓库真实布局
../console/server.mjs。原测试未删未改，未改现网、
未部署、未动主人账号、未改控制台 UI、密钥不进报告。
队列其后下两件：test_console_theme_light_373.mjs
（C 类 2）、test_console_thread_stale.mjs（C 类 0）。

## 逐件伪在哪（实跑见 run.log）
- task_review_live：C 类 0 本身行为断言不伪，但绑
  server-v75.mjs 历史文件名（6 处）且整文件复制进
  临时目录导入——现行服务端有同级模块导入
  server-usage-nudge-writeback.mjs，复制即崩。
  缺省原件 exit 1（缺 ../server-v75.mjs）；指向
  v131 仍 exit 1（临时目录缺同级模块）。
- template_manual_usage_gate：绑
  server-template-manual-usage-gate.mjs 与 v58 基线
  diff 范围（源码行级范围断言，12 处 B+C）、
  stub_ports 布局；期望停在旧口径 81%/alert_at_pct
  80（alert_at_pct 出现 8 处），而 #558 已改
  pause_at_pct 缺省 95——照旧期望跑现行服务端
  必假红。缺省原件 exit 1（缺 ./stub_ports.mjs）。

## 重写（rewritten/，缺省 ../console/server.mjs）
- test_console_task_review_live_spec.mjs（8217B，sha256
  f3c201a3ac0ae6d7d2af8a3ac6a33bf19acfa999eafbebd2d1e7d0e9fd1d77d4）6 项：journal 新+实时
  done 轨迹与 claim/work 耗时手算（120s/300s）、
  快照 queued 实时 done 评审过审只写一条留言、
  实时全失败回落快照拒审不写留言、排队/不存在/
  非法 decision/驳回无理由负面、journal 不新
  不调中转只读快照、部分失败分级（文件表失败
  仍实时、sync 失败整体回落、journal 坏行只拖
  messages）。抽现行函数+FAKE 桩，期望手算。
- test_console_template_manual_usage_gate_spec.mjs（5039B，
  sha256 39aacfea3adc1433af06817a4b60b811f26e4fac1ca6c7dcf6582cc2bc29d59f）6 项：缺省
  停派线 95 恰等于拒/94 放行/100 拒、自定义
  pause_at_pct 与旧 alert_at_pct 81% 不再拦
  （#558 回归）、usage 缺失/坏 JSON/形状不对
  fail-open 记日志、无记录/非数字/坏行不拦、
  过期行不拦新鲜超线拦、pause_at_pct 非法回
  缺省 95。期望来自规格，不抄实现输出。

## 实测与变异（run.log，584B，sha256 755bd2e609b7432351aa30ea4904ce71b860649a20572e6b336385cb2ea51fe5）
原件两件缺省均 exit 1，review 指向 v131 仍 exit 1
（原因见上）。重写 6+6=12 全过。变异：
journalIsNewer 的 > 翻 < → 3 红；用量守门
>= pauseAt 翻 > → 3 红；恢复 12/12 全过。

## 未搬运（明说）
- review_live HTTP 层（GET /api/task、POST
  /api/review 状态码）未搬运，只测轨迹/评审
  核心函数与实时回落分级。
- template 模板 409/手动 400 handler 区分、
  停派/静默/console/桩号既有拒绝、自动改派
  排除、v58 diff 范围未搬运；只测共用守门
  核心判定。isUsageStale 用规格桩（asof 超
  24 小时过期），未抽同级模块真实现。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只抽纯函数/闭包+桩，无真实
  密钥，测试只用 FAKE 桩数据。
- 异常不崩：实时全失败/sync 失败、journal 坏行、
  usage 缺失/坏 JSON/形状不对、非法评审负面实跑。
- 状态文件原子写：不适用（不写状态文件；桩文件
  在临时目录）。同类调用点：取件按队列与
  inventory 字节/sha 核对，服务端版本查共享区
  清单，缺省路径核为真实布局，旧 alert 口径
  全文搜过（8 处）确认已改线。
- 测试负面/边界/变异：见上，变异各一处变红、
  恢复转绿，期望值手算/规格，不抄实现输出。
- 真源/基线 sha：见取件依据。交付 task-1431/
  report.md、run.log、rewritten/ 两件原文+.b64
  双路（中转+fleet-ws 同路径），读回核字节/sha 一致。
