#!/usr/bin/env python3
"""Fleet send helper: bus_send message or bus_create_task. Usage:
  fleet_send.py msg <to> <body...>
  fleet_send.py --check-topic <标题>
  fleet_send.py --override-stats [--days N] [--json]
  fleet_send.py task [--force] [--high-risk] [--deliverables <path[,path...]>] [--baseline <shared .b64 name>] [--refresh-baseline] [--override-reason <文本>] <assignee> <title> <body...>
  选项（--force、--high-risk、--deliverables）必须写在成员名之前；成员名之后
  出现的 --flag 不会被当作选项，标题或正文以 -- 开头时拒绝建任务
  （任务 #628：#623 事故——位置参数之后的 --title/--body 被静默
  当成标题与正文建出畸形任务）。
  任务 #706：--high-risk 高风险任务执行前审批门——建任务时在正文头加
  「【高风险·待放行】」标记（只放正文，不放标题，避免 300 字截断丢标记）；
  控制台服务端以正文开头带该标记判定待放行任务，未放行前成员不得执行，
  放行走控制台 GET /api/gate 与 POST /api/gate/:id/release。
  --deliverables 可重复，值是拟交付的仓库相对路径；派发前查重，
  已存在则拒绝建任务（exit 6），--force 可越过。
  任务 #571：交付文件名查重之外再加一层标题/主题查重：从标题提
  主题词，查仓库现有同主题脚本与近 30 天已派任务，命中同样拒绝
  建任务（exit 6），--force 可越过；查重读不到仓库或任务列表时
  按 fail closed 处理（拒绝建任务并说明原因）。
  任务 #602：「自动」/automatic 移入主题停用词（TOPIC_STOPWORDS
  与 TOPIC_GENERIC_EN），与 #571 的“测试”/test 同款；只改主题
  查重一路，不动其他守门。
  任务 #645：bus 与 bus_list_tasks 移入主题停用词
  （TOPIC_GENERIC_EN），与 #602 同款；只改主题查重一路，不动
  其他守门、不改多词相交。bus 是 GhostBus 工具名里的通用词，
  单凭它会误撞所有 bus-call/bus_send 相关旧活（#644 派发时因此
  命中 #404/#375 被拦 exit 6）；两词均为 ASCII token，进不了
  中文 TOPIC_STOPWORDS，故只动英文通用词一处。
  任务 #573：bus_create_task 调用超时或响应丢失时自动读回确认：
  按标题加创建时间窗口查中转任务表，已建出则打印任务号与状态
  并正常退出（不重复建任务），未建出才报错退出；读回本身失败
  时报错并明确提示人工核对。只动派发调用与超时处理，不动用量、
  在岗、停派、查重四道守门与标题截断。
  任务 #579：读回确认失败时睡几秒重试一次（与 #484 同法），
  重试成功找到已建出任务同样正常退出不重复建任务；两次读回
  都失败才报错退出，报错里写明需人工核对中转任务表。只动读回
  确认相关处，不动五道守门。
  任务 #590：每次 task 派发调用的全量记录追加写进本地
  dispatch-transcript.jsonl（仓库根，不入库，.gitignore 补一
  行忽略规则）：一条记录含 at（UTC ISO）、命令与参数（不含令
  牌值）、调用结果（建出的任务号或失败原因）、bus_create_task
  原始响应或超时详情、读回确认各次尝试的结果与耗时、以及调用
  前后中转 headSeq（调用前读一次、调用后读一次，读不到记
  null 不阻塞派发）。只写本地文件，不发中转；不改派发行为、
  不改现有退出码口径。只动派发调用与日志记录相关处，不动五
  道守门、查重与标题截断。
  任务 #609：#590 的记录只差「守门结果」与「退出码」两字段，
  故复用同一条写入路径补齐这两字段，不另起重复的日志逻辑；
  新日志文件为 dispatch-log.jsonl，与 dispatch-transcript.jsonl
  并行写同一条记录（旧文件保留，现有 transcript 测试与读
  取方不受影响；不改名是为避免破坏 #590 测试对旧文件名的
  .gitignore 断言）。记录新增 guards（三道守门返回信息）与
  exit_code（派发调用最终退出码，成功 0、建任务失败 1）。
  守门拦截的调用仍不写日志（沿用 #590 行为，标题截断套件
  有此断言）：日志行覆盖的是走到建任务一步的调用，其 guards
  为放行三道守门的返回信息。
  任务 #628：防串位——task 的选项解析只处理成员名之前的
  --flag，位置参数之后出现的 --title/--body 曾被静默当成标题
  与正文建出畸形任务（#623）。现解析完位置参数后，若标题或
  正文以 -- 开头则拒绝建任务并打印正确用法（exit 非零）；
  --help 与各用法行写明正确格式与“选项必须在成员名之前”。
  只动 task 参数解析与用法说明，不动守门、查重、标题截断与
  派发调用。
  任务 #645：派发主题查重通用词 bus 误拦——本轮 #644 派发时标题
  「bus_list_tasks 分页」里的通用词 bus 被当主题词，命中 #404/
  #375 两件旧任务拦下 exit 6，两件与分页任务主题不同。修法：bus
  与 bus_list_tasks 移入主题停用词 TOPIC_GENERIC_EN（两词均为
  ASCII token，分词时下划线已切分，实际命中项是 bus；TOPIC_STOPWORDS
  只供中文分词查，两词不在其列；与 #602 的「自动」/automatic 同款，
  只动停用词、不改多词相交）；具体词（分页、limit、offset 等）仍可
  定位主题，真重复照样拦。
  任务 #659：派发基线新鲜度核对——#654 派发时基线是 #651 版
  run_tests.py，总管在 18:49 轮直接修的 Python 180 秒默认值不
  在基线里，成员交付原样部署会把修回退，总管集成时才发现并
  合并。本层只加在 task 派发流程：带 --baseline <共享区 .b64
  文件名> 时，先读共享区基线 .b64 解码后 sha256，与仓库当前
  同名文件比对；不一致拒绝建任务（exit 7），提示写明两边
  sha256；--refresh-baseline 先把仓库最新版重放进共享区再派。
  基线文件名里的 -v<数字> 版本标记（如 fleet_send-v659.py）
  不参与同名映射。--force 不越过本层（本层防的正是滞后基线
  被原样部署；--force 对既有五道守门的语义不动）。
  任务 #665：基线本地路径解析支持 console/ 子路径与版本化基
  线——#663 派发时 --baseline server-v71.mjs.b64 被映射到仓库
  根 server.mjs（12 月 3 日旧夹具）而非 console/server.mjs，
  误判滞后 exit 7（拒派本身正确 fail closed，但 console/ 下文
  件的基线核对走不通）。修法：基线名可带子路径
  （console/server-v71.mjs.b64 → console/server.mjs），或加
  --local-path 显式指定仓库内路径；裸名（无子路径）且仓库里
  有多个同名文件时，按基线内容 sha256 消歧——恰好一个候选
  与基线内容一致就取它，仓库根旧夹具不再被当成 console 文件
  的基线；多个候选、无一与基线一致时，核对按滞后处理（exit 7，
  info 里列出候选），重放则直接拒绝（fail closed，绝不把仓
  库根旧夹具重放进版本化基线）。--local-path 须与 --baseline
  同用，只接受仓库内相对路径。
  任务 #673：pause_guard 读控制台超时即跳过（15:53 #670 派发时
  出现过一次，58 次派发里 1 次），停派守门失效。修法：读失败
  （超时或连接错）时睡 2 秒重试一次，仍失败才按现有口径跳过
  并记 warning；重试成功时按正常路径判定停派与否；重试只做
  一次，不改超时值（10 秒）、不改跳过口径、不改其他守门。
  顺手：TOPIC_GENERIC_EN 里 bus/bus_list_tasks 两项在集合字
  面量里重复列出两次（#645 闭合时成员自报），本轮一并去重，
  只删重复行——核对基线后两词在字面量里各只出现一次，无重
  复行可删，集合内容不变。只动 pause_guard 相关处与该一处
  去重。
  任务 #698：派发主题查重通用词 ui/usage/member/agent 误拦——
  10:49 轮 #693 首派时标题「UI：成员卡用量行显示数据时间与
  过期标记」被拦 exit 6，实测基线下 108 个共享区文件命中与
  102 个近 30 天任务命中全是只含通用词（ui/member/usage 单
  项），无一含非通用主题词。修法：通用词（ui、usage、member、
  agent 及其同义词映射：界面→ui/frontend、用量→usage、成员→
  member/agent）不单独构成命中——命中须含至少一个非通用主题
  词；通用词只在与非通用词组合命中时才计入命中摘要。未选
  “多词通用组合也算命中”：实测 #693 与 #696/#694 等 21 个任
  务共享 2 个通用概念、与 #371/#363 共享全部 3 个通用概念，
  该口径仍会拦住 #693，与验收（#693 同款标题不带 --force
  能建出）矛盾。extract_topic_words 不动（通用词仍保留在主
  题词集里，供摘要与组合判断用）；只改 check_topic_repo /
  check_topic_tasks 的命中判定，并新增通用词专属命中摘要
  （generic_only）。--force 越过时仍算一次主题查重（只查工
  作树与近 30 天任务，不拉共享区列表——沿用既有口径：
  test_fleet_send_dupcheck.py 断言 --force 不调
  list_shared_files），把命中摘要写进派发日志的 topic_check
  字段；查重读不到时记 error 不阻塞 --force 派发。非 --force
  时读不到仍 fail closed（exit 1）不变。
  任务 #708：主题查重领域通用词误拦（修法 a，扩 TOPIC_GENERIC_
  TERMS）——#698 只收了 ui/usage/member/agent 四组通用词；#701
  标题「UI：总览页告警摘要区只留最高等级＋计数，其余折叠」仍
  被拦，命中全是 alert/overview/告警/总览/计数这类单领域通用
  词（共享区 69 个文件名含 alert、19 个含 overview，近 30 天
  #245/#246/#213 等只含 alert/告警，无一是“总览页告警摘要折
  叠”本身）。修法：告警/总览/计数/摘要（中英三方写法，计数→
  count、摘要→summary 为本轮新补同义词映射）扩进
  TOPIC_GENERIC_TERMS，不单独构成命中；折叠/collapse 是区分
  动作，不进通用集、只补同义词映射以便分词切出干净主题词、
  改述重复仍能撞上。未选修法 (b)（须含 ≥2 个不同非通用概念，
  或单主题词命中须是核心词）：那会改动所有主题的命中语义、
  可能漏拦真重复——#698 已因同款理由否决过多词相交口径，且
  本轮误拦纯属通用词表缺词，补表即够。extract_topic_words 与
  _topic_match_is_hit 不动；只改 TOPIC_SYNONYMS、
  TOPIC_GENERIC_TERMS、TOPIC_STOPWORDS 三处集合与相关注释。
  不动用量／在岗／停派三道守门与 exit 码。
  任务 #718：--check-topic <标题> 干跑预检——要确认一个标题会
  不会被主题查重拦下，总管只能用正文 probe-only 真跑一次派发
  试探（12:49 轮 #701 前就是这么做的，试跑被拦、未建任务才无
  害；若标题恰好不被拦，试跑会真的建出一个无用任务）。本模式
  只跑主题查重两路（仓库脚本 + 近 30 天任务，与 task 派发同口
  径：同一批纯函数、同一命中判定），打印命中清单与放行／拦截
  判定，不建任务、不走用量／在岗／停派守门、不写中转、不写本
  地日志。放行 exit 0、拦截 exit 6（与派发时主题查重被拦同码）、
  查重读不到 fail closed exit 1。只动本模式与用法说明，不动
  task 派发流程与既有退出码口径。
  任务 #724：主题查重通用词再扩（修法 a，扩 TOPIC_GENERIC_
  TERMS）——#716/#717/#718/#719 四次首派都被主题查重拦下，命
  中全是领域通用词与工具名（console/控制台 367 项、asof/用量/
  台账、fleet/send/check、precheck/预检/夹具，均非同一功能）。
  修法：控制台/console、fleet/send/check/topic、precheck/预检、
  asof、台账、夹具、覆盖、返工扩进通用词集（同义词映射同步收
  齐三方写法），不单独构成命中；另补一处：版本号 token（v82/
  v83 之类）不是主题词，extract_topic_words 跳过（与基线名里
  -v<数字> 版本标记不参与同名映射同理；否则 #716 标题光凭
  v82 就撞上 task-714 的 v82 文件）。核心词（扫描、心跳、周报/
  report 等）仍可定位主题、真重复照样拦。未选修法 (b)（任务侧
  命中须是非通用核心词且与旧任务标题核心词重合）：核心词无现
  成定义、口径变化大；补表即够，与 #698/#708 同款。只动通用词
  集、版本号跳过与相关注释，不动 _topic_match_is_hit、用量／在
  岗／停派守门与 exit 码。
  任务 #749：--force 越过审计记录——主题查重误拦频发，总管每轮
  多次 --force 越过（如 #737/#738/#739 三件同轮越过），越过理由
  只散在 STATUS.md 文字里、无结构记录，下一次扩通用词表时无据
  可查。新增 --override-reason <文本> 选项（可选，写在成员名之
  前；未传时记空字符串）：--force 建任务成功后，把一条越过记录
  追加进仓库 fleet_send_overrides.jsonl（一行一条 JSON，字段：
  at（ISO 8601 时间）、title、repo_hits（本次被越过的仓库命中，
  路径与 matched 词摘要）、task_hits（本次被越过的任务命中，任
  务号与标题摘要）、reason（--override-reason 的值）），同时在
  stdout 打印同一条记录（JSON 单行）。--check-topic 被拦时，若
  同一标题在 fleet_send_overrides.jsonl 里已有越过记录，在输出里
  提示“该标题已有 N 条越过记录（最近一次 <at>，原因：<reason>）”，
  只提示、不改放行／拦截判定、不改 exit 码。无 --deliverables 时
  本次派发未跑主题查重，repo_hits/task_hits 记空列表；有
  --deliverables 时记本次被越过的命中摘要（工作树与近 30 天任务
  两路，共享区一路按 #698 既有口径不含在内）。不改三道守门、不改
  标题截断防护、exit 码不变。记录写入尽力而为（写失败不阻塞派
  发、不改退出码），且经 sanitize_for_transcript 清洗、不含令牌。
  任务 #964：--override-stats [--days N] [--json] 只读统计
  fleet_send_overrides.jsonl（路径口径同 overrides_path，
  FLEET_OVERRIDES_FILE 可指临时文件）：按 at 过滤近 N 天
  （缺省 7，N 须为正整数，非法参数 exit 2 并打印用法）。
  分类口径：一条记录的全部 matched 词（repo_hits 与
  task_hits 两路汇总）若都在通用词集合（TOPIC_GENERIC_TERMS
  ∪ TOPIC_GENERIC_EN，大小写不敏感）内、或 matched 为空，
  记为「通用词误拦」；含任一非通用词记为「疑似真同主题
  越过」，不计入误拦数。输出窗口天数、记录总数（窗口内
  at 可解析的记录）、误拦数、疑似真同主题数、高频误拦词
  Top 10（次数降序、词升序 tie-break）、最近一条误拦的 at
  与标题摘要（截断并清洗，不打印令牌类内容）；--json 输出
  同字段机器可读。无记录时各计数 0、Top 空，exit 0；at
  缺失/坏格式的记录跳过并计 skipped 数。本模式只读，不改
  派发/守门/查重判定/既有退出码，不部署、不动密钥。"""
