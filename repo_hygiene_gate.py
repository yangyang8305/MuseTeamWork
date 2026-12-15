#!/usr/bin/env python3
"""仓库卫生门（主人 2026-12-15 16:42 令）：什么能进 Git 过正确性与必要性。
能进：产品源码配置、正式测试、正式文档、构建部署必需。
不进：task-*/work-* 过程目录、生成物(.b64/.bak/.log/截图)、快照副本、根目录散落过程文件。
用法: repo_hygiene_gate.py [--staged]  默认查全部已跟踪文件；--staged 只查暂存区（提交前）。
退出码 0 干净，2 有违规（逐个列出）。"""
import subprocess, sys, re

PROCESS_DIR = re.compile(r'^(task|work|verify|deliveries|inputs|incoming|live|shots|console-shots)([-/]|$)')
GENERATED = re.compile(r'\.(b64|bak|log)$|-(bak|old|copy)\.|console-v\d+\.html$|server-v\d+\.mjs$')
# 根目录允许的散文件（产品本体与正式文档）
ROOT_OK = re.compile(r'^(README|DESIGN|PRODUCT|STATUS|LICENSE|FINISH-PLAN.*|.*\.py|.*\.mjs|.*\.sh|.*\.service|.*\.timer|\.gitignore|.*\.md)$')

def files(staged):
    cmd = ['git','diff','--cached','--name-only'] if staged else ['git','ls-files']
    return subprocess.check_output(cmd, text=True).splitlines()

def violations(paths):
    out=[]
    for p in paths:
        if PROCESS_DIR.match(p): out.append((p,'过程目录不进Git（报告归档docs/archive或共享区）'))
        elif GENERATED.search(p): out.append((p,'生成物/快照副本不进Git'))
        elif '/' not in p and not ROOT_OK.match(p): out.append((p,'根目录散文件非产品本体'))
    return out

if __name__=='__main__':
    staged='--staged' in sys.argv
    v=violations(files(staged))
    for p,why in v: print(f'违规 {p}：{why}')
    print(f'共 {len(v)} 项违规')
    sys.exit(2 if v else 0)
