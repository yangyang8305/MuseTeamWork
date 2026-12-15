# #1397 伪测试重写第二十七批：review_bulk 与 review_owner_decision_ui

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1392 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_review_bulk.mjs（B+C 类 12，17222B，
sha256 8688e9c20d44f2f677f2ba49088b229040021e316fc56fb646e587c5ee4dd0ab）与
tests/test_console_review_owner_decision_ui.mjs（B+C 类 12，
18647B，sha256 b97430e3c20866df23b775803d3d0e7033075fc46e2bab53737b6ef34c24ba1c）。原件自中转 tests/ 取回，
字节与 inventory 一致。被测现行 console 真源本地镜像
526787B sha256 d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf，重写缺省
../console/console.html。原测试未删未改，未改现网、
未部署、密钥不进报告。
队列其后下两件：test_console_scan_alerts.mjs（C 类 6）、
test_console_scrollbar_870.mjs（B 类 6）。

## 逐件伪在哪（实跑见 run.log）
- review_bulk：绑历史 server-review-bulk/server-v46
  基线逐字节 diff 与固定任务号/精确错误文案；原件
  缺 stub_ports 等历史布局 exit 1。
- review_owner_decision_ui：绑历史
  console-owner-decision.html/v47 基线高度对比与
  CDP 精确计数；原件缺 stub_ports exit 1。

## 重写（rewritten/，缺省 ../console/console.html）
- test_console_review_bulk_spec.mjs（6248B，sha256
  03546a0b765f3b2136ce4afdd9bdeb6d7c396099ed3a3eb3987e3fd7f273ae8f）6 项：勾选/全选只作用可见页计数同步、
  未勾选与驳回无原因不提交、ids 升序透传成功清
  除失败保留、未返回按失败与原因去空白、接口报
  错保留勾选、驳回框启停。
- test_console_review_owner_decision_ui_spec.mjs（6272B，
  sha256 e98faad6b8319ae4dee27a5f2817fd40ffddeda5a9f13664a17af2ab01ff4708）6 项：字段 camel/dash/缺失兼容、
  打开原因框清空禁用聚焦、空原因不提交、填原因
  POST 透传关框刷新、行渲染转义与决定按钮、计数
  待审/待放行/待主人决定分开。

## 实测与变异（run.log，354B，sha256 cc56ba8174c7343c96fe8039b7e4d63cd3fd7abe9ab72f59ddc45e25dcc8aaab）
原件两件均 exit 1。重写 6+6=12 全过。变异：批量
成功判定取反 → 2 红；待主人决定空原因守卫关闭
→ 1 红；恢复 12/12 全过。

## 未搬运（明说）
- review_bulk 服务端去重/审计/写回超时/diff 范围
  未搬运，只测现行 console 批量提交规格。
- owner_decision CDP 页面高度与 v47 基线对比未
  搬运，只测标记/渲染/计数逻辑规格。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只用桩 DOM/桩 fetch，无真实密钥。
- 异常不崩：空勾选、空原因、接口报错、字段缺失负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1397/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