import base64
import hashlib
import http.client
import json
import os
import re
import socket
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

BASE = "http://100.126.115.63:8377"
HERE = os.path.dirname(os.path.abspath(__file__))


class BusCredentialError(RuntimeError):
    """中转凭证读不到：消息里只有路径与补救办法，不含凭证值。"""


def _bus_credential_files():
    """取回口径的默认凭证回落（任务 #830）：显式环境变量优先，否则用
    脚本旁本仓库的 relay-key.txt 与 chovy-agent-token.txt。"""
    key_file = (os.environ.get("FLEET_BUS_KEY_FILE")
                or os.path.join(HERE, "relay-key.txt"))
    token_file = (os.environ.get("FLEET_BUS_TOKEN_FILE")
                  or os.path.join(HERE, "chovy-agent-token.txt"))
    return key_file, token_file


def _read_bus_credentials():
    """读中转凭证 (key, token)。文件缺失/为空时报明确错误，不静默用错、
    不抛裸 FileNotFoundError。"""
    key_file, token_file = _bus_credential_files()
    try:
        with open(key_file, "r", encoding="utf-8") as f:
            key = f.read().strip()
    except OSError as ex:
        raise BusCredentialError(
            "bus key file not found or unreadable: %s (%s); set "
            "FLEET_BUS_KEY_FILE or place relay-key.txt next to the script"
            % (key_file, ex.strerror or ex))
    try:
        with open(token_file, "r", encoding="utf-8") as f:
            token = f.read().strip()
    except OSError as ex:
        raise BusCredentialError(
            "bus token file not found or unreadable: %s (%s); set "
            "FLEET_BUS_TOKEN_FILE or place chovy-agent-token.txt next to "
            "the script" % (token_file, ex.strerror or ex))
    if not key:
        raise BusCredentialError("bus key file is empty: %s" % key_file)
    if not token:
        raise BusCredentialError("bus token file is empty: %s" % token_file)
    return key, token


_KEY = None
_TOK = None


def _secrets():
    """延迟读凭证（#1557 合入）：导入/--help/纯查重路径不读凭证，
    首次真正调用 mcp 时才读并缓存；错误口径沿用 _read_bus_credentials。"""
    global _KEY, _TOK
    if _KEY is None or _TOK is None:
        _KEY, _TOK = _read_bus_credentials()
    return _KEY, _TOK
USAGE_FILE = os.environ.get("FLEET_USAGE_FILE",
                            os.path.join(HERE, "console", "usage.json"))
CONSOLE = os.environ.get("FLEET_CONSOLE_URL", "http://100.126.115.63:8380")


def _fetch_live_usage_history():
    """现网台账原始 history 列表。单独抽出供 usage_guard 注入替换，
    测试注入假来源后不再依赖现网真实用量（任务 #1218）。"""
    with OPENER.open(CONSOLE + "/api/usage/history", timeout=10) as r:
        return json.load(r)


def _parse_usage_asof(value):
    """解析用量 asof 为 aware datetime；解析不到返回 None。
    带时区 ISO 按原时区；无时区的 YYYY-MM-DD HH:MM[:SS]（可带
    自由文本后缀）按 JST（UTC+9）计，与控制台新鲜度口径一致。"""
    if not value:
        return None
    text = str(value).strip()
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        if dt.tzinfo is not None:
            return dt
    except ValueError:
        pass
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})"
                  r"(?::(\d{2}))?", text)
    if not m:
        return None
    try:
        return datetime(int(m.group(1)), int(m.group(2)), int(m.group(3)),
                        int(m.group(4)), int(m.group(5)),
                        int(m.group(6) or 0),
                        tzinfo=timezone(timedelta(hours=9)))
    except ValueError:
        return None


def usage_guard(assignee, fetch_live=None, now=None):
    """用量强制：成员本周用量到停派线就停派。返回 (blocked, info)。
    任务 #556：停派线取 usage.json 的 pause_at_pct（缺省 95）；80% 的
    alert_at_pct 只告警（告警逻辑不在此），不再拦派活。
    fetch_live 可注入台账来源（返回 history 列表，抛异常视为现网不可达）；
    默认 None 走现网，生产调用不传、行为与注入前一致（任务 #1218）。
    任务 #1370 真源加固：latest 按 asof 取最大（不按列表序，旧值
    排在后面不得覆盖新值）；回落本地文件时 info 带
    source=local-fallback 与文件 mtime；数据超 1 小时不拦派、
    只告警（主人 2026-12-15 令：用量每 30 分钟更新、超 1 小时
    过期，过期行不作停派依据；现网与本地兜底同口径，#1441）。
    now 可注入供单测。"""
    # 一份数据一个家：守门读现网台账（/api/usage/history 最新自报），
    # 本地 console/usage.json 只是离线兜底，不再当真源（2026-12-14 修）。
    now = now or datetime.now(timezone.utc)
    u = None
    source = "live"
    file_mtime = None
    try:
        hist = (fetch_live if fetch_live is not None
                else _fetch_live_usage_history)()
        latest = {}
        for h in hist:
            if isinstance(h, dict) and h.get("member"):
                ts = _parse_usage_asof(h.get("asof"))
                prev = latest.get(h["member"])
                prev_ts = _parse_usage_asof(prev.get("asof")) if prev else None
                # asof 不可解析时回落列表序（后者胜，#1370 前行为）；
                # 两者都可解析才按 asof 取最大，旧值排后面不得覆盖。
                if prev is None or ts is None or prev_ts is None \
                        or ts >= prev_ts:
                    latest[h["member"]] = h
        u = {"pause_at_pct": 95, "members": [
            {"name": k, "week_pct": v.get("week_pct"), "asof": v.get("asof")}
            for k, v in latest.items()]}
    except Exception:
        u = None
    if not u or not u.get("members"):
        source = "local-fallback"
        try:
            file_mtime = datetime.fromtimestamp(
                os.path.getmtime(USAGE_FILE), timezone.utc).isoformat()
            u = json.load(open(USAGE_FILE))
        except Exception as ex:
            return False, {"warning": f"usage data unreadable ({ex}), guard skipped",
                           "source": source, "file_mtime": file_mtime}
    limit = u.get("pause_at_pct", 95)
    for m in u.get("members", []):
        if m.get("name") == assignee and isinstance(m.get("week_pct"), (int, float)):
            info = {"agent": assignee, "week_pct": m["week_pct"],
                    "pause_at_pct": limit, "asof": m.get("asof"),
                    "source": source}
            if source == "local-fallback":
                info["file_mtime"] = file_mtime
            # 过期线 3600 秒依据：主人令用量每 30 分钟更新、超
            # 1 小时过期；恰 3600 秒仍有效，超过只告警不拦派。
            ref = _parse_usage_asof(m.get("asof"))
            if ref is None and source == "local-fallback" and file_mtime:
                ref = datetime.fromisoformat(file_mtime)
            age_s = (now - ref).total_seconds() if ref else None
            if age_s is not None and age_s > 3600:
                info["stale"] = True
                info["warning"] = ("usage data over 1h old, "
                                   "guard not blocking on stale data")
                return False, info
            if m["week_pct"] >= limit:
                info["reason"] = "weekly usage at/over pause line, dispatch blocked"
                return True, info
            return False, info
    info = {"warning": f"no usage record for {assignee}, guard skipped",
            "source": source}
    if source == "local-fallback":
        info["file_mtime"] = file_mtime
    return False, info


LIVENESS_MAX_AGE_S = 1800  # 派发前在岗预检：成员 30 分钟内无动静就停派。
# 30 分钟的依据：看门狗每 20 分钟拉活守听，守听心跳约 4 分钟一次，
# 轮次间隙 lastSeen 正常可停 20 分钟以上；10 分钟阈值会把在岗成员
# 误拦（2026-12-01 实测 worker-01 静默 12.7 分钟被误拦）。40 分钟是
# 控制台 member-silent 告警线，30 分钟留 10 分钟提前量。


def is_silent(last_seen_iso, now=None, threshold_s=LIVENESS_MAX_AGE_S):
    """纯函数：lastSeen 距 now 是否超过阈值。返回 (silent_bool, age_seconds|None)。
    lastSeen 解析失败返回 (False, None)，由调用方按“只告警、不拦截”处理。"""
    from datetime import datetime, timezone
    if not last_seen_iso:
        return False, None
    try:
        ts = datetime.fromisoformat(str(last_seen_iso).replace("Z", "+00:00"))
    except Exception:
        return False, None
    now = now or datetime.now(timezone.utc)
    if ts.tzinfo is None or now.tzinfo is None:
        # 无时区时间戳无法与 aware now 比较（任务 #1683）：按解析失败
        # 口径只告警、不拦截，不抛 TypeError 崩派发。
        return False, None
    return (now - ts).total_seconds() > threshold_s, round((now - ts).total_seconds())


def liveness_guard(assignee):
    """派发前在岗预检：读中转成员名单，lastSeen 超 30 分钟就停派。
    返回 (blocked, info)。成员查无此人或中转读失败时只告警、不拦截。"""
    try:
        resp = mcp("bus_agents", {"agent": "chovy", "token": _secrets()[1]})
        agents = resp["agents"]
    except Exception as ex:
        return False, {"warning": f"bus_agents unreadable ({ex}), liveness guard skipped"}
    # 任务 #1683：agents 畸形（非 list、成员项非 dict）与 pause_guard
    # 同口径——只告警、不拦截、不崩；畸形成员项跳过后继续找有效成员，
    # 正常静默判定不变。
    if not isinstance(agents, list):
        return False, {"warning": "bus_agents agents malformed "
                       f"({type(agents).__name__}), liveness guard skipped"}
    malformed = 0
    for a in agents:
        if not isinstance(a, dict):
            malformed += 1
            continue
        if a.get("name") != assignee:
            continue
        last = a.get("lastSeenAt") or ""
        silent, age = is_silent(last)
        if age is None:
            return False, {"warning": f"no parseable lastSeen for {assignee}, guard skipped"}
        if silent:
            return True, {"agent": assignee, "last_seen": last,
                          "silent_seconds": age,
                          "reason": "member silent over 30 minutes, dispatch blocked"}
        return False, {"agent": assignee, "last_seen": last,
                       "silent_seconds": age}
    warning = f"no agent named {assignee}, liveness guard skipped"
    if malformed:
        warning += f" ({malformed} malformed agent entries skipped)"
    return False, {"warning": warning}
def pause_guard(assignee):
    """停派守门（任务 #363）：读控制台 /api/state，目标成员 dispatchPaused
    为真就停派。控制台读不到或成员不在列表时只告警、不拦截（与用量、
    在岗两道守门的失败口径一致）。返回 (blocked, info)。
    任务 #673：读失败（超时或连接错）时睡 2 秒重试一次，仍失败才按
    现有口径跳过并记 warning；重试成功时按正常路径判定停派与否；
    重试只做一次，不改超时值（10 秒）、不改跳过口径。"""
    state = _UNSET = object()  # 区分读失败与读到 JSON null（任务 #1676）
    last_ex = None
    for attempt in (0, 1):
        try:
            req = urllib.request.Request(CONSOLE + "/api/state", method="GET")
            with OPENER.open(req, timeout=10) as r:
                state = json.loads(r.read().decode())
            break
        except Exception as ex:
            last_ex = ex
            if attempt == 0:
                time.sleep(2)
    if state is _UNSET:
        return False, {"warning": f"console state unreadable ({last_ex}), pause guard skipped"}
    # 任务 #1676：state/agents 畸形（非 dict、agents 非 list、成员项非
    # dict）时只告警、不拦截、不崩，与读不到的口径一致；畸形成员项
    # 跳过后继续找有效成员，正常停派拦截不变。
    if not isinstance(state, dict):
        return False, {"warning": "console state malformed "
                       f"({type(state).__name__}), pause guard skipped"}
    agents = state.get("agents", [])
    if not isinstance(agents, list):
        return False, {"warning": "console state agents malformed "
                       f"({type(agents).__name__}), pause guard skipped"}
    malformed = 0
    for a in agents:
        if not isinstance(a, dict):
            malformed += 1
            continue
        if a.get("name") == assignee:
            if a.get("dispatchPaused") is True:
                return True, {"agent": assignee, "dispatchPaused": True,
                              "reason": "member dispatch paused in console, dispatch blocked"}
            return False, {"agent": assignee, "dispatchPaused": False}
    warning = f"no agent named {assignee} in console state, pause guard skipped"
    if malformed:
        warning += f" ({malformed} malformed agent entries skipped)"
    return False, {"warning": warning}


TITLE_MAX_LEN = 300  # 中转任务标题上限（任务 #363 补充第 7 点，单位：字/字符）

# 任务 #706：高风险任务标记（审批门）。只放正文头，不放标题，
# 避免 300 字截断丢标记；控制台服务端以正文开头带该标记判定待放行任务。
HIGH_RISK_MARK = "【高风险·待放行】"


def mark_high_risk_body(body):
    """--high-risk 打标（任务 #706）：在正文头加标记，空正文时正文即标记。

    在标题截断（prepare_title_body）之后调用：截断可能把「完整标题」
    追加进正文开头，打标放最后一步才能保证标记始终在正文最开头，
    服务端 startsWith 判定才命中。已带标记的正文不再重复加。
    """
    if body.startswith(HIGH_RISK_MARK):
        return body
    return f"{HIGH_RISK_MARK}\n\n{body}" if body else HIGH_RISK_MARK


def prepare_title_body(title, body):
    """标题截断防护（任务 #363 补充第 7 点）。

    返回 (title_out, body_out, truncated)：标题 ≤300 字时原样返回，
    不动正文；超 300 字时标题截到 300 字，并把完整标题全文追加进
    任务正文开头（格式「完整标题：<全文>」另起一段），truncated 为 True。
    与停派守门无关，调用方在守门通过后、建任务前调用。
    """
    if len(title) <= TITLE_MAX_LEN:
        return title, body, False
    truncated = title[:TITLE_MAX_LEN]
    header = f"完整标题：{title}"
    body_out = f"{header}\n\n{body}" if body else header
    return truncated, body_out, True


