# #1306 收尾期只读核查（承 #1302）

实测时刻：2026-12-14T18:21:22Z 起抓，18:21:57Z 复抓一致
（2026-12-15 03:21 JST）。动手前已读共享区
`coding-discipline.md.b64` 解码版（中转取回 14788B，解码
11090B，解码 sha256
90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2，
与 #1302 所读同版）、#1302 报告与 #1286 报告。本轮只读：
未部署、未改现网、未重启服务、未删文件（交付时对本报告
自身路径的覆盖除外）；密钥未进报告；数字均为本轮实测，
旧数只作对照并注明出处。

## 结论先行

1. 快照标准已满足：18:21Z 控制台五项全 200、全在各自
   过期线内，boot 非样本字样（result=PASS），archive
   非 unreadable-history（insufficient-history）。
   #1286 报告写的验收（五项 200＋数据龄
   <24h/<24h/<2h/<24h/<48h＋boot 非样本＋archive 非
   unreadable）按字面已达成。
2. 周期持续性证据仍不足（本件判定重点）：五项里只有
   probe 在 #1302 后见推进（generatedAt 17:50:29Z→
   18:10:50Z，count 30→31），且其产出者/定时器仍
   查不到；其余四项与 #1302 时刻同 sha、同数据时间，
   中转元数据表明是一次性人工产出（worker-01/chovy
   于 16:52–17:10Z 写入），无第二周期证据。若
   #1286 关闭标准含周期持续性，现证据不够，建议
   不关闭、按缺口清单补证；若只按快照验收，则可关。
   二选一须总管定，本轮未动 #1286（现测仍 claimed，
   worker-01，租约至 2026-12-14T18:38:11Z）。

## 1) 五项现测（18:21:22Z 首抓，控制台读取路径）

读取路径：控制台（8380）`GET /api/ws/file?path=<根文件名>`；
`/api/state` 200，now=2026-12-14T18:21:26Z，seq=14758，
counts total=1307（queued 0/claimed 3/done 1202/
cancelled 102），relayFiles total=1801，wsRoot 770 项，
五项 mtime 与数据时间一致（差数秒至十余秒，为写入时刻）。

| 项 | 状态码/字节/sha256 前缀 | 数据时间 | 新鲜度（龄/线） | 关键字段 |
|---|---|---|---|---|
| dep | 200/111B/678c5987 | checkedAt 17:10:48Z | 1.18h / 24h | pendingCooldown/adoptable/exceptionMissingBasis 全 0 |
| boot | 200/125B/c24caab3 | at 16:52:19Z | 1.48h / 24h | result=PASS，summary 含 tunnel/askpass ok、ssh skipped、ensure_tunnel PASS |
| probe | 200/344B/5b2d2405 | generatedAt 18:10:50Z | 0.18h / 2h | 三服务 count 均为 31，insufficient=false，p95 367.5/470.0/391.0ms |
| archive | 200/389B/c5c72317 | at 16:57:20Z（01:57+09） | 1.40h / 24h | decision=insufficient-history，consecutive 1/3，latest_level=warn，tasks=1292，seq=14435，history_entries=1 |
| suite | 200/1169B/44f649a8 | generatedAt 17:10:48Z | 1.18h / 48h | 4 套 verdict 全 ok，valid_records=757，warning_suites=0 |

与 #1302（17:56Z）对照：dep/boot/archive/suite 四项
sha 与数据时间逐字未变；仅 probe 推进一轮
（17:50:29Z/count30 → 18:10:50Z/count31，间隔约
20 分钟）。18:21:57Z 复抓五项状态码/sha/数据时间与
首抓一致。

## 2) 每项输入真源与产出者线索（查不到明说）

### dep-cooldown

- 输入真源：人工维护 deps 清单。中转根 `deps.json.b64`
  在位 636B，updatedBy=chovy，updatedAt=
  2026-12-14T17:09:32Z；解码 475B，dependencies=[]，
  inventory.date=2026-12-11（距今约 3–4 天）。
  明文固定名三路皆无（本轮实测）：控制台 `deps.json`
  与 `deps.json.b64` 均 404，中转 `deps.json` not
  found，fleet-ws 根（770 项）无此名。
- 产出者线索：输出中转根同 sha 在位，updatedBy=
  worker-01，updatedAt=17:10:55Z，紧随输入发布约
  1 分钟、与 suite 输出同秒生成（17:10:48Z）——
  线索指向 #1288 收尾时的一次性人工/任务内运行。
  每日定时器、下一周期时刻：查不到，不推测。

### boot-tunnel

- 输入真源：主机开机链路，只能主机真实触发（承
  #1302）。输出 fleet-ws 根在位；中转根无明文，有
  `boot-tunnel-latest.json.b64` 168B，updatedBy=
  chovy，updatedAt=16:52:31Z，解码 125B 与现网输出
  同 sha c24caab3。注意双路不一致：fleet-ws 根另有
  旧 `boot-tunnel-latest.json.b64` 164B，mtime
  2026-12-11T14:57:45Z，是旧样本副本，与中转新版
  不是同一文件（一份数据两个家，见自查）。
- 产出者线索：写入者为 chovy（中转元数据），时刻
  16:52Z；触发方式（@reboot/定时/手工）、主机侧
  脚本路径：查不到。无第二次推进证据；若只开机
  触发，不重启必超 24h 线（语义问题承 #1302）。

### probe-summary

