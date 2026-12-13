#!/usr/bin/env python3
"""review_ledger_check.py — 评审台账与中转记录对账核查（任务 #1118，只读）。

背景：评审靠控制台 reviews.json 落账、中转 task.comment 留痕，
两边曾不一致。本脚本逐任务核对 approved/rejected 两边是否一致。

输入字段口径：
  台账 JSON（--ledger）：数组，或 {"reviews": [...]} / {"items": [...]}
    / {"ledger": [...]} 包裹。每项须有任务号字段 taskId / task_id / id，
    与状态字段 status / decision / result，值 approved / rejected
    （兼容 approve / reject / 通过 / 驳回，大小写不敏感）。
  中转导出 JSON（--relay）：数组，或 {"tasks": [...]} /
    {"comments": [...]} / {"items": [...]} 包裹。每项三种形态：
    a) {taskId|task_id|id, status|decision|reviewStatus: approved|rejected}
    b) 任务对象 {id, comments: [{body|text, ...}, ...]}：取最后一条
       含评审结论的评论（正文含 approved/rejected，或「评审通过」/
       「评审驳回」）为该任务的中转状态；无评审评论的任务不计入。
    c) 评论记录 {taskId|task_id, body|text: "...approved..."}：
       正文含评审结论才计入，同一任务多条以最后一条为准。
  重复记录：同任务同状态去重；同任务在同一侧出现两种状态，
    记入 status_conflicts（该侧值列出两值）。
输出：only_in_ledger / only_in_relay / status_conflicts 三类清单
  与计数、consistent（两边一致）清单与计数；--json 输出结构化结果。
退出码：有差异 1，全一致 0，坏输入（文件缺失/JSON 坏/字段缺失/
  状态值不认识）2。只读：不改台账、不调写接口。
用法：
  review_ledger_check.py --ledger reviews.json --relay relay.json [--json]
"""
import argparse
import json
import sys

APPROVED = {"approved", "approve", "通过", "评审通过"}
REJECTED = {"rejected", "reject", "驳回", "评审驳回"}
ID_KEYS = ("taskId", "task_id", "id")
STATUS_KEYS = ("status", "decision", "result", "reviewStatus",
               "review_status")


class BadInput(Exception):
    pass


def _read_json(path, label):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        raise BadInput("%s: file not found: %s" % (label, path))
    except (OSError, ValueError) as e:
        raise BadInput("%s: cannot read JSON: %s" % (label, e))


def _unwrap(data, keys, label):
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for k in keys:
            if isinstance(data.get(k), list):
                return data[k]
        raise BadInput("%s: dict without %s list"
                       % (label, "/".join(keys)))
    raise BadInput("%s: expected array or object wrapper" % label)


def _task_id(item, label):
    for k in ID_KEYS:
        if k in item and item[k] is not None:
            v = item[k]
            if isinstance(v, bool):
                break
            if isinstance(v, int):
                return v
            if isinstance(v, str) and v.strip().lstrip("#").isdigit():
                return int(v.strip().lstrip("#"))
            raise BadInput("%s: bad task id: %r" % (label, v))
    raise BadInput("%s: missing task id (taskId/task_id/id)" % label)


def _norm_status(value, label):
    if not isinstance(value, str):
        raise BadInput("%s: bad status: %r" % (label, value))
    v = value.strip().lower()
    if v in APPROVED:
        return "approved"
    if v in REJECTED:
        return "rejected"
    raise BadInput("%s: unknown status: %r" % (label, value))


def _status_from_text(text):
    """评论正文里的评审结论；无结论返回 None。"""
    if not isinstance(text, str):
        return None
    low = text.lower()
    # 明确短语优先；两词同现时取靠后出现者（结论通常在末尾）
    marks = []
    for word, status in (("评审通过", "approved"), ("评审驳回", "rejected"),
                         ("approved", "approved"), ("rejected", "rejected")):
        idx = low.rfind(word)
        if idx >= 0:
            marks.append((idx, status))
    if not marks:
        return None
    return max(marks)[1]


def parse_ledger(path):
    items = _unwrap(_read_json(path, "ledger"),
                    ("reviews", "items", "ledger"), "ledger")
    result = {}
    for i, item in enumerate(items):
        label = "ledger[%d]" % i
        if not isinstance(item, dict):
            raise BadInput("%s: not an object" % label)
        tid = _task_id(item, label)
        status = None
        for k in STATUS_KEYS:
            if k in item:
                status = _norm_status(item[k], label)
                break
        if status is None:
            raise BadInput("%s: missing status/decision/result" % label)
        result.setdefault(tid, set()).add(status)
    return result