def check_deliverables(deliverables, work_root, shared_names):
    """纯函数：逐项查拟交付路径是否已存在（任务 #465，取 #464 的实现思路）。

    交付文件写入路径（任务 #680）：成员交付文件用 fleet_ws.py put 写进
    共享区 task-<任务号>/，不用中转 MCP workspace_put_file——两处存储
    不互通，中转自有存储的文件 fleet-ws 读不到，总管验收走 fleet-ws。
    work_root：本地工作树根目录；shared_names：中转共享区文件路径集合。
    返回 [(path, location)]，location 为 "工作树" 或 "共享区"；
    共享区以 .b64 名存放也算同名已存在。只列出已存在的项，
    全部不存在返回 []。
    """
    existing = []
    for path in deliverables:
        if os.path.exists(os.path.join(work_root, path)):
            existing.append((path, "工作树"))
        elif path in shared_names or (path + ".b64") in shared_names:
            existing.append((path, "共享区"))
    return existing


def list_shared_files():
    """读中转共享区文件列表，返回路径名集合（任务 #465）。
    失败时抛异常，由调用方按 fail closed 处理（不建任务）。"""
    data = mcp("workspace_list_files", {"token": _secrets()[1]})
    return {f["path"] for f in data.get("files", [])}


# ---- 派发基线新鲜度核对（任务 #659）----
# 背景：#654 派发时基线是 #651 版 run_tests.py，总管在 18:49 轮
# 直接修的 Python 180 秒默认值不在基线里，成员交付原样部署会
# 把修回退，总管集成时才发现并合并。本层只加在 task 派发流程，
# 位置在三道守门之后、建任务之前；不改用量、在岗、停派、查重
# 四道守门与标题截断，不改 --force 对既有守门的语义（--force
# 不越过本层：本层防的正是滞后基线被原样部署）。
_BASELINE_VERSION_RE = re.compile(r"-v\d+(?=\.[^./]+$)")


def sha256_hex(data):
    """bytes 的 sha256 十六进制摘要。"""
    return hashlib.sha256(data).hexdigest()


def baseline_local_name(baseline_name):
    """共享区基线 .b64 文件名 → 仓库同名文件相对路径：去掉 .b64
    后缀，再去掉文件名里的 -v<数字> 版本标记（fleet_send-v659.py
    → fleet_send.py；无版本标记时原样，如 fleet_send.py.b64 →
    fleet_send.py）。"""
    name = baseline_name
    if name.endswith(".b64"):
        name = name[:-4]
    return _BASELINE_VERSION_RE.sub("", name, count=1)


class AmbiguousBaselineError(ValueError):
    """裸基线名对应多个同名本地文件、且无一能凭内容确定时抛
    出：candidates 为 [{"path": 仓库相对路径, "sha256": ...}]。
    调用方按操作决定：新鲜度核对按滞后处理（exit 7），重放直
    接拒绝（fail closed，绝不猜一个重放）。"""

    def __init__(self, message, candidates):
        super().__init__(message)
        self.candidates = candidates


def find_baseline_candidates(basename, work_root):
    """在工作树里找全部与 basename 同名的文件，返回仓库相对
    路径列表（按目录深度、再按字典序排，确定性顺序）。跳过隐
    藏目录（.git 等）、__pycache__ 与 node_modules。"""
    found = []
    for dirpath, dirnames, filenames in os.walk(work_root):
        dirnames[:] = sorted(
            d for d in dirnames
            if not d.startswith(".") and d not in
            ("__pycache__", "node_modules"))
        if basename in filenames:
            full = os.path.join(dirpath, basename)
            found.append(os.path.relpath(full, work_root))
    found.sort(key=lambda p: (p.count("/"), p))
    return found


def _validate_local_path(local_path):
    """--local-path 只接受仓库内相对路径：拒绝绝对路径与越出
    工作树的 ..，返回统一用 / 分隔的相对路径。不合法抛
    ValueError（调用方 fail closed）。"""
    if not local_path or os.path.isabs(local_path):
        raise ValueError(f"--local-path 须为仓库内相对路径：{local_path!r}")
    parts = local_path.replace("\\", "/").split("/")
    if any(p == ".." for p in parts) or any(p == "" for p in parts):
        raise ValueError(f"--local-path 不得越出仓库：{local_path!r}")
    return "/".join(parts)


def resolve_baseline_local_path(baseline_name, work_root,
                                baseline_bytes=None, local_path=None,
                                for_refresh=False):
    """基线名 → 仓库内本地文件相对路径（任务 #665）。

    优先级：--local-path 显式指定 > 基线名自带子路径 > 裸名消歧。
    裸名（无子路径）时：先按基线内容 sha256 在同名候选中消歧
    ——恰好有内容一致的候选就取它（仓库根旧夹具与 console/ 现
    行版同名时，内容一致的 console/ 文件胜出）；内容无一匹
    配、且只剩一个候选时取该候选（供滞后比对，exit 7）；多个
    候选、无一匹配时抛 AmbiguousBaselineError（重放时 fail
    closed，绝不把仓库根旧夹具重放进版本化基线）。本地文件不
    存在同样抛异常，由调用方 fail closed。
    """
    if local_path is not None:
        rel = _validate_local_path(local_path)
        full = os.path.join(work_root, *rel.split("/"))
        if not os.path.isfile(full):
            raise FileNotFoundError(
                f"--local-path 指向的文件不存在：{rel}")
        return rel
    derived = baseline_local_name(baseline_name)
    if os.path.dirname(derived):
        # 基线名自带子路径：console/server-v71.mjs.b64 →
        # console/server.mjs，直接取用。
        full = os.path.join(work_root, *derived.split("/"))
        if not os.path.isfile(full):
            raise FileNotFoundError(f"仓库里找不到基线对应的本地文件：{derived}")
        return derived
    candidates = find_baseline_candidates(derived, work_root)
    if not candidates:
        raise FileNotFoundError(f"仓库里找不到基线对应的本地文件：{derived}")
    if baseline_bytes is not None:
        baseline_sha = sha256_hex(baseline_bytes)
        matches = []
        for cand in candidates:
            with open(os.path.join(work_root, *cand.split("/")),
                      "rb") as f:
                if sha256_hex(f.read()) == baseline_sha:
                    matches.append(cand)
        if matches:
            if derived in matches:
                return derived
            return matches[0]
    if len(candidates) == 1:
        return candidates[0]
    cand_info = []
    for cand in candidates:
        with open(os.path.join(work_root, *cand.split("/")), "rb") as f:
            cand_info.append({"path": cand,
                              "sha256": sha256_hex(f.read())})
    subdirs = [os.path.dirname(c) for c in candidates
               if os.path.dirname(c)]
    hint = (f"（如 {subdirs[0]}/{baseline_name}）或 --local-path "
            f"显式指定（{subdirs[0]}/{derived}）" if subdirs else
            "或 --local-path 显式指定")
    raise AmbiguousBaselineError(
        f"基线 {baseline_name} 对应多个同名本地文件且无法按内容"
        f"确定（{', '.join(candidates)}），请用子路径基线名"
        f"{hint}",
        cand_info)


def decode_baseline_b64(text):
    """解码共享区基线 .b64 文本，返回 bytes；非法 base64 抛
    ValueError（调用方 fail closed）。空白符忽略。"""
    return base64.b64decode("".join(str(text).split()), validate=True)


def check_baseline_freshness(baseline_name, work_root, read_shared_b64,
                             local_path=None):
    """基线新鲜度核对（纯逻辑，共享区读取由注入的 read_shared_b64
    提供，便于测试桩化）：读共享区基线 .b64 解码后 sha256，与仓
    库当前同名文件比对（本地路径走 #665 的消歧解析）。

    返回 (fresh, info)：info 含 baseline_name、local_name、
    baseline_sha256、local_sha256、baseline_bytes、local_bytes。
    裸名多候选、无一与基线内容一致时按滞后处理（fresh=False，
    info 另含 ambiguous=True 与 candidates 列表，不把仓库根旧
    夹具当成 console 文件的基线）。共享区读不到、解码失败或
    本地文件不存在时抛异常，由调用方按 fail closed 处理（拒绝
    建任务）。"""
    baseline_bytes = decode_baseline_b64(read_shared_b64(baseline_name))
    baseline_sha = sha256_hex(baseline_bytes)
    try:
        local_name = resolve_baseline_local_path(
            baseline_name, work_root, baseline_bytes=baseline_bytes,
            local_path=local_path)
    except AmbiguousBaselineError as ex:
        info = {"baseline_name": baseline_name,
                "local_name": baseline_local_name(baseline_name),
                "baseline_sha256": baseline_sha, "local_sha256": None,
                "baseline_bytes": len(baseline_bytes),
                "local_bytes": None, "ambiguous": True,
                "candidates": ex.candidates}
        return False, info
    with open(os.path.join(work_root, *local_name.split("/")),
              "rb") as f:
        local_bytes = f.read()
    local_sha = sha256_hex(local_bytes)
    info = {"baseline_name": baseline_name, "local_name": local_name,
            "baseline_sha256": baseline_sha, "local_sha256": local_sha,
            "baseline_bytes": len(baseline_bytes),
            "local_bytes": len(local_bytes)}
    return baseline_sha == local_sha, info


def refresh_baseline(baseline_name, work_root, put_shared_b64,
                     read_shared_b64=None, local_path=None):
    """重放最新版基线进共享区：读仓库当前同名文件，base64 编码后
    写回共享区同名 .b64 文件；写回后若提供 read_shared_b64 则立
    即读回核对 sha256，不一致抛异常。

    本地路径走 #665 的消歧解析（--local-path 或子路径基线名优
    先；裸名多候选、无法按共享区现有基线内容确定时直接抛
    AmbiguousBaselineError，绝不把仓库根旧夹具重放进版本化基线）。

    返回 info dict（含 local_name、local_sha256、replayed_sha256、
    bytes）。失败抛异常，由调用方拒绝建任务。"""
    shared_bytes = None
    if read_shared_b64 is not None:
        try:
            shared_bytes = decode_baseline_b64(
                read_shared_b64(baseline_name))
        except Exception:
            shared_bytes = None
    local_name = resolve_baseline_local_path(
        baseline_name, work_root, baseline_bytes=shared_bytes,
        local_path=local_path, for_refresh=True)
    with open(os.path.join(work_root, *local_name.split("/")),
              "rb") as f:
        local_bytes = f.read()
    b64_text = base64.b64encode(local_bytes).decode("ascii")
    put_shared_b64(baseline_name, b64_text)
    info = {"baseline_name": baseline_name, "local_name": local_name,
            "local_sha256": sha256_hex(local_bytes),
            "replayed_sha256": sha256_hex(local_bytes),
            "bytes": len(local_bytes)}
    if read_shared_b64 is not None:
        back = decode_baseline_b64(read_shared_b64(baseline_name))
        back_sha = sha256_hex(back)
        info["readback_sha256"] = back_sha
        if back_sha != info["local_sha256"]:
            raise ValueError(
                f"重放后读回 sha256 不一致：共享区 {back_sha}，"
                f"仓库 {info['local_sha256']}")
    return info


def read_shared_baseline(baseline_name):
    """读共享区基线 .b64 文件原文（base64 文本）。失败抛异常。"""
    data = mcp("workspace_get_file", {"token": _secrets()[1], "path": baseline_name})
    return data["text"]


def put_shared_baseline(baseline_name, b64_text):
    """把 base64 文本写进共享区同名 .b64 文件。失败抛异常。"""
    return mcp("workspace_put_file",
               {"agent": "chovy", "token": _secrets()[1], "path": baseline_name,
                "text": b64_text})


