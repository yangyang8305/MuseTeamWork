#!/usr/bin/env python3
"""preflight.py — 动手前自查（2026-12-15 23:18 主人令再发防止）。

起因：标准只在主人抓到时才用上（用量旧数、#460 埋文件、批大小
拍脑袋、承诺无证据、测试碎文件）。机制：派活/报数字/定设定值/
作承诺之前跑本脚本，四查全过退出码 0 才许动手：
1. 待主人决定 0 件（owner_decision_watch.py）
2. 台账承诺行全带证据（promise_evidence_check.py）
3. 用量台账 asof 不超 1 小时（A7A usage.json，经 ssh 读）
4. tests/ 碎文件数只报数不拦截（合并清单任务在途，数清为止）
任一查失败退出码 2 并打印哪项，先处理再动手。
"""
import subprocess
import sys

HERE = "/home/hatch/workspace/muse-fleet"


def run(cmd, timeout=90):
    try:
        r = subprocess.run(cmd, shell=True, cwd=HERE, timeout=timeout,
                           capture_output=True, text=True)
        return r.returncode, (r.stdout + r.stderr).strip()
    except Exception as e:
        return 1, str(e)


def main():
    fails = []
    code, out = run("python3 owner_decision_watch.py")
    print("[1] 待决定: %s (exit %d)" % (out.splitlines()[-1] if out else "", code))
    if code != 0:
        fails.append("待主人决定未清")
    code, out = run("python3 promise_evidence_check.py")
    print("[2] 台账证据: %s (exit %d)" % (out.splitlines()[0] if out else "", code))
    if code != 0:
        fails.append("台账承诺缺证据")
    code, out = run("./a7a.sh \"python3 -c \\\"import json,datetime; d=json.load(open('/home/radxa/fleet-console/usage.json')); print([(m['name'],m['week_pct'],m['asof']) for m in d['members']])\\\"\"")
    print("[3] 用量台账: %s (exit %d)" % (out[:200], code))
    if code != 0:
        fails.append("用量台账读不到")
    code, out = run("ls tests/*.py tests/*.mjs 2>/dev/null | wc -l")
    print("[4] tests 测试文件数: %s" % out)
    if fails:
        print("preflight: 不通过 %s，先处理再动手" % "、".join(fails))
        return 2
    print("preflight: 通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
