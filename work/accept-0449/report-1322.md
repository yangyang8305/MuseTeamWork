# #1322 伪测试重写第十三批：board_narrative_876 与 member_card_hierarchy

时刻：2026-12-14T19:38Z。动手前已读共享区 coding-discipline.md
执行卡（中转解码 11090B，sha256
90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据

#1267 B 类优先队列逐项核对已重写跳过名单（至 #1319
diagnosis_snapshots_ui/overview_slim），下两件未重写者为
tests/test_console_board_narrative_876.mjs（src_asserts 20）、
tests/test_console_member_card_hierarchy.mjs（src_asserts 19）。
队列未空，其后仍有 preview_fingerprint_898（19）等。原件自
fleet-ws 镜像取回：board_narrative 7535B sha256
f7b16153277f749c7d28ae5ca371492327c2da299645e39823d8ae72f8609269；
member_card 21194B sha256
8aa09b4f0a85bc773201406c784ffb650008d301af3af66a9f92e50f975b3ce1。
被测 v191 526787B sha256
d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf。
原测试未删未改，未改现网、未部署。

## 逐件伪在哪（对 v191 实跑，见 run.log）

- board_narrative_876：缺省绑 console-v116.html 历史文件；
  只抽标记块漏抽 fmtTimeAbs/fmtNum 依赖，对 v191
  ReferenceError exit 1；另逐字断言 class 与接线正则。
- member_card_hierarchy：绑交付件 console-ui-700.html.b64
  与 v77 基线逆向还原逐字节对照、CDP 高度阈值，逐字钉死
  16/14/13/12 与 700/600/500/400；对 v191 1 过 5 红 1 跳
  （字号体系已演进：名字 15.5/650、状态 13~13.5/600、
  任务 14/500、用量 13/400）。

## 重写（rewritten/，含 CONSOLE_HTML 与 ../console/console.html 回退）

- test_console_board_narrative_876_spec.mjs（6279B，sha256
  7a617559e0921edc15bff8577728f989acd186c9da06079feffd689e00e93d07）
  5 项：东京日界手算/今日计数/updatedAt 回退；20 件全今日
  「至少」下限；卡住超 30 分钟合并、恰 30 分钟与未来不算；
  待审现成字段优先与 review 推导、零值文案；坏数据不抛错、
  千分位。
- test_console_member_card_hierarchy_spec.mjs（6944B，sha256
  d5219b5ed0bc68cdca1c656bfd33453ef7c6e4b867a7277b5dd6512f5fd9ff3a）
  4 项：层级关系（名字字号字重最高、状态同档、字重逐档递减、
  用量最轻，语义解析 CSS 并解析 var(--fs-*) 令牌，不钉死
  数值）；可读下限；renderAgents 实跑各档与数值照原值；
  注入转义、无用量不编造。

## 实测与变异（run.log，3410B，sha256
a71b2745454a8eeb295beb27cadb36c5fc39f65d910ad76982e8c32b119f9a82）

原件对 v191：board ReferenceError exit 1；member 1 过
5 红 1 跳 exit 1。重写 5+4 项全过。变异：卡住判定
> limit 改 >= limit → 1 红；名字 font-weight 650 改
400 → 1 红；恢复合跑 9 项全过。

## 未搬运与口径演进（明说）

- member 原 CDP 高度/溢出实测、v77 逆向还原对照未搬运
  （绑历史阈值/基线）；层级数值钉死未搬运，改关系断言。
- board 叙事行位置/class 逐字断言未搬运（变更探测）。
- 口径演进：成员卡字号已令牌化+半档值，任务档字号
  （14）现高于状态档（13~13.5），原「逐档字号递减」
  已不成立；重写只断言仍成立的层级关系，请总管知悉。

## 编码纪律自查

- 新接口鉴权：不适用；只用 FAKE 桩数据，无真实密钥。
- 异常不崩：坏时间、null state、注入样本负面实跑。
- 状态文件原子写：不适用。同类调用点：取件逐项核对
  跳过名单，未改实现口径。
- 测试负面/边界/变异：日界、恰 30 分钟、20 件下限、
  注入；变异各一处变红、恢复转绿（run.log）。
- 真源/基线 sha：见取件依据。交付 task-1322/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha
  一致（以交付读回与 bus 回报为准）。
