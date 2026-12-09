# 任务 #708 说明：fleet_send 主题查重领域通用词误拦

## 选了 (a)，理由

选修法 (a)：把领域通用词扩进 `TOPIC_GENERIC_TERMS`。

- 本轮误拦纯属通用词表缺词：#701 标题的命中全是
  alert/overview/告警/总览/计数这类单领域通用词，补表即够，
  改动最小、只动集合与注释。
- 未选 (b)（须含 ≥2 个不同非通用概念，或单主题词命中须是核心
  词）：那会改动所有主题的命中语义、可能漏拦真重复；#698 已因
  同款理由否决过多词相交口径。沿用 #698 已验证的机制
  （`_topic_match_is_hit` 不动）。

## 改动点（diff 以 v708 基线为准，只动主题查重相关处）

基线：`fleet_send-v708.py`，80280 字节，
sha256 前 16 位 `997595e82411956d`，已先核对一致；未混入 #706 的
v709 改动（`--high-risk` 不在 diff 里）。

1. `TOPIC_GENERIC_TERMS` 新增 8 词：`alert`、`overview`、`告警`、
   `总览`、`count`、`计数`、`summary`、`摘要`（中英三方写法）。
2. `TOPIC_SYNONYMS` 新增 3 条映射：`计数→count`、`摘要→summary`、
   `折叠→collapse`。其中折叠是区分动作，不进通用集；补映射是为
   了让分词切出干净主题词、改述重复仍能撞上。
3. `TOPIC_STOPWORDS` 新增 `其余`：补折叠进同义词表后，分词会把
   “其余折叠”切成“其余”+“折叠”，“其余”是泛指词，单凭它会误撞。
4. 模块头 docstring 新增 #708 段；`check_topic_repo` /
   `check_topic_tasks` docstring 更新通用词范围。
5. 未动：`extract_topic_words` 与 `_topic_match_is_hit` 逻辑、
   用量／在岗／停派三道守门、exit 码。

## 复现（基线 v708，模拟夹具）

#701 标题「UI：总览页告警摘要区只留最高等级＋计数，其余折叠」：
改前命中 5 个共享区文件（只含 alert/overview）与 3 个近 30 天任务
（#245/#246/#213，只含 alert/告警或 overview/总览）；改后两路
均为 0。共享区实测：69 个文件名含 alert、19 个含 overview。

## 测试结果（真实跑过，数字无虚报）

新测试 `tests/test_fleet_send_topic_generic2.py`：13 项，13 通过。
覆盖：#701 标题仓库／任务两路不命中、多词通用组合不命中、纯英文
通用词标题不命中、同义词映射生效、逐字重派仍拦（exit 6）、改述重
复仍拦（经折叠/collapse）、真实告警主题重复仍拦、单个具体词仍命
中、#701 同款标题不带 --force 能建出（exit 0，日志 topic_check
记命中为空、generic_only 两路有数）、--force 摘要记录、既有四套
查重测试全过。

既有查重测试（在改后代码上逐个实跑）：

- `test_fleet_send_topic_dupcheck.py`：17 项，17 通过
- `test_fleet_send_topic_auto_stopword.py`：9 项，9 通过
- `test_fleet_send_topic_bus_stopword.py`：9 项，9 通过
- `test_fleet_send_topic_generic.py`（#698）：14 项，14 通过
- 合计既有 49 项，49 通过

跑法：`python3 tests/test_fleet_send_topic_generic2.py`
（`python3 -m unittest discover -s tests` 同款布局）。

## 存疑之处

- 「其他」与「其余」同类泛指词未收进停用词：只有「其余」是本次
  折叠分词直接产生的才收。若将来标题用「其他折叠」，「其他」会
  成主题词，两个都含「其他」的标题可能误撞（概率低，留待下次）。
- 总管现网复核 #701 同款标题两路命中数，需总管在现网跑；本轮给
  的是模拟夹具数（改前 5+3，改后 0+0），不是现网数。
- `fleet_send.py` 模块顶层 `open(...).read()` 未关文件，跑测试时
  有 ResourceWarning，是既有行为，本轮未动。
