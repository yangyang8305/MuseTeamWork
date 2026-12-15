# #1426 伪测试重写第三十三批：task_card_durations 与 task_copy_ref_957

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1422 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_task_card_durations.mjs（B+C 类 11，24935B，
sha256 1eea1ab5b634def5f4d1af56f1cbadf55d83cebe197b4cfdfc0fa18810206786，与 inventory 24935 一致）与
tests/test_console_task_copy_ref_957.mjs（B 类 4，4561B，
sha256 36998ae045b625804a6e4ea88f9a1514bbc887f8bd9c0b13176a36dc0bd9f928，与 inventory 4561 一致）。
前端 console 真源仍 console-v191（共享区清单无更高版；
解码 526787B sha256 d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf）。两件均为前端规格，
未用服务端文件。重写缺省路径指向仓库真实布局
../console/console.html。原测试未删未改，未改现网、
未部署、未动主人账号、未改控制台 UI、密钥不进报告。
队列其后下两件：test_console_task_review_live.mjs
（C 类 0）、test_console_template_manual_usage_gate.mjs
（B+C 类 12）。

## 逐件伪在哪（实跑见 run.log）
- task_card_durations：绑 console-ui-702.html.b64 与
  console-v79.html 历史文件名、task-dur 精确计数 5、
  逆向还原与 v79 逐字节一致、CDP 固定视口高度
  1350；vm 沙箱依赖清单写死。缺省原件 exit 1；
  对 v191 实跑 9 项 2 过/6 红/1 跳——6 红皆因沙箱
  缺 timeHtml/boardNarrativeText 等新依赖桩
  （jst 已改走 timeHtml，此为核实），与耗时规格
  本身无关；CDP 项与内联 JS 项通过。
- task_copy_ref_957：对 v191 原件 18/18 全过，但
  4 处源码文本断言绑死精确串/令牌名 --ok-ink/
  属性次序，函数截取用正则换行右括号，改名调序
  即假红；且未测 assignee 回退 claimedBy 与
  msg/box 缺失负面。缺省路径为真实布局。

## 重写（rewritten/，缺省 ../console/console.html）
- test_console_task_card_durations_spec.mjs（8675B，sha256
  7627728cc0236dd621e91d22644c27a4e1cb80fb938183c392cb5e3016389f14）6 项：fmtDur 秒/分/小时/天进位与向下
  取整手算、secs null/0/59/60 边界、详情已完成
  字段优先于时间戳、缺字段时间戳推算与缺失/负
  时长显示—、进行中执行随现在走与排队中执行—、
  看板已完成同口径两段与内联 JS 可编译。期望
  手算不抄实现输出，无关依赖桩掉。
- test_console_task_copy_ref_957_spec.mjs（7648B，sha256
  eb0ff36fcd0b11e85e3c43f0b889a5cf807fc2bd3849b7a80425b49a49a4587d）6 项：引用格式原值不翻译与 0/空标题
  边界、assignee 回退 claimedBy 再回退空与特殊
  字符原样、剪贴板成功逐字写入、被拒回退聚焦
  选中、不可用与元素缺失不崩不丢、DOM/CSS
  不变量（.btn/aria-live/readonly hidden/换行
  收缩/令牌色不散写十六进制，按级联取最后声明）。

## 实测与变异（run.log，599B，sha256 04c55202cd53509cc85e5698e81f4c3f0213fec0b11d7149d381bcc8602264e9）
原件 durations 缺省 exit 1、对 v191 2 过/6 红/1 跳；
copy_ref 对 v191 18/18 exit 0。重写 6+6=12 全过。
变异：secs 阈值 60→61 → 1 红；去掉 claimedBy
回退 → 1 红；恢复 12/12 全过。

## 未搬运（明说）
- durations CDP 真实浏览器视口/高度/390 溢出、
  v79 逆向还原逐字节、task-dur 精确计数未搬运；
  只测耗时两段规格与看板/详情行为。
- copy_ref 精确文案串（成功提示逐字）、--ok-ink
  令牌名、属性次序未搬运，只测提示存在/手动
  复制语义与令牌色不变量。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只抽纯函数/闭包+桩，无真实
  密钥，测试只用 FAKE 桩数据。
- 异常不崩：缺时间戳、负时长、剪贴板被拒/不可用、
  msg/box 缺失负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列
  与 inventory 字节/sha 核对，console 版本查共享
  区清单，缺省路径核为真实布局。
- 测试负面/边界/变异：见上，变异各一处变红、恢复
  转绿，期望值手算/不变量，不抄实现输出。
- 真源/基线 sha：见取件依据。交付 task-1426/
  report.md、run.log、rewritten/ 两件原文+.b64
  双路（中转+fleet-ws 同路径），读回核字节/sha 一致。