- 输入真源：三服务探活样本＋probe-history。历史
  文件三路皆无（本轮实测：控制台 404，中转 not
  found，fleet-ws 根无此名）；输出中转根亦无
  （not found），只存在于 fleet-ws 根/控制台路径。
- 产出者线索：唯一见推进的一项。时间线（旧数注明
  出处）：#1286 报告 15:44:59Z count30，#1302
  17:50:29Z count30，本轮 18:10:50Z count31。
  间隔不规则（约 2.1h、约 0.34h），count 推进
  +1，证明有产出者在写，但周期长度、产出者身份、
  历史文件位置、是否主机本机运行：全部查不到。
  不据此断言「周期 <2h 已挂」——单次 20 分钟间隔
  也可能是一次性手工触发。

### archive-trigger

- 输入真源链：`/api/state` → relay_volume_check
  采集 → `relay_volume_history.jsonl` → 判定。
  历史文件三路一致在位（控制台 200/454B，中转同
  字节同 sha f000bb3c，fleet-ws 根在位），但仍
  只有 1 条：collected_at 16:54:10Z，seq=14435，
  level=warn。现 seq 已 14758（+323），tasks
  total 1307，无第 2 条采集。
- 产出者线索：历史 updatedBy=worker-01，
  updatedAt=16:54:18Z；输出中转根同 sha，
  updatedBy=worker-01，updatedAt=17:02:29Z。
  线索指向一次性人工采集＋判定。每日采集接线：
  未证通（无第 2 条即无周期证据）。seq 阈值政策
  （seq_warn=14402 已被现 seq 大幅超过、每日采集
  必连续 warn 至 trigger）承 #1302，仍待总管定性。

### suite-duration

- 输入真源：仓库 run_tests.py 追加的 run-summary。
  中转根 `run-summary.jsonl.b64` 在位 527180B，
  updatedBy=chovy，updatedAt=17:09:38Z；解码
  395385B，757 行，最新样本 2026-12-14T17:01:00Z。
  明文三路皆无（控制台 `run-summary.jsonl`、
  `run-summary.jsonl.b64`、`tests/run-summary.jsonl`
  均 404，中转明文 not found，fleet-ws 根只有旧
  `run-summary-1449.jsonl.b64`）。
- 产出者线索：输出中转根同 sha，updatedBy=
  worker-01，updatedAt=17:10:58Z，与 dep 同秒
  生成——一次性运行线索同 dep。输入发布节奏
  （全套至少每 2 天一轮）、每日重跑接线：查不到。

## 3) 对 #1286 标准的证据判定与缺口清单

#1286 报告验收原文口径：五项 GET 全 200、数据龄
<24h/<24h/<2h/<24h/<48h、boot 非样本、archive 非
unreadable。本轮实测逐项满足（见上表），快照判定：
**证据足够**。

含周期持续性的判定：**证据不足**，缺口如下
（每条注明补证方式，均为只读可验或主机一条命令）：

1. dep：无第二周期输出；输入仍中转 `.b64` 单路、
   无明文固定名；inventory.date=2026-12-11，
   每周核查是否续上无证据。补证：次日同刻复抓见
   checkedAt 推进且 inventory 日期更新，或主机
   timer 清单。
2. boot：触发方式查不到，无第二次推进；fleet-ws
   旧 `.b64` 副本与中转新版双轨。补证：主机确认
   @reboot/定时挂载并清旧副本，或总管定新鲜度语义。
3. probe：产出者/周期/历史位置查不到，间隔不规则，
   单次推进不证周期。补证：连续两次间隔一致的
   推进（如再隔约 20–30 分钟见 count 32），或主机
   识别产出者 unit/cron 并登记。
4. archive：历史仍 1 条，每日采集未证；seq 阈值
   政策未定，接线即连续 warn。补证：次日见第 2 条
   历史且 decision 计数推进；总管先定阈值政策。
5. suite：输入 `.b64` 单路，发布节奏无证据，输出
   不含最新样本时间、重跑旧输入可掩盖过期。补证：
   下一轮全套后见新 run-summary 发布＋输出推进，
   或加样本龄门（承 #1302 方案）。

共同缺口：四项产出均为 worker-01/chovy 一次性写入
线索，无任一项的定时器清单（systemctl list-timers
等主机证据）本机可得；主机侧证据未到之前，
「周期接线已通」不得下结论。

## 编码纪律自查

- 先查后说（九）：先读纪律卡（中转现取、sha 核对
  同版）与 #1302/#1286 报告，再现抓五项与三路
  输入，数字全标时刻；旧数只作对照并注明出处；
  查不到的产出者/周期/触发方式逐项明说，未推测
  成事实（probe 单次推进未断言周期已挂）。
- 一份数据一个家（三.1/六.1）：指出 boot `.b64`
  双路双版（fleet-ws 12-11 旧版 vs 中转新版）、
  dep/suite 输入 `.b64` 单路与明文固定名不一致、
  probe 输出只在 fleet-ws 一路。
- 不伪造（六.5/八.15）：本轮未写现网任何自检文件
  刷时间戳；快照满足与周期不足分开判定，部分
  新鲜不报周期已通；未擅自关闭 #1286。
- 安全（一/八.8）：报告无密钥、无令牌、无账号
  信息；未新增接口；只读抓取经组网代理。
- 未做事项明说：未部署、未改现网、未重启服务、
  未删文件、未识别主机产出者（无主机权限）、
  未关闭 #1286。
