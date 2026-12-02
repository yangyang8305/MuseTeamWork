# 控制台前端 v36 重写说明（2026-12-02）

新文件：`console-v36.html`（135,565 字节）。未覆盖 `console.html`，未部署，未动 A7A，未提交 git。

## 版式结构

- 外壳按设计规范重做：左侧导航栏 232px（顶部产品名、中部 11 个导航项、底部连接状态与中转序号摘要），右侧 56px 顶栏（当前页标题、中转 seq、更新时间、刷新按钮），内容区独立滚动、宽度全幅不限宽。
- 样式只写一套：一份 `<style>`，全部颜色走 `--bg / --surface-1 / --surface-2 / --border / --text-1..3 / --accent / --ok / --warn / --bad` 令牌（浅色雾蓝灰 B），无版本追加补丁块，无旧版类名残留。类名语义化：`side-nav / nav-item / panel / kpi-card / member-card / task-card / review-card / template-card / output-card / data-table / kv-table` 等。
- 高密度取向：字号不随屏放大；宽屏多出来的宽度给并排区块和更多列（总览 7:5 两列、告警 8:4 两列、看板 8:4 两列、用量 2 列网格、成员卡 auto-fill 网格、产出 auto-fill 网格、KPI 六个一行，1600 以下降为 3 列、手机 2 列）。

## 每页的密度与空态处理（针对双审查的病清单）

1. **不用内部小滚动框截列表**：旧版的 `.scrollbox` + `max-height`（成员墙 360px、告警 58%、行内 calc 定高）全部取消。列表在页面流里自然展开，由内容区整体滚动；真正长的列表用分页或增量显示：收件箱 50 条/页（原有窗口逻辑保留）、待审 15 条/页（原有）、产出库每批 60 个带「显示更多」、动态列表取最近 60/80 条（与旧版条数一致）。全文件只剩两处 max-height：待审缩略图 140px、抽屉里 `<pre>` 60vh，都不是列表截断。
2. **告警页不溢出**：当前告警与告警历史改成真正的 `<table class="data-table">`（类型、成员、级别、任务、次数、首次、最后、清除/已持续，共 8 列），容器 `.table-scroll` 只允许表格自身横向滚动，行不再被卡片下沿切掉；汇总（总数、按类型条形、按成员）放右侧栏靠上，不再被静默列表顶到底部。
3. **数据少的页面不撑高**：没有任何 `flex:1` 撑满高度或 100vh 定高区块（唯一的 100vh 是外壳本身）。页面高度由内容决定；用量页右下不再留空——动态区与曲线区改为整行宽面板并排进 2 列网格；工作区未选文件时预览区有说明文字，不是空白盒子。
4. **390 宽导航**：小于 768px 时左侧栏收起为顶部横向滚动条，11 个标签全部可横滑到达，不再只显示前 5 个；顶栏的 seq 信息在手机上隐藏以保标题和刷新按钮。
5. **英文标识不断行**：表格的标识列（成员名、文件名、action、trigger 等）用 `td.ident / td.nowrap`（`white-space:nowrap` + 等宽数字），配合表格容器横向滚动，窄屏也不断词。
6. **看板空列不占高**：三列 `align-items:start`，空列只剩标题加一行「空」，不拉满高度。
7. **项目页空态**：未选项目时显示引导文案（说明选项目后会出现什么，并给出产出库/工作区入口），与旧版的孤零零一个破折号不同；产出库为空、工作区空目录同样有说明文案。

其他：KPI 数字统一正文色，只有异常卡（成员未全在岗、待审非零）用警戒色边框与标签，不再多色数字；状态一律徽标「浅底＋深同色字＋文字」；成员详情改为两列块网格（档案、头像、SOUL、在岗统计、浏览器、任务、消息、用量曲线），不再一长条竖摞。

## 保留的接口调用

接口集合与旧版逐项比对一致（脚本比对：旧版独有 0 个、新版独有 0 个），服务端未改：

- GET：`/api/state`、`/api/inbox`（含 since/limit 窗口翻页）、`/api/task?id=`、`/api/tasks?agent=&q=`、`/api/review`、`/api/alerts`、`/api/alerts/history`、`/api/alerts/silence`、`/api/audit`（含 `?limit=50` 兜底）、`/api/auto-reassign`、`/api/diagnosis`、`/api/member?name=`、`/api/profiles`、`/api/soul?name=`、`/api/templates`、`/api/projects`、`/api/project?name=`、`/api/outputs?kind=`、`/api/usage/history`、`/api/report?week=&format=`、`/api/ws?dir=`、`/api/ws/search?q=`、`/api/ws/usage`、`/api/ws/versions?path=`、`/api/ws/version?path=&name=`、`/api/ws/file?path=`。
- POST：`/api/review`、`/api/alerts/silence`、`/api/auto-reassign/toggle`、`/api/tasks/:id/reassign`、`/api/member/dispatch-pause`、`/api/profiles`、`/api/soul`、`/api/soul/dispatch`、`/api/avatar`、`/api/templates`、`/api/templates/:id/dispatch`（含 vars 占位符填值）、`/api/ws/upload`、`/api/ws/cleanup`。
- DELETE：`/api/alerts/silence?...`、`/api/templates/:id`。

交互全部保留：派活（模板派发含职位筛选、preselect、停派/离线标注、占位符缺值拦截）、改派抽屉、暂停/恢复派活、评审过审/驳回（驳回必填原因）、SOUL 编辑与一键下发、档案编辑（职位含自定义）、头像上传、工作区上传/搜索/版本取回/清理、告警静默建删、自动改派开关、报表导出（看板与用量各一份）、收件箱分页/定位/已读（localStorage 口径不变）、看板成员与关键词筛选、项目与产出预览、诊断快照抽屉、10 秒自动刷新。

## 自查结果

- JS 语法：抽出内嵌脚本用 `node --check` 检查，通过（删一行死代码后复查仍通过）。
- HTML 解析：Python `html.parser` 全文解析，无未闭合/错位标签。
- id 完整性：脚本里 122 处 `$('…')` 引用全部有定义（静态 HTML 或 JS 模板动态生成），无缺失；静态 id 无重复。
- 函数完整性：初始化与 refresh 调用的函数无未定义；旧版函数仅 `diagListHtml` 被内联进 `renderDiagnosis`、`fmtTs` 改为箭头常量，其余全部保留或等价改名（新增 `alertRowHtml / renderOutputs / renderOvAlerts` 三个辅助函数）。
- 未做：没有在真实服务端上跑过页面（按任务要求不部署、不碰 A7A），渲染效果与真实数据下的视觉验收要等部署后逐页截图核对，这一步留给总管。

## 未决问题

- 顶栏标题与左侧品牌在手机端只保留标题（品牌区隐藏），如需手机上也显示产品名要再定。
- 产出库增量显示（60/批）是新版自加的行为，旧版是一次全量渲染；若主人更想一次看全，可改回全量。
- 用量页「最近动态」与总览「最近动态」共用同一份 events 数据（与旧版一致，旧版同样两处都渲染）。