# ---- 标题/主题查重（任务 #571）----
# 背景：#567/#568 事故——交付文件名不同（usage_weekly_report.py vs
# 仓库已有的 weekly_usage_report.py），文件名查重放行，同一主题的
# 任务重复建出。本层只加在交付文件名查重之后、同一守门分支内
# （有 --deliverables 且未 --force 时才跑；不改用量、在岗、停派
# 三道守门与标题截断）。
TOPIC_STOPWORDS = {
    # 无区分度的中文词：单字虚词/动词与通用词。分词后剩下的才算主题词。
    "的", "地", "得", "了", "着", "过", "是", "有", "要", "去", "来",
    "做", "改", "修", "加", "新", "请", "帮", "给", "把", "被", "和",
    "与", "或", "在", "上", "下", "一", "个", "第", "号", "版", "次",
    "任务", "脚本", "算", "写", "补", "查", "读", "传", "发", "跑",
    # “测试”太通用：仓库里到处是 test* 文件，单凭它会误撞一片；
    # 具体词（压力、385 等）仍可定位主题（总管 2026-12-07 补）。
    "测试",
    # “自动”太通用：自动改派、自动读回等旧活到处是，单凭它会误撞
    # 一片（任务 #602：标题「自动改派前先发进度问询」因此被拦）；
    # 具体词（改派、进度问询等）仍可定位主题。未选多词相交方案：
    # 那会改动所有主题的命中语义、可能漏拦真重复，停用词只收
    # 一个通用词、改动最小，与 #571 的“测试”/test 同款。
    "自动",
    # “其余”太通用：任务 #708 补“折叠”进同义词表后，分词会把
    # “其余折叠”切成“其余”+“折叠”；“其余”本身是泛指词，单
    # 凭它会误撞一切含“其余”的标题，收进停用词、只留“折叠”
    # 定位主题。
    "其余",
}
# 中文主题词到英文同义词：仓库文件名与 docstring 多为英文，
# 没有这张表中文标题永远撞不上英文文件名（#567 的教训）。
# 只收 fleet 常见词；未收录的中文词仍按原词参与匹配。
TOPIC_SYNONYMS = {
    "用量": {"usage"}, "周报": {"weekly", "report"}, "邮件": {"mail", "email"},
    "冒烟": {"smoke"}, "控制台": {"console"}, "成员": {"member", "agent"},
    "头像": {"avatar"}, "告警": {"alert"}, "派发": {"dispatch"},
    "查重": {"dupcheck", "duplicate", "check"}, "验收": {"acceptance"},
    "模板": {"template"}, "评审": {"review"}, "报告": {"report"},
    "修复": {"fix"}, "界面": {"ui", "frontend"},
    "服务端": {"server", "backend"}, "归档": {"archive"},
    "看门狗": {"watchdog"}, "守听": {"watch"}, "在岗": {"liveness"},
    "停派": {"pause"}, "回写": {"writeback"}, "诊断": {"diagnostic"},
    "快照": {"snapshot"}, "心跳": {"heartbeat"}, "时间线": {"timeline"},
    "详情页": {"detail"}, "总览": {"overview"}, "轮次": {"round"},
    # 任务 #708：计数/摘要是 #701 标题里的领域通用词（见下
    # TOPIC_GENERIC_TERMS），折叠是区分动作（非通用）。三词
    # 本轮新进同义词表：分词切出干净主题词（否则“计数”虽能切
    # 出、“摘要”却埋进长词、“折叠”埋进“其余折叠”），改述重
    # 复仍能撞上折叠/collapse。
    "计数": {"count"}, "摘要": {"summary"}, "折叠": {"collapse"},
    "自查": {"selfcheck"}, "定位": {"locate"}, "根因": {"rootcause"},
    "去重": {"dedupe"}, "预检": {"precheck"}, "静默": {"silent"},
    "历史": {"history"}, "曲线": {"curve"}, "导出": {"export"},
    "报表": {"report"}, "上传": {"upload"}, "冲突": {"conflict"},
    "防护": {"guard"}, "版本": {"version"}, "保留": {"retain"},
    "搜索": {"search"}, "文件": {"file"}, "备份": {"backup"},
    "恢复": {"restore"}, "演练": {"drill"}, "核对": {"verify"},
    "瘦身": {"slim"}, "压力": {"stress"}, "协同": {"collab"},
    "演示": {"demo"}, "偶发": {"flaky"}, "失败": {"failure"},
    # 任务 #1586：扫描是 #724 注释明列的核心词（非通用），但此前
    # 无英文同义词，中文标题撞不上 scan 文件名（共享区 1956 件中
    # 17 件文件名含 scan token，与核心词心跳 heartbeat 5 件同量级）；
    # 补映射后「控制台扫描」对 console-scan.html 以 scan 命中。
    "扫描": {"scan"},
}
# 主题词里剔掉的通用英文 token：扩展名、通用词，留着会误撞一片。
TOPIC_GENERIC_EN = {
    "py", "txt", "md", "js", "mjs", "sh", "html", "json", "yml", "yaml",
    "script", "file", "task", "the", "a", "an",
    # test：与中文“测试”同理，单凭它会误撞仓库里所有 test* 文件
    # （总管 2026-12-07 补）。
    "test",
    # automatic：与中文“自动”同理（任务 #602），单凭它会误撞
    # 所有自动改派/自动读回相关文件与任务。
    "automatic",
    # bus：与 test/automatic 同理（任务 #645）：bus_send、
    # bus_create_task、bus_list_tasks、bus_inbox 等接口名与大
    # 量标题里都有 bus，单凭它会误撞一片——本轮 #644 派发时
    # 标题「bus_list_tasks 分页」因此命中 #404/#375 被拦 exit 6。
    # bus_list_tasks：一并收录（分词时下划线已切分，实际命中项
    # 是 bus；全名留档，防将来分词口径变化）。具体词（分页、
    # limit、offset 等）仍可定位主题。
    "bus", "bus_list_tasks",
}
# 任务 #698：不单独构成命中的通用主题词（英文原词 + 中文原词 +
# 同义词映射的展开词）。与 TOPIC_GENERIC_EN 不同：那里的词在
# extract_topic_words 里直接剔掉（test/automatic/bus 等）；这里
# 的词保留在主题词集里——它们仍参与“与非通用词组合命中”的判
# 定与命中摘要，只是不再单独（无论单用还是多词通用组合）构成
# 命中。界面→{ui, frontend}、用量→{usage}、成员→{member, agent}
# 均出自 TOPIC_SYNONYMS，收齐三方写法。
# 任务 #708（选修法 a，见模块头）：告警/总览领域通用词扩进本
# 集——告警→{alert}、总览→{overview} 均出自 TOPIC_SYNONYMS；
# 计数→{count}、摘要→{summary} 是本轮新补的同义词映射，收齐
# 三方写法。背景：#701 首派标题「UI：总览页告警摘要区只留最
# 高等级＋计数，其余折叠」被拦，命中全是 alert/overview/告警/
# 总览/计数这类单领域通用词（共享区 69 个文件名含 alert、19 个
# 含 overview，近 30 天 #245/#246/#213 等只含 alert/告警，无
# 一是“总览页告警摘要折叠”本身）。折叠/collapse 是区分动作，
# 不进本集。未选修法 (b)（须 ≥2 个不同非通用概念）：那会改动
# 所有主题的命中语义、可能漏拦真重复（#698 同款理由）。
TOPIC_GENERIC_TERMS = {
    "ui", "frontend", "界面",
    "usage", "用量",
    "member", "agent", "成员",
    "alert", "overview", "告警", "总览",
    "count", "计数", "summary", "摘要",
    # 任务 #724（修法 a，扩通用词）：#716/#717/#718/#719 四次首派
    # 都被主题查重拦下，命中全是领域通用词与工具名——控制台/
    # console（产品名，数百个共享区文件含 console）、fleet/send/
    # check/topic（fleet_send 与 --check-topic 自身的工具名）、
    # precheck/预检（夹具预检阶段词）、asof（用量台账字段名）、
    # 台账（用量台账领域词）、夹具（测试夹具，同“测试”停用词理）、
    # 覆盖（覆盖率概念词）、返工（返工流程词，同“测试”/“自动”理）。
    # 三方写法收齐：控制台→{console}、预检→{precheck}、
    # 查重→{dupcheck, duplicate, check} 均出自 TOPIC_SYNONYMS。
    # 另补版本号 token 跳过（见 extract_topic_words），其余不动；
    # 核心词（如扫描、心跳、周报/report）仍可定位主题、真重复照样拦。
    "console", "控制台",
    "fleet", "send", "check", "topic",
    "dupcheck", "duplicate", "查重",
    "precheck", "预检",
    "asof", "台账", "夹具", "覆盖", "返工",
}


def _topic_match_is_hit(matched):
    """任务 #698：一次候选匹配是否构成命中——matched 里至少含
    一个非通用主题词。只含通用词的匹配（单用或多词组合）都不
    算命中。"""
    return any(term not in TOPIC_GENERIC_TERMS for term in matched)


def summarize_topic_hits(repo_hits, task_hits, repo_generic, task_generic):
    """任务 #698：主题查重命中摘要（进派发日志 topic_check）。
    topic_hits 是会拦下派发的命中；generic_only 是只含通用词
    的候选——旧口径下会命中、新口径下放行，只记条数与前 5 个
    例子，不把上百条全写进日志。"""
    examples = (
        [{"type": "repo", "path": p, "where": w, "matched": m}
         for p, w, m in repo_generic[:3]] +
        [{"type": "task", "id": i, "title": t, "matched": m}
         for i, t, m in task_generic[:2]])
    return {
        "topic_hits": (
            [{"type": "repo", "path": p, "where": w, "matched": m}
             for p, w, m in repo_hits] +
            [{"type": "task", "id": i, "title": t, "matched": m}
             for i, t, m in task_hits]),
        "generic_only": {
            "repo_count": len(repo_generic),
            "task_count": len(task_generic),
            "examples": examples,
        },
    }
_CJK = re.compile(r"[\u4e00-\u9fff]+")
_ASCII_WORD = re.compile(r"[A-Za-z0-9]+")
# 任务 #724：版本号 token（v82/v83 之类）不是主题词，提词时跳过。
_TOPIC_VERSION_RE = re.compile(r"v\d+$")


def _segment_cjk(run):
    """中文串按同义词表最长匹配切词；停用词作分隔符跳过；未命中词表
    的连续片段 ≥2 字保留为主题词、单字丢弃（多为虚词/动词）。"""
    vocab = set(TOPIC_SYNONYMS)
    words, i = [], 0
    while i < len(run):
        matched = None
        for n in (4, 3, 2):
            if i + n <= len(run) and run[i:i + n] in vocab:
                matched = run[i:i + n]
                break
        if matched:
            words.append(matched)
            i += len(matched)
            continue
        if run[i:i + 2] in TOPIC_STOPWORDS:
            i += 2
            continue
        if run[i] in TOPIC_STOPWORDS:
            i += 1
            continue
        j = i
        while j < len(run):
            if any(run[j:j + n] in vocab for n in (4, 3, 2)
                   if j + n <= len(run)):
                break
            if run[j:j + 2] in TOPIC_STOPWORDS or run[j] in TOPIC_STOPWORDS:
                break
            j += 1
        if j - i >= 2:
            words.append(run[i:j])
        i = j
    return words


def extract_topic_words(title):
    """从任务标题提主题词集合（中文原词 + 英文同义词 + ASCII 词）。
    停用词剔掉；无主题词时返回空集，调用方按“无命中”处理。"""
    terms = set()
    text = (title or "").lower()
    for run in _CJK.findall(text):
        for word in _segment_cjk(run):
            if word in TOPIC_STOPWORDS:
                continue
            terms.add(word)
            terms |= TOPIC_SYNONYMS.get(word, set())
    for token in _ASCII_WORD.findall(text):
        if len(token) < 2 or token.isdigit():
            continue
        if token in TOPIC_GENERIC_EN:
            continue
        if _TOPIC_VERSION_RE.match(token):
            continue
        terms.add(token)
    return terms


def filename_tokens(path):
    """仓库文件路径切成比对用 token：去 .b64 后缀，按非字母数字切分，
    剔扩展名与通用词。"""
    name = os.path.basename(path)
    if name.endswith(".b64"):
        name = name[:-4]
    tokens = set()
    for token in re.split(r"[^A-Za-z0-9]+", name.lower()):
        if len(token) < 2 or token in TOPIC_GENERIC_EN:
            continue
        tokens.add(token)
    return tokens


def _first_lines_text(path, max_lines=3, max_chars=500):
    try:
        with open(path, encoding="utf-8", errors="ignore") as f:
            lines = []
            for _ in range(max_lines):
                line = f.readline()
                if not line:
                    break
                lines.append(line)
            return "".join(lines)[:max_chars].lower()
    except Exception:
        return ""


TOPIC_REPO_EXTS = {".py", ".mjs", ".js", ".sh", ".html"}
TOPIC_REPO_MAX_FILES = 500


def _topic_repo_candidates(topic_terms, work_root, shared_names,
                           exclude_basenames=None):
    """任务 #698：check_topic_repo 的候选枚举（不做命中判定）。
    返回全部主题词有重合的候选 [(path, location, sorted(matched))]，
    顺序与旧版 hits 一致（先共享区、后工作树）。"""
    candidates = []
    if not topic_terms:
        return candidates
    exclude = set(exclude_basenames or [])
    for path in sorted(shared_names):
        base = os.path.basename(path)
        if base.endswith(".b64"):
            base = base[:-4]
        if base in exclude:
            continue
        matched = sorted(topic_terms & filename_tokens(path))
        if matched:
            candidates.append((path, "共享区", matched))
    count = 0
    for root, dirs, files in os.walk(work_root):
        dirs[:] = [d for d in dirs
                   if not d.startswith(".") and d != "__pycache__"
                   and d != "node_modules"]
        for name in sorted(files):
            if name in exclude:
                continue
            if os.path.splitext(name)[1].lower() not in TOPIC_REPO_EXTS:
                continue
            count += 1
            if count > TOPIC_REPO_MAX_FILES:
                break
            full = os.path.join(root, name)
            rel = os.path.relpath(full, work_root)
            matched = sorted(topic_terms & filename_tokens(name))
            if not matched:
                head = _first_lines_text(full)
                matched = sorted(t for t in topic_terms if t and t in head)
            if matched:
                candidates.append((rel, "工作树", matched))
    return candidates


def check_topic_repo(topic_terms, work_root, shared_names,
                     exclude_basenames=None):
    """纯函数：查仓库现有同主题脚本。工作树扫脚本文件（文件名 token
    重合，或首 3 行 docstring/注释含主题词）；共享区只比文件名
    （读内容成本太高，且 .b64 需解码）。exclude_basenames 是拟交付
    文件的文件名集合：改脚本本身时仓库里那个同名脚本是被改对象、
    不是重复实现，不算命中（否则 #571 这类改脚本任务会被自己的
    检查拦住）。任务 #698：只含通用主题词（ui/usage/member/agent
    及其同义词映射；#708 再加 alert/overview/告警/总览/计数/摘要
    领域通用词）的匹配不构成命中，须至少含一个非通用主题词。
    返回 [(path, location, sorted(matched_terms))]。"""
    return [c for c in _topic_repo_candidates(
        topic_terms, work_root, shared_names, exclude_basenames)
        if _topic_match_is_hit(c[2])]


def check_topic_repo_generic_only(topic_terms, work_root, shared_names,
                                  exclude_basenames=None):
    """任务 #698：与 check_topic_repo 互补——只返回“只含通用主题词”
    的候选（旧口径下会命中、新口径下放行），供命中摘要计数用。
    返回 [(path, location, sorted(matched_terms))]。"""
    return [c for c in _topic_repo_candidates(
        topic_terms, work_root, shared_names, exclude_basenames)
        if not _topic_match_is_hit(c[2])]


TOPIC_RECENT_DAYS = 30


def list_recent_tasks(days=TOPIC_RECENT_DAYS, now=None):
    """读中转任务列表，返回近 days 天内、未取消的任务
    [(id, title, createdAt)]。读不到抛异常，由调用方 fail closed。"""
    data = mcp("bus_list_tasks", {"token": _secrets()[1]})
    now = now or datetime.now(timezone.utc)
    cutoff = now - timedelta(days=days)
    recent = []
    for t in data.get("tasks", []):
        if t.get("status") == "cancelled":
            continue
        try:
            created = datetime.fromisoformat(
                str(t.get("createdAt", "")).replace("Z", "+00:00"))
        except Exception:
            continue
        if created >= cutoff:
            recent.append((t.get("id"), t.get("title", ""),
                           t.get("createdAt", "")))
    return recent


def _topic_task_candidates(topic_terms, tasks):
    """任务 #698：check_topic_tasks 的候选枚举（不做命中判定）。
    返回全部主题词有重合的候选 [(id, title, sorted(matched))]。"""
    candidates = []
    if not topic_terms:
        return candidates
    for task_id, title, _created in tasks:
        matched = sorted(topic_terms & extract_topic_words(title))
        if matched:
            candidates.append((task_id, title, matched))
    return candidates


def check_topic_tasks(topic_terms, tasks):
    """纯函数：查近 30 天已派任务，标题主题词重合即命中。
    任务 #698：只含通用主题词（ui/usage/member/agent 及其同义
    词映射；#708 再加 alert/overview/告警/总览/计数/摘要领域
    通用词）的匹配不构成命中，须至少含一个非通用主题词。
    返回 [(id, title, sorted(matched_terms))]。"""
    return [c for c in _topic_task_candidates(topic_terms, tasks)
            if _topic_match_is_hit(c[2])]