def parse_relay(path):
    items = _unwrap(_read_json(path, "relay"),
                    ("tasks", "comments", "items"), "relay")
    result = {}
    for i, item in enumerate(items):
        label = "relay[%d]" % i
        if not isinstance(item, dict):
            raise BadInput("%s: not an object" % label)
        tid = _task_id(item, label)
        status = None
        for k in STATUS_KEYS:
            if k in item and item[k] is not None:
                # 中转任务对象本身的 status 是任务状态（done/claimed 等），
                # 只认评审状态字段 reviewStatus/review_status 与
                # decision；status 仅当值是 approved/rejected 时认。
                if k in ("reviewStatus", "review_status", "decision"):
                    status = _norm_status(item[k], label)
                elif isinstance(item[k], str) and \
                        item[k].strip().lower() in APPROVED | REJECTED:
                    status = _norm_status(item[k], label)
                if status:
                    break
        if status is None and isinstance(item.get("comments"), list):
            for comment in item["comments"]:
                if isinstance(comment, dict):
                    s = _status_from_text(comment.get("body",
                                                      comment.get("text")))
                    if s:
                        status = s  # 最后一条评审评论为准
        if status is None:
            # 评论记录形态：正文含评审结论才计入，否则忽略
            status = _status_from_text(item.get("body", item.get("text")))
            if status is None:
                continue
        # 评论记录同任务多条以最后一条为准：先清掉旧值再记
        # （任务对象/状态字段形态同样如此，重复同状态无影响；
        #   台账侧的同任务双状态才记冲突，见 parse_ledger）
        result[tid] = {status}
    return result


def check(ledger_path, relay_path):
    ledger = parse_ledger(ledger_path)
    relay = parse_relay(relay_path)
    only_ledger, only_relay, conflicts, consistent = [], [], [], []
    for tid in sorted(set(ledger) | set(relay)):
        lvals = ledger.get(tid)
        rvals = relay.get(tid)
        if lvals is not None and len(lvals) > 1:
            conflicts.append({"task_id": tid,
                              "ledger": sorted(lvals),
                              "relay": sorted(rvals) if rvals else None})
        elif rvals is not None and len(rvals) > 1:
            conflicts.append({"task_id": tid,
                              "ledger": sorted(lvals) if lvals else None,
                              "relay": sorted(rvals)})
        elif lvals is None:
            only_relay.append({"task_id": tid,
                               "relay": next(iter(rvals))})
        elif rvals is None:
            only_ledger.append({"task_id": tid,
                                "ledger": next(iter(lvals))})
        elif lvals == rvals:
            consistent.append(tid)
        else:
            conflicts.append({"task_id": tid,
                              "ledger": next(iter(lvals)),
                              "relay": next(iter(rvals))})
    return {
        "only_in_ledger": only_ledger,
        "only_in_relay": only_relay,
        "status_conflicts": conflicts,
        "consistent": consistent,
        "counts": {
            "ledger_tasks": len(ledger),
            "relay_tasks": len(relay),
            "only_in_ledger": len(only_ledger),
            "only_in_relay": len(only_relay),
            "status_conflicts": len(conflicts),
            "consistent": len(consistent),
        },
        "ok": not (only_ledger or only_relay or conflicts),
    }


def main(argv=None):
    p = argparse.ArgumentParser(description="评审台账与中转记录对账核查")
    p.add_argument("--ledger", required=True, help="评审台账 JSON")
    p.add_argument("--relay", required=True, help="中转任务/评论导出 JSON")
    p.add_argument("--json", action="store_true", help="JSON 输出")
    args = p.parse_args(argv)
    try:
        result = check(args.ledger, args.relay)
    except BadInput as e:
        print("error: %s" % e, file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(result, ensure_ascii=False))
    else:
        c = result["counts"]
        print("ledger_tasks=%d relay_tasks=%d consistent=%d "
              "only_in_ledger=%d only_in_relay=%d status_conflicts=%d"
              % (c["ledger_tasks"], c["relay_tasks"], c["consistent"],
                 c["only_in_ledger"], c["only_in_relay"],
                 c["status_conflicts"]))
        for e in result["only_in_ledger"]:
            print("only_in_ledger #%d ledger=%s"
                  % (e["task_id"], e["ledger"]))
        for e in result["only_in_relay"]:
            print("only_in_relay #%d relay=%s"
                  % (e["task_id"], e["relay"]))
        for e in result["status_conflicts"]:
            print("status_conflict #%d ledger=%s relay=%s"
                  % (e["task_id"], e["ledger"], e["relay"]))
        print("RESULT %s" % ("OK" if result["ok"] else "DIFF"))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
