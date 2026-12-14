# #1309 伪测试重写下一批：empty_state_963 与 dispatch_pause

时刻：2026-12-14T18:41Z。动手前已读共享区 coding-discipline.md
执行卡（.b64 解码 11090B，sha256
90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2），
含第四章测试与第七章怎么写测试。

## 取件依据

#1267 B 类优先队列（src_asserts 降序）逐项核对已重写跳过名单：
#1272（accent_scope_861/diagnosis_ui/428）、#1276
（385/channels_ui_712）、#1282（button_states_858/
channel_threads_ui）、#1290（410/usage_spike）、#1294
（changelog_930/gate_release_ui）、#1297（fix_batch1_936/
topic_check_ui_730）、#1301 两件（overview_avatar/test_408）、
#1305 两件（trash_admin_hint_855/probe_summary_972）全部跳过；
队列中其后下两件未重写者为：
tests/test_console_empty_state_963.mjs（src_asserts 22）、
tests/test_console_dispatch_pause.mjs（src_asserts 21）。原件自
fleet-ws 镜像 vm-workspace/muse-fleet/tests/ 取回：empty_state
4724B sha256
dcc89c044561596ae50e5ac1c55812094030a504da3f96fddc7d8ed468c4fab4；
dispatch_pause 24688B sha256
d86aeb9aa69b09a9d6be81219477c8c77e80b98cf37c8e5db765768080777f86。
被测现网 v191（console-v191.html.b64 解码）526787B sha256
d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf。
原测试文件未删未改，未改现网、未部署。

## 逐件伪在哪（对 v191 实跑，见 run.log）

- empty_state_963：对 v191 实跑 16 过 0 红 exit 0——绿不等于
  不伪：除实跑模板 4 项外，其余逐字断言各页调用文案、钉死
  看板三列调用恰 6 处、逐字断言 CSS 声明与旧类名消失，文案/
  处数/声明换序演进即红，与 #963 规格无关，属变更探测器。
- dispatch_pause：对 v191 根本跑不起来，exit 1
  （ERR_MODULE_NOT_FOUND stub_ports.mjs；且写死 #363 历史文件
  console-v27-pause.html / console-v27-base.html /
  server-v27-pause.mjs / server-v27-base.mjs 四件，绑死历史
  文件名违反纪律四.4/七.10）；A5 接线与 A7 diff 范围为源码
  字面量断言，类名 pill→badge 等演进必红。

## 重写（rewritten/，定位含 CONSOLE_HTML 与 ../console/console.html 回退）

- test_console_empty_state_963_spec.mjs（6336B，sha256
  af2b6c1f6230691872897e55915fac09ae453e64bf0c3939627cd85869707ad3）
  4 项：大模板图标/标题/说明与动作按序、仅 primary 标主按钮、
  goto 目标为真实页签；compact 标记/无动作不渲染动作区/空
  说明省略/缺省不崩；标题/说明/图标/按钮文案与 goto 全转义
  注入样本手算；compact CSS 语义解析（图标小于大模板、正圆、
  max-width none、不散写色值）。
- test_console_dispatch_pause_spec.mjs（14011B，sha256
  b61bad39d6ddae46ac2461c8717077dc05913dd8a7deae207a8219a55e0f19ad）
  6 项：停派判定与标注（缺失/未知/无状态按未停派、停派优先于
  离线、坏时刻不崩）；默认目标跳过停派/优先职位/全停派与空
  名单返回 null/绝不选中停派者；详情开关取消确认零请求、
  暂停/恢复各发一次 POST 并刷新、失败提示不假刷新；改派
  下拉排除本人与 console、停派选项禁用、提交拦截停派/空
  原因/取消确认、正常改派编码与刷新；模板派发拦截已选停派
  成员零请求、未停派正常派发；成员墙照常显示停派成员只标
  一处。期望均手算构造（新成员名/新时刻/新任务号/手算
  转义），未抄实现输出。
- 口径变化一处明说：原 A4b 断言「模板职位全停派返回 null」，
  现网 v191 tplDefaultMember 此时回退到首位可用别职位成员；
  本重写只断言规格不变量「绝不返回停派成员」，不裁定回退
  口径，请总管确认该演进是否有意。

## 实测与变异（run.log，3943B，sha256
fdc32d9a9ecd645cd4765851a62b5b9042a5563bfa3df152de5061191178feb3）

原件对 v191：empty_state 16 过 0 红 exit 0；dispatch_pause
exit 1 跑不起来（上文）。重写两件对 v191 分别 4 项、6 项全过
exit 0。变异：empty 去掉标题转义（esc(o.title||'') 改
(o.title||'')）→ 3 过 1 红；dispatch 停派判定改符号
（!!(a && a.dispatchPaused) 改 !!(a && !a.dispatchPaused)）
→ 2 过 4 红；恢复 v191 后两件均 exit 0。

## 未搬运（明说）

empty_state 各页调用文案/调用处数/旧类名消失的源码字面量未
搬运（变更探测器，模板行为与 CSS 关系已实跑覆盖）；
dispatch_pause 服务端 B 部（停派持久化、/api/state 与
/api/member 标记、模板派发与改派 409、自动改派排除停派）
不在 console 文件内，未搬运——如需覆盖须对现网 server 文件
另行出题；A6 语法与 A7 diff 范围检查未搬运（非行为规格）。

## 编码纪律自查

只读核查：不删文件、不改现网、不动主人账号、密钥不进报告；
不覆盖原测试；从规格出题含正常/边界/负面/回归，期望手算
不抄实现输出；变异验红恢复绿（数字上文）；未搬运与口径
变化明说；交付报告原文+.b64、run.log、rewritten 两件双路
（中转 task-1309/ 与 fleet-ws 同路径）共 8 件读回核 sha
一致（数字见 bus 回报）。