def check_topic_tasks_generic_only(topic_terms, tasks):
    """任务 #698：与 check_topic_tasks 互补——只返回“只含通用主题词”
    的候选（旧口径下会命中、新口径下放行），供命中摘要计数用。
    返回 [(id, title, sorted(matched_terms))]。"""
    return [c for c in _topic_task_candidates(topic_terms, tasks)
            if not _topic_match_is_hit(c[2])]


def run_topic_check(title, work_root, shared_names=None, recent=None,
                    exclude_basenames=None):
    """任务 #718：主题查重两路的纯计算（--check-topic 干跑的口径，
    与 task 派发时同一批纯函数、同一命中判定；只读不写）。
    shared_names：共享区文件路径集合；recent：近 30 天任务
    [(id, title, createdAt)]；exclude_basenames：拟交付文件名
    集合（干跑无交付文件时为 None）。返回 dict：title、
    topic_terms（排序后）、repo_hits / task_hits（会拦下派发的
    命中）、repo_generic / task_generic（只含通用词的放行候选）。"""
    topic_terms = extract_topic_words(title)
    repo_cands = _topic_repo_candidates(
        topic_terms, work_root, shared_names or set(), exclude_basenames)
    task_cands = _topic_task_candidates(topic_terms, recent or [])
    return {
        "title": title,
        "topic_terms": sorted(topic_terms),
        "repo_hits": [c for c in repo_cands
                      if _topic_match_is_hit(c[2])],
        "repo_generic": [c for c in repo_cands
                         if not _topic_match_is_hit(c[2])],
        "task_hits": [c for c in task_cands
                      if _topic_match_is_hit(c[2])],
        "task_generic": [c for c in task_cands
                         if not _topic_match_is_hit(c[2])],
    }


# ---- 派发超时自动读回确认（任务 #573）----
# 背景：#495 与 #567 派发时 #568——bus_create_task 调用超时但任务
# 实际已建出，现行办法靠总管人工读中转确认是否已建出再决定是否
# 重派，靠人记、会漏。本层只动派发调用与超时处理：调用抛异常
# （超时/响应丢失）时立即读中转任务表确认，不动用量、在岗、停派、
# 查重四道守门与标题截断。
CREATE_CONFIRM_WINDOW_S = 120  # 建任务确认窗：落地可见延迟实测中位0.82s、P99约6.1s（2026-12-15 #1498），120s为P99约20倍；再宽则真故障发现慢。
CREATE_CONFIRM_SKEW_S = 60  # 时钟偏差容差：两端实测偏差约1s（2026-12-15 #1498），60倍余量覆盖NTP抖动；再大同题误认窗口过宽。
# 任务 #579：读回确认失败后的重试间隔（与 #484 同法：睡几秒再
# 重试一次，应对组网代理瞬断）。
CREATE_CONFIRM_RETRY_DELAY_S = 5


def confirm_created_task(title, assignee, since, now=None):
    """读回确认：按标题加创建时间窗口查中转任务表。

    since：本次派发调用开始时间（aware datetime）。
    now：读回时间，缺省为当前时间；只用于窗口上限的参考。
    匹配条件：标题精确相等、assignee 相等、status 不是 cancelled、
    createdAt 落在 [since - 60 秒, since + 300 秒] 内。
    返回最新的一条匹配任务 dict，无匹配返回 None；读不到任务表
    时抛异常，由调用方按“读回失败、请人工核对”处理。
    """
    data = mcp("bus_list_tasks", {"token": _secrets()[1]})
    now = now or datetime.now(timezone.utc)
    window_start = since - timedelta(seconds=CREATE_CONFIRM_SKEW_S)
    # 窗口上限以 since 为锚（300 秒），同时不超出读回时间 + 60 秒
    # （任务不可能在读回之后才建出）；超出窗口的同标题旧任务
    # 不是本次建出的，不算命中。
    window_end = min(since + timedelta(seconds=CREATE_CONFIRM_WINDOW_S),
                     now + timedelta(seconds=CREATE_CONFIRM_SKEW_S))
    # 任务 #1683：任务表整体畸形（非 dict、tasks 非 list）按“读不到”
    # 抛异常走人工核对，绝不回 None 冒充未建出（防重复派发）；单条
    # 畸形任务项跳过，naive createdAt 无法与窗口比较同样跳过。
    if not isinstance(data, dict) or not isinstance(data.get("tasks"), list):
        raise RuntimeError("bus_list_tasks response malformed, "
                           "cannot confirm created task")
    matches = []
    for t in data["tasks"]:
        if not isinstance(t, dict):
            continue
        if t.get("title") != title:
            continue
        if t.get("assignee") != assignee:
            continue
        if t.get("status") == "cancelled":
            continue
        try:
            created = datetime.fromisoformat(
                str(t.get("createdAt", "")).replace("Z", "+00:00"))
        except Exception:
            continue
        if created.tzinfo is None:
            continue
        if window_start <= created <= window_end:
            matches.append(t)
    if not matches:
        return None
    matches.sort(key=lambda t: str(t.get("createdAt", "")))
    return matches[-1]


def create_task(title, body, assignee, since=None, transcript=None):
    """建任务，超时/响应丢失时自动读回确认（任务 #573，#579 加一次重试）。

    成功返回 bus_create_task 的结果 dict；调用抛异常时读回确认：
    已建出返回已建出任务 dict（附加 timeout_confirmed=True 与
    dispatch_error），并在 stderr 打印任务号与状态；未建出打印
    JSON 错误并 SystemExit(1)；读回本身失败睡几秒重试一次
    （任务 #579，与 #484 同法），重试成功同样按已建出处理，
    两次读回都失败才打印 JSON 错误（含“请人工核对”提示）并
    SystemExit(1)。不重复调用建任务。

    transcript（任务 #590）：可选 dict，调用经过会填进去，供
    调用方写派发日志：create_response（成功时的原始响应）、
    dispatch_error（调用异常文本）、confirm_attempts（每次读回
    尝试的 {attempt, ok, found_task_id, found_status, error,
    duration_s}）、outcome（created | timeout_confirmed |
    not_created | confirm_failed）、task_id、status，
    manual_check_hint（两次读回都失败时的人工核对提示）。
    不传则不记录，旧调用方式不受影响。
    """
    started = since or datetime.now(timezone.utc)
    if transcript is not None:
        transcript.setdefault("confirm_attempts", [])
        transcript.setdefault("create_response", None)
        transcript.setdefault("dispatch_error", None)
        transcript.setdefault("outcome", None)
        transcript.setdefault("task_id", None)
        transcript.setdefault("status", None)
    try:
        result = mcp("bus_create_task", {"agent": "chovy", "token": _secrets()[1],
                                         "title": title, "body": body,
                                         "assignee": assignee})
        if transcript is not None:
            transcript["create_response"] = result
            transcript["outcome"] = "created"
            transcript["task_id"] = result.get("id")
            transcript["status"] = result.get("status")
        return result
    except Exception as ex:
        if transcript is not None:
            transcript["dispatch_error"] = str(ex)
        print(f"派发调用超时或响应丢失：{ex}，正在读回确认…",
              file=sys.stderr)
        found = None
        confirm_error = None
        for attempt in range(2):
            attempt_started = datetime.now(timezone.utc)
            try:
                found = confirm_created_task(title, assignee, started)
                confirm_error = None
                if transcript is not None:
                    transcript["confirm_attempts"].append({
                        "attempt": attempt + 1, "ok": True,
                        "found_task_id": found.get("id") if found else None,
                        "found_status": found.get("status") if found else None,
                        "duration_s": round(
                            (datetime.now(timezone.utc) - attempt_started
                             ).total_seconds(), 3)})
                break
            except Exception as rex:
                confirm_error = rex
                if transcript is not None:
                    transcript["confirm_attempts"].append({
                        "attempt": attempt + 1, "ok": False,
                        "error": str(rex),
                        "duration_s": round(
                            (datetime.now(timezone.utc) - attempt_started
                             ).total_seconds(), 3)})
                if attempt == 0:
                    print(f"读回确认失败（{rex}），"
                          f"{CREATE_CONFIRM_RETRY_DELAY_S} 秒后重试一次…",
                          file=sys.stderr)
                    time.sleep(CREATE_CONFIRM_RETRY_DELAY_S)
        if confirm_error is not None:
            if transcript is not None:
                transcript["outcome"] = "confirm_failed"
                transcript["manual_check_hint"] = (
                    "请人工核对中转任务表，确认任务是否已建出，"
                    "避免重复派发")
            print(json.dumps(
                {"error": f"派发调用超时/响应丢失后读回失败两次（{confirm_error}），"
                          "请人工核对中转任务表，确认任务是否已建出，"
                          "避免重复派发",
                 "dispatch_error": str(ex), "confirm_error": str(confirm_error),
                 "title": title, "assignee": assignee},
                ensure_ascii=False))
            raise SystemExit(1)
        if found is None:
            if transcript is not None:
                transcript["outcome"] = "not_created"
            print(json.dumps(
                {"error": "派发调用超时/响应丢失，读回未发现同标题任务，"
                          "任务未建出",
                 "dispatch_error": str(ex),
                 "title": title, "assignee": assignee},
                ensure_ascii=False))
            raise SystemExit(1)
        print(f"已确认任务已建出：#{found.get('id')}（"
              f"{found.get('status')}），未重复建任务",
              file=sys.stderr)
        if transcript is not None:
            transcript["outcome"] = "timeout_confirmed"
            transcript["task_id"] = found.get("id")
            transcript["status"] = found.get("status")
        return {**found, "timeout_confirmed": True,
                "dispatch_error": str(ex)}


hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：HTTPS_PROXY 里的凭证会轮换，带着它发
# 请求会在凭证过期后被拒（2026-12-09 22:49 轮定位：大 PUT 间歇失败
# 不是请求体尺寸问题，是代理凭证过期；无凭证的请求始终通过）。
# 只取 host，绝不把 userinfo 带进代理 URL（urllib 会把它转成
# Proxy-Authorization 头）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))


class RelayResponseError(Exception):
    """中转返回空响应/非 JSON/结构异常（任务 #835；fleet_file.py #525 同款）。

    结构化错误：.tool 为调用名；.kind 为情形（empty_response /
    malformed_response / non_json_result / relay_error /
    transport_error）；.raw 为原始响应前 200 字。调用方据此区分
    “未执行”与“已执行但响应丢了”，不再收到裸 JSONDecodeError。
    """

    def __init__(self, tool, kind, message, raw=""):
        super().__init__(message)
        self.tool = tool
        self.kind = kind
        self.raw = (raw or "")[:200]


def mcp(name, args, timeout=30):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": _secrets()[0], "x-agent-token": _secrets()[1]})
    try:
        with OPENER.open(req, timeout=timeout) as r:
            raw = r.read().decode(errors="replace")
    except (urllib.error.URLError, TimeoutError, socket.timeout,
            http.client.HTTPException) as ex:
        # 超时/断连：写操作可能已在中转落地，调用方无法从响应判断，
        # 统一报结构化错误（不抛裸 URLError/超时异常）。
        raise RelayResponseError(
            name, "transport_error",
            "transport error calling %s: %s (the call may already have "
            "executed on the relay; outcome unknown)" % (name, ex),
            "") from None
    if not raw.strip():
        raise RelayResponseError(
            name, "empty_response",
            "empty response from relay for %s" % name, raw)
    try:
        d = json.loads(raw)
        text = d["result"]["content"][0]["text"]
    except (ValueError, KeyError, IndexError, TypeError) as ex:
        raise RelayResponseError(
            name, "malformed_response",
            "malformed response from relay for %s: %s; response starts "
            "with %r" % (name, ex, raw[:200]), raw) from None
    if d["result"].get("isError"):
        raise RelayResponseError(
            name, "relay_error",
            "relay error for %s: %s" % (name, text[:500]), text)
    try:
        return json.loads(text)
    except ValueError:
        raise RelayResponseError(
            name, "non_json_result",
            "non-JSON result from relay for %s: %r" % (name, text[:200]),
            text) from None


# ---- 派发调用全量日志留存（任务 #590）----
# 每条 task 派发调用追加一条记录进仓库根的 dispatch-transcript.jsonl
# （不入库，.gitignore 补一行忽略规则）。只写本地文件，不发中转；
# 日志写失败或 headSeq 读不到时不阻塞派发、不改退出码。
TRANSCRIPT_FILENAME = "dispatch-transcript.jsonl"
TRANSCRIPT_GITIGNORE_LINE = "dispatch-transcript.jsonl"
# 任务 #609：派发调用全链路日志的新文件名，与 transcript 并行。
DISPATCH_LOG_FILENAME = "dispatch-log.jsonl"
DISPATCH_LOG_GITIGNORE_LINE = "dispatch-log.jsonl"
HEADSEQ_TIMEOUT_S = 5
_SENSITIVE_KEY_RE = re.compile(
    r"token|secret|passwd|password|api[-_]?key|auth|credential",
    re.IGNORECASE)


def transcript_path():
    """日志文件路径：缺省为脚本所在目录（仓库根）的
    dispatch-transcript.jsonl；测试可用 FLEET_TRANSCRIPT_FILE
    环境变量指到临时文件（与 FLEET_USAGE_FILE 同法）。"""
    return os.environ.get("FLEET_TRANSCRIPT_FILE") or os.path.join(
        HERE, TRANSCRIPT_FILENAME)


def dispatch_log_path():
    """任务 #609：新日志文件路径，缺省为脚本所在目录（仓库根）
    的 dispatch-log.jsonl；测试可用 FLEET_DISPATCH_LOG_FILE
    环境变量指到临时文件（与 FLEET_TRANSCRIPT_FILE 同法）。"""
    return os.environ.get("FLEET_DISPATCH_LOG_FILE") or os.path.join(
        HERE, DISPATCH_LOG_FILENAME)


_REDACT_CACHE = {"stamp": None, "secrets": ()}


def _current_secrets():
    """脱敏集合 = 延迟读缓存 _secrets() ∪ 按当前凭证文件重读值
    （#1237 纵深：凭证轮换/环境切换后旧全局脱不掉新令牌）。
    按凭证文件路径+mtime+大小缓存；重读失败只回全局，不抛异常。"""
    secrets = set(_secrets())
    try:
        files = _bus_credential_files()
        stamp = tuple(
            (f, os.stat(f).st_mtime_ns, os.stat(f).st_size) for f in files)
        if _REDACT_CACHE["stamp"] != stamp:
            _REDACT_CACHE["secrets"] = _read_bus_credentials()
            _REDACT_CACHE["stamp"] = stamp
        secrets.update(_REDACT_CACHE["secrets"])
    except Exception:
        pass
    return [s for s in secrets if s]


