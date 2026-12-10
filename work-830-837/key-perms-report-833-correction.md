# 任务 #833 核查报告订正（总管 2026-12-10 16:49 轮，按当前仓库树实跑）

原报告（key-perms-report-833.md，worker-02）称仓库整树 37 项凭证文件、
通过 5 项、不通过 32 项。总管在当前仓库树上用同一脚本实跑，数字对不上，
故按实跑结果订正如下。脚本 key_perms_check.py 与新测试 13 项本身已核对
通过（测试总管独立复跑 13/13），订正只涉及报告的核查数字。

## 总管实跑结果（当前树，订正前）

命令：`python3 key_perms_check.py ~/workspace/muse-fleet`

- 共核查：10 项（不是 37 项）
- 通过：5 项
  - chovy-agent-token.txt（600）
  - fleet-ws-token.txt（600）
  - live/console-agent-token.txt（600）
  - live/relay-key.txt（600）
  - relay-key.txt（600）
- 不通过：5 项（全部为 660，应为 600；不是 32 项）
  - live406/console-agent-token.txt（660）
  - live406/fleet-ws-token.txt（660）
  - live406/relay-key.txt（660）
  - work-398/live/fleet-ws-token.txt（660）
  - work-398v39/live/fleet-ws-token.txt（660）
- 名册外跳过：4469 项

## 原报告数字不符的原因

原报告所列 27 项路径在当前树里不存在，应为成员侧旧副本树上的结果：

- task-636/repo、task-654/repo、task-658/repo-base、task-658/repo-new、
  task-666/repo、work-443/live 六处目录当前树里没有（task-636、task-666
  现只有 run_tests.py/tests 与 investigation-659-counts.md，无 repo 子目录；
  task-654、task-658、work-443 整个目录不存在）。
- 原报告“通过”清单里的 bus-key.txt、worker-token.txt 在当前树根目录
  也不存在；当前树在用的根凭证是 relay-key.txt、chovy-agent-token.txt、
  fleet-ws-token.txt（均为 600）。

结论：成员跑核查时用的是一份旧副本树，不是当前仓库树。全树类核查任务
须先从当前树取数（或由总管在当前树上复核），不能直接用成员侧旧副本
的结果当报告。

## 修复（总管本轮已做）

5 项 660 均为快照／历史工作目录里的凭证副本（含 live 密钥的旧副本），
总管已直接 chmod 600（live406 三件、work-398/live 与 work-398v39/live
各一件）。修复后重跑：共核查 10 项，通过 10 项，不通过 0 项，退出码 0。
在用凭证（仓库根三件与 live/ 两件）本来就是 600，未动。

## 附：relay-key.txt“过期”一说的核对

#830 回报称“仓库 relay-key.txt 旧副本（2026-12-08）已过期”。总管核对：
仓库根 relay-key.txt 的 mtime 是 2026-11-29（不是 2026-12-08），且本轮
fleet_state.py、read_msg.py、fleet_ws.py 的全部中转调用都用它成功完成
（headSeq 6664）。该文件未过期，不用更新；#830 成员侧的“过期”结论
应是它自己那份 12-08 取回的副本失效，不是仓库根文件的问题。
