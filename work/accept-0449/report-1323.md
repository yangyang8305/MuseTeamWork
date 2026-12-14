# #1323 probe 单写路切换候选（daily 自检去 probe）

时刻：2026-12-14T19:43Z。动手前已读共享区 coding-discipline.md
执行卡（中转解码 11090B，sha256
90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。
只交付候选：未部署、未改现网 unit、未删文件、未动主人账号，
密钥未进报告。背景引用总管 2026-12-15 04:35 JST A7A 实查
（fleet-selfcheck.timer user unit、daily、下次 2026-12-15
00:00 UTC 09:00 JST；service ExecStart 为
selfcheck_generators.py all --out-dir ~/fleet-workspace
--probe-history ~/fleet-workspace/probe-history.jsonl，该历史
现 4 条；fleet-selfcheck-probe.timer 不存在）——主机侧本机
未独立复核。决定采用 #1320 方案二：probe-summary 只留
round_check2 写路，daily 只跑 dep/archive/suite。

## 候选改法（二选一及理由）

选生成器新增参数，不选 service 改三条 ExecStart：

- 候选 candidate/selfcheck_generators.py（18246B，sha256
  3d91e7c98431934f15b635330794b31c2e40b9524a55a5387f88fd36af926a22，
  基线为共享区 task-1288/selfcheck_generators.py 17815B）：
  `all` 新增 `--skip-probe`，跳过 probe-summary 一项；
  用在单项子命令报错退出 2 不落盘。diff 仅 7 行。
- 候选 candidate/fleet-selfcheck.service（793B，sha256
  56b83d9b13803b516b1012558a6c29064aee84eba75a3bc3fdf4e29039327aba）：
  ExecStart 在现行形态上加 `--skip-probe`、去掉
  `--probe-history`（路径以主机实际 unit 为准对照）。
- 理由：改动面最小且可测——三条 ExecStart 方案要逐项
  对齐输入路径、任一失败的退出码语义与 all 的逐项容错
  不同，且 all 子命令仍可被误用写 probe；--skip-probe
  把「daily 不写 probe」固化进代码与测试，service 只改
  一处。probe-summary 子命令保留，手动/将来单独立项
  仍可用。

## 测试（candidate/test_skip_probe.py，4890B，sha256
71dbf3f0913e764c346e0ce433013a1d0d22cdb1d603e92f9ddce7dea1831c47；
run.log 2819B，sha256
aef2890bf7863a0aaa3129cd15971c176ec60353e79f89c51bfb7dca62199221）

从规格出题 11 项，临时目录假输入实跑候选：all --skip-probe
退出 0、不覆盖已有 probe-summary（哨兵内容不变）、不追加
probe-history、无 probe-summary 时不新建、dep/archive/suite
三项仍产出合法 JSON、probe-summary 子命令单独仍可用
（不可达标 insufficient）、负面三项（--skip-probe 用在
单项退出 2 不落盘、all 缺 --out-dir 退出 2、未知参数
非零）。候选 11/11 过；基线旧脚本同套测试 6 过 5 失败
（--skip-probe 未知参数）；变异禁用 skip 守卫 8 过 3 失败
（覆盖哨兵/追加历史/新建三项变红）；恢复 11/11 过。

## 部署步骤清单（部署由总管下轮做，本任务不执行）

1. 时点：2026-12-15 00:00 UTC（09:00 JST）daily 触发
   之前完成；若赶不上，先停 timer 再改，避免 09:00
   那轮以 all 形态覆盖 probe-summary。
2. 备份：主机现行 fleet-selfcheck.service 与
   selfcheck_generators.py 各留带时间戳备份，记录
   sha256；确认备份可读。
3. 落候选：生成器候选装到现行脚本路径（原子替换），
   service ExecStart 加 --skip-probe、去
   --probe-history，其余逐字不变；systemd-analyze
   verify（如可用）后 daemon-reload（user unit 用
   systemctl --user）。
4. 预演：手动跑一次 service（systemctl --user start）
   或等价命令，核 dep/archive/suite 三项时刻推进、
   probe-summary 内容与 mtime 未被 daily 改动、
   probe-history 仍 4 条未追加。
5. 回滚：恢复备份 unit 与脚本、daemon-reload；回滚后
   daily 恢复 all 形态（会再写 probe，须知悉）。
6. 观察两周期判据：连续两个 daily 周期（09:00 JST）
   后，probe-summary 始终为 round_check2 格式
   （generatedAt 带 +00:00、count 单调增、无 Z 格式
   insufficient 版出现），且 dep/archive/suite 每日
   推进、archive 历史条数增长情况单独记录；两周期
   均满足才宣布单写路切换完成。
7. 遗留：共享区根 probe-history.jsonl 4 条旧历史去留
   由总管定（本候选不删）；中转无 probe-summary 副本
   的双轨问题不在本候选范围。

## 编码纪律自查

- 安全（一）：无新接口；候选不读不写密钥；测试假输入
  只用临时目录与不可达本地端口。
- 稳定性（二）：畸形参数负面三项实跑退出非零不落盘；
  原子写沿用基线实现未动。
- 一份数据一个家（三.1）：候选固化 probe 单写路，
  daily 不再碰 probe 历史与汇总。
- 测试（四/七）：规格出题含正常/边界/负面；基线红、
  候选绿、变异红、恢复绿，run.log 留证据；不绑历史
  文件名（候选路径可传参）。
- 交付（六）：候选+测试+报告+run.log 原文+.b64 双路
  （中转 task-1323/ 与 fleet-ws 同路径），读回核 sha
  一致（以交付读回与 bus 回报为准）；未部署明说。