def _redact_text(text):
    """把文本里出现的令牌原文替换掉。令牌只来自密钥文件、从不进
    命令参数；这里是纵深防御：万一正文/参数里夹带了令牌原文，
    也不让它落进日志。"""
    if not isinstance(text, str):
        return text
    for secret in _current_secrets():
        if secret in text:
            text = text.replace(secret, "[REDACTED]")
    return text


def sanitize_for_transcript(value):
    """递归清洗一条记录：键名含 token/secret/password/api-key/
    auth/credential 的值记为 [REDACTED]；字符串里的令牌原文同
    样替换。只处理 dict/list/str/数值等 JSON 友好类型。"""
    if isinstance(value, dict):
        return {k: ("[REDACTED]" if _SENSITIVE_KEY_RE.search(str(k))
                    else sanitize_for_transcript(v))
                for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [sanitize_for_transcript(v) for v in value]
    if isinstance(value, str):
        return _redact_text(value)
    return value


def read_head_seq():
    """读一次中转 headSeq：GET /api/events?limit=1（任务 #378 起
    该接口返回 headSeq）。读不到（网络/解析失败）返回 None，
    不抛异常、不阻塞派发。"""
    try:
        req = urllib.request.Request(
            BASE + "/api/events?limit=1&agent=chovy",
            headers={"x-bus-key": _secrets()[0], "x-agent-token": _secrets()[1]})
        with OPENER.open(req, timeout=HEADSEQ_TIMEOUT_S) as r:
            data = json.loads(r.read().decode())
        head = data.get("headSeq")
        return int(head) if head is not None else None
    except Exception:
        return None


def ensure_log_ignored(path, line):
    """保证日志文件不入库：与日志文件同目录的 .gitignore 里补
    一行忽略规则（已有则不动）。尽力而为，失败返回 False，
    不抛异常。"""
    try:
        gitignore = os.path.join(os.path.dirname(os.path.abspath(path)),
                                 ".gitignore")
        if os.path.exists(gitignore):
            content = open(gitignore, encoding="utf-8",
                           errors="ignore").read()
            if any(l.strip() == line for l in content.splitlines()):
                return True
            sep = "" if (not content or content.endswith("\n")) else "\n"
            with open(gitignore, "a", encoding="utf-8") as f:
                f.write(sep + line + "\n")
        else:
            with open(gitignore, "w", encoding="utf-8") as f:
                f.write(line + "\n")
        return True
    except Exception:
        return False


def ensure_transcript_ignored(path):
    """保证日志文件不入库：与日志文件同目录的 .gitignore 里补
    一行 dispatch-transcript.jsonl（已有则不动）。尽力而为，
    失败返回 False，不抛异常。"""
    return ensure_log_ignored(path, TRANSCRIPT_GITIGNORE_LINE)


def _append_log_file(path, gitignore_line, record):
    """把一条已清洗记录追加进指定日志文件（先清洗令牌，再补
    .gitignore）。任何失败都只返回 False，不抛异常、不阻塞派发。
    任务 #609：transcript 与 dispatch-log 共用这一条写入路径，
    不另起重复的日志写入逻辑。"""
    try:
        clean = sanitize_for_transcript(record)
        line = json.dumps(clean, ensure_ascii=False)
        ensure_log_ignored(path, gitignore_line)
        with open(path, "a", encoding="utf-8") as f:
            f.write(line + "\n")
        return True
    except Exception:
        return False


def append_transcript(record):
    """追加一条记录进日志文件（先清洗令牌，再补 .gitignore）。
    任何失败都只返回 False，不抛异常、不阻塞派发。"""
    return _append_log_file(transcript_path(),
                            TRANSCRIPT_GITIGNORE_LINE, record)


def append_dispatch_log(record):
    """任务 #609：把同一条记录追加进 dispatch-log.jsonl（先清
    洗令牌，再补 .gitignore）。与 append_transcript 共用
    _append_log_file，不另起重复的写入逻辑；任何失败都只返回
    False，不抛异常、不阻塞派发。"""
    return _append_log_file(dispatch_log_path(),
                            DISPATCH_LOG_GITIGNORE_LINE, record)


# ---- --force 越过审计记录（任务 #749）----
# 背景见模块 docstring：--force 越过主题查重的理由只散在 STATUS.md
# 文字里，下一次扩通用词表时无据可查。本节只读写仓库根的
# fleet_send_overrides.jsonl（一行一条 JSON），不碰派发流程与守门。
OVERRIDES_FILENAME = "fleet_send_overrides.jsonl"
OVERRIDES_GITIGNORE_LINE = "fleet_send_overrides.jsonl"


def overrides_path():
    """越过记录文件路径：缺省为脚本所在目录（仓库根）的
    fleet_send_overrides.jsonl；测试可用 FLEET_OVERRIDES_FILE
    环境变量指到临时文件（与 FLEET_TRANSCRIPT_FILE 同法）。"""
    return os.environ.get("FLEET_OVERRIDES_FILE") or os.path.join(
        HERE, OVERRIDES_FILENAME)


def build_override_record(title, repo_hits, task_hits, reason, at=None):
    """拼一条越过记录：at（UTC ISO）、title、repo_hits（[{path,
    where, matched}]，--check-topic 输出同款）、task_hits（[{id,
    title, matched}]）、reason（--override-reason 的值，未传记空
    字符串）。只含已打印过的命中摘要，不含令牌。"""
    stamp = at or datetime.now(timezone.utc)
    return {
        "at": stamp.isoformat().replace("+00:00", "Z"),
        "title": title,
        "repo_hits": [{"path": p, "where": w, "matched": list(m)}
                      for p, w, m in repo_hits],
        "task_hits": [{"id": i, "title": t, "matched": list(m)}
                      for i, t, m in task_hits],
        "reason": reason or "",
    }


def append_override_record(record):
    """把一条越过记录追加进 overrides 文件（先清洗令牌，再补
    .gitignore；与 append_transcript 共用 _append_log_file）。
    任何失败只返回 False，不抛异常、不阻塞派发、不改退出码。"""
    return _append_log_file(overrides_path(),
                            OVERRIDES_GITIGNORE_LINE, record)


def read_override_records(path=None):
    """读 overrides 文件全部记录（坏行跳过）。文件不存在或读
    不到返回 []，不抛异常——--check-topic 提示只读不写。"""
    records = []
    try:
        with open(path or overrides_path(), encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                except Exception:
                    continue
                if isinstance(rec, dict) and "title" in rec:
                    records.append(rec)
    except Exception:
        return []
    return records


def find_prior_overrides(title, records=None):
    """同一标题（精确相等）的既有越过记录，按文件顺序（即追加
    顺序、at 升序）返回；最近一次即最后一条。"""
    if records is None:
        records = read_override_records()
    return [r for r in records if r.get("title") == title]


# ---- --override-stats 派发查重误拦分类统计（任务 #964）----
# 只读汇总 fleet_send_overrides.jsonl，给停用词表维护提供依据：
# 近 N 天误拦几次、高频误拦词是哪些、哪些是真同主题越过。
# 分类口径（与模块 docstring 同）：一条记录的全部 matched 词
# （repo_hits 与 task_hits 两路汇总）若都在通用词集合
# （TOPIC_GENERIC_TERMS ∪ TOPIC_GENERIC_EN，大小写不敏感）内、
# 或 matched 为空，记为「通用词误拦」；含任一非通用词记为
# 「疑似真同主题越过」，不计入误拦数。不改查重判定与通用词表。
OVERRIDE_STATS_USAGE = (
    "用法：fleet_send.py --override-stats [--days N] [--json]\n"
    "--override-stats（任务 #964）：只读统计 fleet_send_overrides.jsonl"
    "（FLEET_OVERRIDES_FILE 可指临时文件）近 N 天（缺省 7，N 须为正整数）"
    "的 --force 越过记录：全部 matched 词都在通用词集合"
    "（TOPIC_GENERIC_TERMS ∪ TOPIC_GENERIC_EN，大小写不敏感）内、"
    "或 matched 为空，记为通用词误拦；含任一非通用词记为疑似真同主题越过。"
    "输出记录总数、误拦数、疑似真同主题数、高频误拦词 Top 10、"
    "最近一条误拦与 skipped 数；--json 输出同字段机器可读；"
    "非法参数 exit 2。")
GENERIC_FALSE_POSITIVE = "generic_false_positive"
SUSPECTED_TRUE_TOPIC = "suspected_true_topic"
_OVERRIDE_TITLE_LIMIT = 80


def override_matched_terms(record):
    """一条越过记录的全部 matched 词（repo_hits + task_hits 两路，
    另容忍顶层 matched 列表）。非字符串项忽略，顺序保留。"""
    terms = []
    if not isinstance(record, dict):
        return terms
    sources = [record.get("matched")]
    for key in ("repo_hits", "task_hits"):
        hits = record.get(key)
        if isinstance(hits, list):
            for hit in hits:
                if isinstance(hit, dict):
                    sources.append(hit.get("matched"))
    for matched in sources:
        if isinstance(matched, (list, tuple)):
            terms.extend(t for t in matched if isinstance(t, str) and t)
        elif isinstance(matched, str) and matched:
            terms.append(matched)
    return terms


def classify_override_record(record):
    """纯函数：一条越过记录分类。全部 matched 词都在通用词集合
    （TOPIC_GENERIC_TERMS ∪ TOPIC_GENERIC_EN，大小写不敏感）内、
    或 matched 为空 → GENERIC_FALSE_POSITIVE（通用词误拦）；
    含任一非通用词 → SUSPECTED_TRUE_TOPIC（疑似真同主题越过）。"""
    generic = {t.lower() for t in TOPIC_GENERIC_TERMS | TOPIC_GENERIC_EN}
    for term in override_matched_terms(record):
        if term.lower() not in generic:
            return SUSPECTED_TRUE_TOPIC
    return GENERIC_FALSE_POSITIVE


def _parse_override_at(value):
    """解析记录 at（ISO 8601，容忍 Z 与无时区——无时区按 UTC）。
    缺失/坏格式返回 None。"""
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        ts = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except Exception:
        return None
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    return ts.astimezone(timezone.utc)


def _override_title_summary(record):
    """最近误拦的标题摘要：清洗令牌类内容后截断到合理长度。"""
    title = record.get("title") if isinstance(record, dict) else ""
    title = sanitize_for_transcript(str(title or ""))
    if len(title) > _OVERRIDE_TITLE_LIMIT:
        title = title[:_OVERRIDE_TITLE_LIMIT] + "…"
    return title


def override_stats(records, days=7, now=None):
    """纯函数：近 days 天越过记录分类汇总。

    窗口为 [now - days, now]（now 缺省当前 UTC）；at 缺失/坏格式
    的记录跳过并计 skipped（不进总数）；窗口外记录不计。
    total 为窗口内 at 可解析的记录数（误拦 + 疑似真同主题）。
    高频误拦词只统计误拦记录的 matched 词（大小写不敏感归一，
    逐次计数），Top 10 按次数降序、词升序 tie-break。
    最近一条误拦按 at 最大取（并列取文件顺序靠后一条）。"""
    if isinstance(days, bool) or not isinstance(days, int) or days <= 0:
        raise ValueError("days 须为正整数")
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    cutoff = now - timedelta(days=days)
    total = 0
    false_positive = 0
    suspected = 0
    skipped = 0
    term_counts = {}
    latest = None  # (at_dt, at_text, title_summary)
    for record in records or []:
        if not isinstance(record, dict):
            skipped += 1
            continue
        at = _parse_override_at(record.get("at"))
        if at is None:
            skipped += 1
            continue
        if at < cutoff or at > now:
            continue
        total += 1
        if classify_override_record(record) == GENERIC_FALSE_POSITIVE:
            false_positive += 1
            for term in override_matched_terms(record):
                key = sanitize_for_transcript(term.lower())
                term_counts[key] = term_counts.get(key, 0) + 1
            if latest is None or at >= latest[0]:
                latest = (at, record.get("at"),
                          _override_title_summary(record))
        else:
            suspected += 1
    top = [{"term": term, "count": count}
           for term, count in sorted(
               term_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:10]]
    latest_obj = ({"at": latest[1], "title": latest[2]}
                  if latest is not None else None)
    return {
        "days": days,
        "window_days": days,
        "total": total,
        "total_records": total,
        "record_count": total,
        "false_positive_count": false_positive,
        "generic_false_positive_count": false_positive,
        "suspected_true_topic_count": suspected,
        "skipped": skipped,
        "skipped_count": skipped,
        "top_false_positive_terms": top,
        "top_terms": top,
        "latest_false_positive": latest_obj,
        "latest_false_positive_at": latest_obj["at"] if latest_obj else None,
        "latest_false_positive_title": (
            latest_obj["title"] if latest_obj else None),
    }


def parse_override_stats_args(args):
    """解析 --override-stats 之后的参数，返回 (days, as_json)。
    非法参数（--days 缺值/非正整数、未知参数）打印用法并
    SystemExit(2)。"""
    days = 7
    as_json = False
    i = 0
    while i < len(args):
        arg = args[i]
        if arg == "--json":
            as_json = True
            i += 1
        elif arg == "--days" or arg.startswith("--days="):
            if arg == "--days":
                if i + 1 >= len(args):
                    print(OVERRIDE_STATS_USAGE, file=sys.stderr)
                    raise SystemExit(2)
                value = args[i + 1]
                i += 2
            else:
                value = arg.split("=", 1)[1]
                i += 1
            try:
                # 只接受十进制正整数写法（拒 1.5 / +3 / 007 以外
                # 的宽松写法由 int() 兜底，负数与 0 在下面拒）。
                if not value.isdigit():
                    raise ValueError(value)
                days = int(value)
            except ValueError:
                print(OVERRIDE_STATS_USAGE, file=sys.stderr)
                raise SystemExit(2)
            if days <= 0:
                print(OVERRIDE_STATS_USAGE, file=sys.stderr)
                raise SystemExit(2)
        elif arg in ("--help", "-h"):
            print(OVERRIDE_STATS_USAGE)
            raise SystemExit(0)
        else:
            print(OVERRIDE_STATS_USAGE, file=sys.stderr)
            raise SystemExit(2)
    return days, as_json


def run_override_stats(args):
    """--override-stats 模式：读 overrides 记录（overrides_path
    口径，FLEET_OVERRIDES_FILE 可指临时文件）并打印汇总，返回
    exit 码（恒 0；无记录各计数 0、Top 空，不报错）。只读，
    不写中转、不写本地日志、不打印令牌类内容。"""
    days, as_json = parse_override_stats_args(args)
    stats = override_stats(read_override_records(), days=days)
    if as_json:
        print(json.dumps(stats, ensure_ascii=False))
        return 0
    print(f"派发查重越过统计（近 {stats['days']} 天）：")
    print(f"记录总数：{stats['total']}")
    print(f"通用词误拦：{stats['false_positive_count']}")
    print(f"疑似真同主题越过：{stats['suspected_true_topic_count']}")
    print(f"跳过（at 缺失/坏格式）：{stats['skipped']}")
    if stats["top_false_positive_terms"]:
        print("高频误拦词 Top 10：")
        for item in stats["top_false_positive_terms"]:
            print(f"  {item['term']}：{item['count']}")
    else:
        print("高频误拦词 Top 10：（无）")
    latest = stats["latest_false_positive"]
    if latest:
        print(f"最近一条误拦：{latest['at']} 《{latest['title']}》")
    else:
        print("最近一条误拦：（无）")
    return 0


# ---- task 参数解析防串位（任务 #628）----
# 背景：#623 事故——fleet_send.py task 的选项解析只处理成员名
# 之前的 --flag，位置参数之后出现的 --title/--body 被静默当成
# 标题与正文建出畸形任务。现把解析抽成 parse_task_args：选项只
# 在成员名之前解析；解析完位置参数后，若标题或正文以 -- 开头
# 则拒绝建任务（SystemExit，exit 非零），不走到任何守门与建任
# 务调用；--help 与各用法行写明正确格式与“选项必须在成员名之前”。
USAGE = """用法：
  fleet_send.py msg <成员> <正文...>
  fleet_send.py --check-topic <标题>
  fleet_send.py --override-stats [--days N] [--json]
  fleet_send.py task [--force] [--high-risk] [--deliverables <路径,...>] [--baseline <共享区 .b64 文件名>] [--local-path <仓库内路径>] [--refresh-baseline] [--override-reason <文本>] <成员> <标题> <正文>
  fleet_send.py --help
--check-topic <标题>（任务 #718）：干跑预检，只跑主题查重两路并打印命中清单与放行／拦截判定，不建任务、不走守门、不写中转；放行 exit 0、拦截 exit 6、查重读不到 exit 1。
--override-stats [--days N] [--json]（任务 #964）：只读统计 fleet_send_overrides.jsonl 近 N 天（缺省 7，N 须为正整数，非法参数 exit 2）的 --force 越过记录；全部 matched 词都在通用词集合（TOPIC_GENERIC_TERMS ∪ TOPIC_GENERIC_EN，大小写不敏感）内、或 matched 为空记为通用词误拦，含任一非通用词记为疑似真同主题越过；输出记录总数、误拦数、疑似真同主题数、高频误拦词 Top 10、最近一条误拦与 skipped 数，--json 输出同字段机器可读。
选项（--force、--high-risk、--deliverables、--baseline、--local-path、--refresh-baseline、--override-reason）必须写在成员名之前；成员名之后
出现的 --flag 不会被当作选项，标题或正文以 -- 开头时拒绝建任务。
--high-risk（任务 #706）：高风险任务，在正文头加「【高风险·待放行】」标记（只放正文，不放标题），控制台审批门放行后成员方可执行。
--override-reason <文本>（任务 #749）：--force 越过主题查重的理由；--force 建任务成功后连同本次被越过的命中摘要记进 fleet_send_overrides.jsonl，未传记空字符串。
--baseline <共享区 .b64 文件名>：派发前核对基线新鲜度，共享区基线 .b64 解码后 sha256 与仓库当前
同名文件不一致时拒绝建任务（exit 7）；基线名可带子路径（如 console/server-v71.mjs.b64 → console/server.mjs），
裸名且仓库里有多个同名文件时按基线内容 sha256 消歧；--refresh-baseline 先把仓库最新版重放进共享区再派（须与
--baseline 同用）。--local-path <仓库内相对路径>：显式指定基线对应的本地文件（如 console/server.mjs），须与
--baseline 同用，只接受仓库内相对路径。"""
TASK_USAGE = (
    "用法：fleet_send.py task [--force] [--high-risk] "
    "[--deliverables <路径,...>] [--baseline <共享区 .b64 文件名>] "
    "[--local-path <仓库内路径>] [--refresh-baseline] "
    "[--override-reason <文本>] <成员> <标题> <正文>\n"
    "选项（--force、--high-risk、--deliverables、--baseline、--local-path、--refresh-baseline、--override-reason）必须写在成员名之前；"
    "成员名之后出现的 --flag 不会被当作选项，"
    "标题或正文以 -- 开头时拒绝建任务；"
    "--high-risk 在正文头加「【高风险·待放行】」标记（任务 #706 审批门）；"
    "--override-reason 是 --force 越过主题查重的理由（任务 #749），未传记空字符串；"
    "--baseline 滞后时拒绝建任务（exit 7），"
    "--refresh-baseline 与 --local-path 须与 --baseline 同用。")


def parse_task_args(args):
    """解析 task 子命令参数，返回 TaskArgs（5 元组，与旧调用兼容：
    (force, deliverables, assignee, title, body)，另带 .baseline
    、.refresh_baseline 属性，任务 #659；.local_path 属性，任务
    #665；.high_risk 属性，任务 #706；.override_reason 属性，任务
    #749）。

    用法错误时 raise SystemExit（exit 非零），并打印正确用法；
    其中标题或正文以 -- 开头时直接拒绝，绝不继续建任务。
    --help 在成员名之前出现时打印用法并 exit 0。
    --refresh-baseline / --local-path 未配 --baseline 时同样用法
    错误；--local-path 只接受仓库内相对路径。
    """
    force = False
    deliverables = []
    baseline = None
    refresh_baseline = False
    local_path = None
    high_risk = False
    override_reason = ""
    while args and args[0].startswith("--"):
        flag = args[0]
        if flag == "--force":
            force = True
            args = args[1:]
        elif flag == "--high-risk":
            high_risk = True
            args = args[1:]
        elif flag == "--override-reason":
            if len(args) < 2:
                raise SystemExit(
                    "usage: --override-reason 需要一段越过理由文本")
            override_reason = args[1]
            args = args[2:]
        elif flag.startswith("--override-reason="):
            override_reason = flag.split("=", 1)[1]
            args = args[1:]
        elif flag == "--deliverables":
            if len(args) < 2:
                raise SystemExit(
                    "usage: --deliverables 需要至少一个路径")
            deliverables.extend(p for p in args[1].split(",") if p)
            args = args[2:]
        elif flag.startswith("--deliverables="):
            deliverables.extend(
                p for p in flag.split("=", 1)[1].split(",") if p)
            args = args[1:]
        elif flag == "--baseline":
            if len(args) < 2:
                raise SystemExit(
                    "usage: --baseline 需要一个共享区 .b64 文件名")
            baseline = args[1]
            args = args[2:]
        elif flag.startswith("--baseline="):
            baseline = flag.split("=", 1)[1]
            if not baseline:
                raise SystemExit(
                    "usage: --baseline 需要一个共享区 .b64 文件名")
            args = args[1:]
        elif flag == "--local-path":
            if len(args) < 2:
                raise SystemExit(
                    "usage: --local-path 需要一个仓库内相对路径")
            local_path = args[1]
            args = args[2:]
        elif flag.startswith("--local-path="):
            local_path = flag.split("=", 1)[1]
            if not local_path:
                raise SystemExit(
                    "usage: --local-path 需要一个仓库内相对路径")
            args = args[1:]
        elif flag == "--refresh-baseline":
            refresh_baseline = True
            args = args[1:]
        elif flag == "--help":
            print(USAGE)
            raise SystemExit(0)
        else:
            raise SystemExit(f"未知选项：{flag}\n{TASK_USAGE}")
    if refresh_baseline and not baseline:
        raise SystemExit(
            "usage: --refresh-baseline 须与 --baseline 同用\n"
            f"{TASK_USAGE}")
    if local_path is not None and not baseline:
        raise SystemExit(
            "usage: --local-path 须与 --baseline 同用\n"
            f"{TASK_USAGE}")
    if local_path is not None:
        try:
            _validate_local_path(local_path)
        except ValueError as ex:
            raise SystemExit(f"usage: {ex}\n{TASK_USAGE}")
    if len(args) < 3:
        raise SystemExit(TASK_USAGE)
    assignee, title, body = args[0], args[1], " ".join(args[2:])
    if title.startswith("--") or body.startswith("--"):
        raise SystemExit(
            "错误：选项（--force、--deliverables、--override-reason）必须写在成员名之前；"
            f"标题或正文以 -- 开头（标题={title!r}），拒绝建任务。\n"
            f"{TASK_USAGE}")
    return TaskArgs(force, deliverables, assignee, title, body,
                    baseline=baseline, refresh_baseline=refresh_baseline,
                    local_path=local_path, high_risk=high_risk,
                    override_reason=override_reason)


class TaskArgs(tuple):
    """parse_task_args 的返回值（任务 #659）：5 元组
    (force, deliverables, assignee, title, body)，保持旧测试的
    5 元组解包兼容，另带 .baseline（共享区 .b64 文件名或 None）
    、.refresh_baseline（bool）两个属性；任务 #665 再加
    .local_path（--local-path 显式指定的仓库内相对路径或 None）；
    任务 #706 再加 .high_risk（--high-risk 是否给出，bool）；
    任务 #749 再加 .override_reason（--override-reason 的值，
    未传记空字符串）。"""

    def __new__(cls, force, deliverables, assignee, title, body,
                baseline=None, refresh_baseline=False, local_path=None,
                high_risk=False, override_reason=""):
        self = super().__new__(
            cls, (force, deliverables, assignee, title, body))
        self.baseline = baseline
        self.refresh_baseline = refresh_baseline
        self.local_path = local_path
        self.high_risk = high_risk
        self.override_reason = override_reason
        return self


def main(argv):
    if len(argv) < 2 or argv[1] in ("--help", "-h", "help"):
        print(USAGE)
        raise SystemExit(0)
    cmd = argv[1]
    if cmd == "--check-topic" or cmd.startswith("--check-topic="):
        # 任务 #718：干跑预检——只跑主题查重两路，不建任务、不走
        # 用量／在岗／停派守门、不写中转、不写本地日志。标题可带
        # 空格：--check-topic 后余下参数拼成标题（与 task 的标题
        # 单参数不同，干跑标题常含空格与标点）。
        if cmd.startswith("--check-topic="):
            title = cmd.split("=", 1)[1]
            if len(argv) > 2:
                title = (title + " " + " ".join(argv[2:])).strip()
        else:
            title = " ".join(argv[2:]).strip()
        if not title:
            print("用法：fleet_send.py --check-topic <标题>",
                  file=sys.stderr)
            raise SystemExit(2)
        try:
            _shared = list_shared_files()
            _recent = list_recent_tasks()
        except Exception as ex:
            print(json.dumps({"check_topic": title, "verdict": "error",
                              "verdict_zh": "查重失败",
                              "error": f"无法完成主题查重（{ex}）"},
                             ensure_ascii=False))
            print(f"主题查重读不到，干跑失败：{ex}", file=sys.stderr)
            raise SystemExit(1)
        report = run_topic_check(title, os.getcwd(),
                                 shared_names=_shared, recent=_recent)
        blocked = bool(report["repo_hits"] or report["task_hits"])
        verdict = "block" if blocked else "allow"
        # 任务 #749：被拦时查同一标题的既有越过记录，只提示、不改
        # 判定与 exit 码；放行时不读记录文件。
        prior_overrides = None
        if blocked:
            _prior = find_prior_overrides(title)
            if _prior:
                _latest = _prior[-1]
                prior_overrides = {
                    "count": len(_prior),
                    "latest_at": _latest.get("at"),
                    "latest_reason": _latest.get("reason", ""),
                }
        print(json.dumps({
            "check_topic": title,
            "verdict": verdict,
            "verdict_zh": "拦截" if blocked else "放行",
            "topic_terms": report["topic_terms"],
            "repo_hits": [{"path": p, "where": w, "matched": m}
                          for p, w, m in report["repo_hits"]],
            "task_hits": [{"id": i, "title": t, "matched": m}
                          for i, t, m in report["task_hits"]],
            "generic_only": summarize_topic_hits(
                [], [], report["repo_generic"],
                report["task_generic"])["generic_only"],
            "prior_overrides": prior_overrides,
        }, ensure_ascii=False))
        print(f"主题查重干跑：标题《{title}》", file=sys.stderr)
        if blocked:
            print(f"判定：拦截（仓库命中 {len(report['repo_hits'])} 个，"
                  f"近 30 天任务命中 {len(report['task_hits'])} 个）",
                  file=sys.stderr)
            for p, w, m in report["repo_hits"][:10]:
                print(f"同主题脚本已存在：{p}（{w}）"
                      f"命中：{'、'.join(m)}", file=sys.stderr)
            for i, t, m in report["task_hits"][:10]:
                print(f"近 30 天已有同主题任务：#{i} 《{t}》"
                      f"命中：{'、'.join(m)}", file=sys.stderr)
            if (len(report["repo_hits"]) > 10
                    or len(report["task_hits"]) > 10):
                print("命中清单过长，只列前 10 条，完整清单见上行 JSON。",
                      file=sys.stderr)
            if prior_overrides is not None:
                print(f"该标题已有 {prior_overrides['count']} 条越过记录"
                      f"（最近一次 {prior_overrides['latest_at']}，"
                      f"原因：{prior_overrides['latest_reason']}）",
                      file=sys.stderr)
        else:
            print(f"判定：放行（无命中；只含通用词候选：仓库 "
                  f"{len(report['repo_generic'])} 个、任务 "
                  f"{len(report['task_generic'])} 个）", file=sys.stderr)
        print("干跑未建任务、未走守门、未写中转。", file=sys.stderr)
        raise SystemExit(6 if blocked else 0)
    if cmd == "--override-stats":
        # 任务 #964：只读误拦分类统计，不建任务、不走守门、
        # 不写中转与本地日志；非法参数在解析处 exit 2。
        raise SystemExit(run_override_stats(argv[2:]))
    if cmd == "msg":
        to, body = argv[2], " ".join(argv[3:])
        print(json.dumps(mcp("bus_send", {"agent": "chovy", "token": _secrets()[1], "to": to, "body": body}),
                         ensure_ascii=False))
    elif cmd == "task":
        # 任务 #628：参数解析（含防串位）抽到 parse_task_args，
        # 标题/正文以 -- 开头时在解析阶段即拒绝，不走到守门与建任务。
        parsed = parse_task_args(argv[2:])
        force, deliverables, assignee, title, body = parsed
        baseline = parsed.baseline
        refresh_baseline_flag = parsed.refresh_baseline
        local_path = parsed.local_path
        high_risk = parsed.high_risk
        override_reason = parsed.override_reason
        blocked, info = usage_guard(assignee)
        if blocked and not force:
            print(json.dumps({"blocked": True, **info}, ensure_ascii=False))
            raise SystemExit(3)
        live_blocked, live_info = liveness_guard(assignee)
        if live_blocked and not force:
            print(json.dumps({"blocked": True, "usage_guard": info,
                              "liveness_guard": live_info}, ensure_ascii=False))
            raise SystemExit(4)
        pause_blocked, pause_info = pause_guard(assignee)
        if pause_blocked and not force:
            print(json.dumps({"blocked": True, "usage_guard": info,
                              "liveness_guard": live_info,
                              "pause_guard": pause_info}, ensure_ascii=False))
            raise SystemExit(5)
        # 任务 #659：基线新鲜度核对（--baseline 指定时）。位置在三道
        # 守门之后、建任务之前；--force 不越过本层。--refresh-baseline
        # 先把仓库最新版重放进共享区再核对。基线滞后拒绝建任务
        # （exit 7），提示写明两边 sha256；读不到基线或本地文件时
        # fail closed（exit 1）。任务 #665：本地路径走消歧解析
        # （子路径基线名 / --local-path / 裸名按内容消歧）；裸名
        # 多候选、无一与基线一致时同样按滞后 exit 7，info 里列出
        # 候选；重放无法确定本地文件时 fail closed（exit 1），绝
        # 不把仓库根旧夹具重放进版本化基线。
        baseline_info = None
        if baseline:
            try:
                if refresh_baseline_flag:
                    replay_info = refresh_baseline(
                        baseline, os.getcwd(), put_shared_baseline,
                        read_shared_b64=read_shared_baseline,
                        local_path=local_path)
                    print(f"基线已重放：{baseline}（仓库 "
                          f"{replay_info['local_name']} "
                          f"{replay_info['local_sha256']}）",
                          file=sys.stderr)
                fresh, baseline_info = check_baseline_freshness(
                    baseline, os.getcwd(), read_shared_baseline,
                    local_path=local_path)
            except Exception as ex:
                print(json.dumps({"blocked": True, "usage_guard": info,
                                  "liveness_guard": live_info,
                                  "pause_guard": pause_info,
                                  "error": f"无法完成基线新鲜度核对（{ex}），"
                                           "拒绝建任务"},
                                 ensure_ascii=False))
                print(f"基线核对失败，拒绝建任务：{ex}",
                      file=sys.stderr)
                raise SystemExit(1)
            if not fresh:
                print(json.dumps({"blocked": True, "usage_guard": info,
                                  "liveness_guard": live_info,
                                  "pause_guard": pause_info,
                                  "reason": "baseline stale, "
                                            "dispatch blocked",
                                  "baseline": baseline_info},
                                 ensure_ascii=False))
                if baseline_info.get("ambiguous"):
                    cands = "、".join(
                        f"{c['path']}（{c['sha256']}）"
                        for c in baseline_info["candidates"])
                    print(f"基线滞后，拒绝派发：共享区基线 {baseline} "
                          f"sha256={baseline_info['baseline_sha256']}，"
                          f"仓库里多个同名文件均与基线不一致：{cands}；"
                          f"请用子路径基线名或 --local-path 显式指定。",
                          file=sys.stderr)
                else:
                    print(f"基线滞后，拒绝派发：共享区基线 {baseline} "
                          f"sha256={baseline_info['baseline_sha256']}，"
                          f"仓库当前 {baseline_info['local_name']} "
                          f"sha256={baseline_info['local_sha256']}；"
                          f"用 --refresh-baseline 重放最新版后再派。",
                          file=sys.stderr)
                raise SystemExit(7)
        # 任务 #698：主题查重命中摘要（topic_check_info）随派发记录
        # 进日志；无 --deliverables 时为 None。
        topic_check_info = None
        if deliverables and not force:
            try:
                shared = list_shared_files()
            except Exception as ex:
                print(json.dumps({"blocked": True, "usage_guard": info,
                                  "liveness_guard": live_info,
                                  "pause_guard": pause_info,
                                  "error": f"无法确认共享区文件列表（{ex}），"
                                           "拒绝建任务"},
                                 ensure_ascii=False))
                raise SystemExit(1)
            existing = check_deliverables(deliverables, os.getcwd(), shared)
            if existing:
                print(json.dumps({"blocked": True, "usage_guard": info,
                                  "liveness_guard": live_info,
                                  "pause_guard": pause_info,
                                  "reason": "deliverables already exist, "
                                            "dispatch blocked",
                                  "existing": [{"path": p, "where": w}
                                               for p, w in existing]},
                                 ensure_ascii=False))
                for p, w in existing:
                    print(f"已存在：{p}（{w}）", file=sys.stderr)
                raise SystemExit(6)
            # 任务 #571：标题/主题查重（文件名查重之外的第二层）。
            # 读不到仓库或任务列表时 fail closed，拒绝建任务。
            try:
                topic_terms = extract_topic_words(title)
                _deliver_basenames = {
                    os.path.basename(p) for p in deliverables}
                _recent = list_recent_tasks()
                _repo_cands = _topic_repo_candidates(
                    topic_terms, os.getcwd(), shared, _deliver_basenames)
                repo_hits = [c for c in _repo_cands
                             if _topic_match_is_hit(c[2])]
                repo_generic = [c for c in _repo_cands
                                if not _topic_match_is_hit(c[2])]
                _task_cands = _topic_task_candidates(topic_terms, _recent)
                task_hits = [c for c in _task_cands
                             if _topic_match_is_hit(c[2])]
                task_generic = [c for c in _task_cands
                                if not _topic_match_is_hit(c[2])]
            except Exception as ex:
                print(json.dumps({"blocked": True, "usage_guard": info,
                                  "liveness_guard": live_info,
                                  "pause_guard": pause_info,
                                  "error": f"无法完成主题查重（{ex}），"
                                           "拒绝建任务"},
                                 ensure_ascii=False))
                raise SystemExit(1)
            topic_hits = (
                [{"type": "repo", "path": p, "where": w,
                  "matched": m} for p, w, m in repo_hits] +
                [{"type": "task", "id": i, "title": t,
                  "matched": m} for i, t, m in task_hits])
            if topic_hits:
                print(json.dumps({"blocked": True, "usage_guard": info,
                                  "liveness_guard": live_info,
                                  "pause_guard": pause_info,
                                  "reason": "topic already exists, "
                                            "dispatch blocked",
                                  "topic_hits": topic_hits},
                                 ensure_ascii=False))
                for h in topic_hits:
                    if h["type"] == "repo":
                        print(f"同主题脚本已存在：{h['path']}（{h['where']}）"
                              f"命中：{'、'.join(h['matched'])}",
                              file=sys.stderr)
                    else:
                        print(f"近 30 天已有同主题任务：#{h['id']} "
                              f"《{h['title']}》"
                              f"命中：{'、'.join(h['matched'])}",
                              file=sys.stderr)
                raise SystemExit(6)
            # 未命中：命中摘要（通用词专属候选只记条数与例子）随
            # 派发记录进日志，供复核“放行的是通用词命中”。
            topic_check_info = {"forced": False, **summarize_topic_hits(
                repo_hits, task_hits, repo_generic, task_generic)}
        elif deliverables and force:
            # 任务 #698：--force 越过主题查重时仍算一次查重、把命
            # 中摘要写进派发日志（topic_check），但永不阻塞本次派
            # 发：查重读不到（仓库/任务列表）只记 error 继续派。
            # 注意：这里不调 list_shared_files（既有口径：
            # test_fleet_send_dupcheck.py 断言 --force 不调它），
            # 故共享区命中不在本次摘要里，只含工作树与近 30 天任
            # 务；要看共享区命中可用不带 --force 的试跑（exit 6
            # 输出里的 topic_hits）。
            try:
                topic_terms = extract_topic_words(title)
                _deliver_basenames = {
                    os.path.basename(p) for p in deliverables}
                _recent = list_recent_tasks()
                _repo_cands = _topic_repo_candidates(
                    topic_terms, os.getcwd(), set(), _deliver_basenames)
                repo_hits = [c for c in _repo_cands
                             if _topic_match_is_hit(c[2])]
                repo_generic = [c for c in _repo_cands
                                if not _topic_match_is_hit(c[2])]
                _task_cands = _topic_task_candidates(topic_terms, _recent)
                task_hits = [c for c in _task_cands
                             if _topic_match_is_hit(c[2])]
                task_generic = [c for c in _task_cands
                                if not _topic_match_is_hit(c[2])]
                topic_check_info = {
                    "forced": True, **summarize_topic_hits(
                        repo_hits, task_hits, repo_generic, task_generic)}
                _forced_hits = topic_check_info["topic_hits"]
                _forced_generic = topic_check_info["generic_only"]
                print(f"--force 已越过主题查重：命中 "
                      f"{len(_forced_hits)} 项（另有只含通用词的候选 "
                      f"工作树 {_forced_generic['repo_count']} 项、"
                      f"近 30 天任务 {_forced_generic['task_count']} 项，"
                      f"已放行），摘要已记入派发日志。",
                      file=sys.stderr)
            except Exception as ex:
                topic_check_info = {
                    "forced": True, "topic_hits": [],
                    "generic_only": {"repo_count": 0, "task_count": 0,
                                     "examples": []},
                    "error": f"无法完成主题查重（{ex}），已 --force 越过"}
        orig_title_len = len(title)
        title, body, title_truncated = prepare_title_body(title, body)
        title_info = {"title_truncated": title_truncated}
        if title_truncated:
            title_info["title_warning"] = (
                f"警告：标题共 {orig_title_len} 字，超 300 字上限，"
                f"已截断到 {TITLE_MAX_LEN} 字；完整标题已追加进正文开头")
        # 任务 #706：--high-risk 打标。放在标题截断之后调用
        # （mark_high_risk_body）：截断可能把「完整标题」追加进正文
        # 开头，打标放最后一步才能保证标记始终在正文最开头；只放
        # 正文，不放标题。未给 --high-risk 时正文原样不动。
        if high_risk:
            body = mark_high_risk_body(body)
            title_info["high_risk"] = True
        # 任务 #573：派发调用经 create_task，超时/响应丢失时自动
        # 读回确认（已建出则正常退出不重复建，未建出/读回失败则
        # exit 1）。守门与标题截断均在上方、保持不变。
        # 任务 #590：派发调用全量日志留存——调用前读一次 headSeq、
        # 调用后读一次，调用经过（含超时读回确认）追加进本地
        # dispatch-transcript.jsonl；读不到 headSeq 记 null、
        # 日志写失败都不阻塞派发、不改退出码与输出。
        # 任务 #609：同一条记录补「守门结果」与「退出码」后并行
        # 追加进 dispatch-log.jsonl（与 transcript 同内容）。
        dispatch_started = datetime.now(timezone.utc)
        head_before = read_head_seq()
        transcript = {"confirm_attempts": []}
        create_exit = None
        try:
            created = create_task(title, body, assignee,
                                  since=dispatch_started,
                                  transcript=transcript)
        except SystemExit as ex:
            create_exit = ex
            created = None
        head_after = read_head_seq()
        # 任务 #609：补齐「守门结果」与「退出码」两字段后，同一条
        # 记录并行写进 dispatch-transcript.jsonl 与
        # dispatch-log.jsonl（共用一条写入路径）。退出码在追加
        # 时已知：建任务成功（含超时读回确认）为 0，失败为
        # create_task 抛出的 SystemExit 码（1）。
        exit_code = 0 if create_exit is None else (
            create_exit.code if isinstance(create_exit.code, int) else 0)
        dispatch_record = {
            "at": dispatch_started.isoformat().replace("+00:00", "Z"),
            "command": "task",
            "args": {"assignee": assignee, "title": title,
                     "title_truncated": title_truncated,
                     "high_risk": high_risk,
                     "body": body, "deliverables": deliverables,
                     "baseline": baseline,
                     "local_path": local_path,
                     "baseline_info": baseline_info,
                     "refresh_baseline": refresh_baseline_flag,
                     "forced": force},
            "guards": {"usage_guard": info,
                       "liveness_guard": live_info,
                       "pause_guard": pause_info},
            # 任务 #698：主题查重命中摘要（无 --deliverables 时为
            # None；--force 越过时 forced 为 True 且含被越过的命
            # 中；未命中时 topic_hits 为空、generic_only 记只含通
            # 用词的放行候选条数与例子）。
            "topic_check": topic_check_info,
            "exit_code": exit_code,
            "outcome": transcript.get("outcome") or (
                "error" if create_exit is not None else "created"),
            "task_id": transcript.get("task_id"),
            "status": transcript.get("status"),
            "create_response": transcript.get("create_response"),
            "dispatch_error": transcript.get("dispatch_error"),
            "confirm_attempts": transcript.get("confirm_attempts", []),
            "manual_check_hint": transcript.get("manual_check_hint"),
            "head_seq_before": head_before,
            "head_seq_after": head_after,
        }
        append_transcript(dispatch_record)
        append_dispatch_log(dispatch_record)
        if create_exit is not None:
            raise create_exit
        print(json.dumps({"guard": info, "liveness": live_info,
                          "pause_guard": pause_info, "forced": force,
                          "deliverables_checked": deliverables,
                          "baseline_checked": baseline_info,
                          **title_info} | created, ensure_ascii=False))
        # 任务 #749：--force 建任务成功后记一条越过记录（追加进
        # fleet_send_overrides.jsonl，同时在 stdout 打印同一条记
        # 录）。命中取本次派发已算的 topic_check_info；无
        # --deliverables 时本次未跑主题查重，命中记空列表，不另
        # 调中转补查；写失败不阻塞派发、不改退出码。
        if force:
            _hits = (topic_check_info or {}).get("topic_hits", [])
            # 先清洗再写再打印：理由文本万一夹带令牌原文，文件与
            # stdout 里的同一条记录都不含它（与派发日志同款纵深防御）。
            _override = sanitize_for_transcript(build_override_record(
                title,
                [(h["path"], h["where"], h["matched"]) for h in _hits
                 if h.get("type") == "repo"],
                [(h["id"], h["title"], h["matched"]) for h in _hits
                 if h.get("type") == "task"],
                override_reason))
            append_override_record(_override)
            print(json.dumps(_override, ensure_ascii=False))
    else:
        raise SystemExit(f"未知子命令：{cmd}\n{USAGE}")


if __name__ == "__main__":
    main(sys.argv)
