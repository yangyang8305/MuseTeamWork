"""元测试：测试里引用的基线文件默认路径必须在仓库里能解析。

背景（#661 / #690）：成员测试里写的基线文件默认路径，在成员自己的工作区能解析、
在舰队仓库里不存在（#690 的 tests/test_console_usage_nudge_writeback.mjs 默认
../../task-683/server-v75.mjs，仓库里真实基线在仓库根 server-v75.mjs），
靠总管手工发现。本测试跑一遍就拦住这类缺陷，不再靠人工。

扫描范围：仓库 tests/ 下全部 .mjs 与 .py 文件（本文件自身除外——它只谈机制，
不引用任何基线文件；文件内出现的基线名一律不是引用）。

匹配两类引用：
  1. TEST_*_SRC / TEST_SERVER_SRC / TEST_BASELINE_SRC / TEST_WRITEBACK_SRC
     这类环境变量默认值的字符串字面量（JS：process.env.X || '...' / ?? '...'；
     Python：os.environ.get('X', '...') / os.getenv('X', '...')）。
  2. 版本化基线文件名 server-v<数字>.mjs（可带 .b64 后缀），只计入仓库读路径
     上下文：path.join / path.resolve 以 HERE / ROOT / REPO_ROOT / __dirname
     为锚点的参数，或 new URL(..., import.meta.url) 的参数。
     注释、报错文案、文档字符串里的同名文本不是引用，不计入；
     拼到临时目录（tmp / WORK / self.root 等）的同名文件是运行时生成
     的副本，不是仓库引用，也不计入。

解析：引用先按引用文件所在目录解析；若不存在，再按仓库根目录解析
（测试运行时常见写法 path.join(HERE, '..', SRC) 即以仓库根为准）。
解析限定在仓库内：超出仓库根的候选路径不计入——旧版 #690 默认
../../task-683/server-v75.mjs 即便在仓库外的同名目录里存在同名文件，
也不得误判通过（#690 的教训正在于此）。
同一文件里同一基线名的多个候选位置视为“任一存在即通过”
（测试代码本身就是这么写的：先找仓库根、找不到再找 tests/、再找 .b64）。
版本化基线引用在同一目录下有 .b64 孪生文件也算存在
（仓库里基线常以 .b64 存放，测试代码本身也以 .b64 为回落候选）。

Git 历史存在性（#1004）：2026-12-12 主人下令删除根目录历史文件 188 项后，
被引用的旧基线（如 server-v45/v46/v55.mjs）不在工作区、但在 Git 历史里，
run_tests.py 预检已能从历史物化（#1003）；本测试独立扫描、不依赖物化链接
在场，改为认 Git 历史存在性（同 #1003 口径）：候选路径在工作区不存在时，
用 git --literal-pathspecs log --all 列出触碰过该路径的提交（新到旧），
逐个 git cat-file -e <提交>:<路径> 确认，任一提交里存在即算解析得到
（删除提交本身不存在、自动跳过，首个存在者即最近存在过的版本）。
工作区里真实存在的文件（含 run_tests 物化的临时链接）照常先算存在。
真不存在的引用（工作区与全部 Git 历史都没有，如从未提交过的
server-v999999.mjs）仍报红，不放水；不在 Git 仓库里、git 不可用或
历史被截断（浅克隆）查不到时同样报红，不静默通过。allowlist 不因此扩大。

无法静态解析的引用（默认值不是字符串字面量）不判失败，只在输出里逐条列出。

allowlist：ALLOWLIST = {('tests/xxx.mjs', '引用'): '原因'}，只放经核对
确属故意不存在的引用（如负向测试用的缺失文件），每条写清原因；
allowlist 为空时全过；allowlist 里的条目若在扫描中已不存在会单独报错（防腐烂）。

运行（仓库根目录）：
  python3 -m unittest tests.test_baseline_refs_resolve -v
或
  python3 -m unittest discover -s tests -k baseline_refs -v
"""

import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

TESTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TESTS_DIR.parent
SELF_NAME = Path(__file__).name

# allowlist：{(引用文件相对仓库的路径, 引用字面量): 原因}。
# 只放经核对确属故意不存在的引用（如负向测试用的缺失文件），每条写清原因。
ALLOWLIST = {}

# #690 订正后的基线默认路径（总管手工改定）：测试文件在 tests/ 下时，
# 按引用文件所在目录解析应得到仓库根的 server-v75.mjs。
KNOWN_690_TEST = "tests/test_console_usage_nudge_writeback.mjs"
KNOWN_690_BASELINE_DEFAULT = "../server-v75.mjs"

_ENV_VAR = r"TEST_[A-Z0-9_]*_SRC"
_JS_ENV_RE = re.compile(
    r"process\.env\.(" + _ENV_VAR + r")\s*(?:\|\||\?\?)\s*(['\"])"
    r"((?:\\.|(?!\2).)*)\2"
)
_PY_ENV_RE = re.compile(
    r"os\.environ\.get\(\s*['\"](" + _ENV_VAR + r")['\"]\s*,\s*(['\"])"
    r"((?:\\.|(?!\2).)*)\2\s*\)"
    r"|os\.getenv\(\s*['\"](" + _ENV_VAR + r")['\"]\s*,\s*(['\"])"
    r"((?:\\.|(?!\4).)*)\4\s*\)"
)
_JS_ENV_USE_RE = re.compile(r"process\.env\.(" + _ENV_VAR + r")\b")
_PY_ENV_USE_RE = re.compile(
    r"os\.environ\.get\(\s*['\"](" + _ENV_VAR + r")['\"]"
    r"|os\.getenv\(\s*['\"](" + _ENV_VAR + r")['\"]"
)
_VERSIONED = re.compile(r"server-v\d+\.mjs(?:\.b64)?")
# 路径形状的字面量：无空白、无中文、无括号，形如 ../x.mjs、x.mjs、a/b-v1.mjs。
_PATH_SHAPE = re.compile(r"^[\w./\-+]+$")
_ANCHORS = {"HERE", "ROOT", "REPO_ROOT", "__dirname"}


def _strip_comments(text, lang):
    """去注释（保留换行以便行号不变）：// 与 /* */（.mjs）、#（.py）。

    字符串字面量内的注释标记不处理；模板字面量 / 三引号字符串按整段处理。
    """
    out = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        if lang == "mjs" and text.startswith("//", i):
            j = text.find("\n", i)
            j = n if j < 0 else j
            out.append(" " * (j - i))
            i = j
        elif lang == "mjs" and text.startswith("/*", i):
            j = text.find("*/", i + 2)
            j = n if j < 0 else j + 2
            out.append("".join(" " if c != "\n" else "\n" for c in text[i:j]))
            i = j
        elif lang == "py" and ch == "#":
            j = text.find("\n", i)
            j = n if j < 0 else j
            out.append(" " * (j - i))
            i = j
        elif ch in ("'", '"', "`"):
            triple = lang == "py" and text.startswith(ch * 3, i)
            quote = ch * 3 if triple else ch
            j = i + len(quote)
            while j < n:
                if text[j] == "\\":
                    j += 2
                    continue
                if text.startswith(quote, j):
                    j += len(quote)
                    break
                j += 1
            out.append(text[i:j])
            i = j
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def _string_literals(text):
    """产出 (字面量内容, 行号)：全部单/双/反引号与三引号字符串字面量。"""
    literals = []
    i, n = 0, len(text)
    line = 1
    while i < n:
        ch = text[i]
        if ch == "\n":
            line += 1
            i += 1
            continue
        if ch in ("'", '"', "`"):
            triple = text.startswith(ch * 3, i)
            quote = ch * 3 if triple else ch
            start_line = line
            j = i + len(quote)
            buf = []
            while j < n:
                if text[j] == "\\" and j + 1 < n:
                    buf.append(text[j:j + 2])
                    j += 2
                    continue
                if text.startswith(quote, j):
                    j += len(quote)
                    break
                if text[j] == "\n":
                    line += 1
                buf.append(text[j])
                j += 1
            literals.append(("".join(buf), start_line))
            i = j
        else:
            i += 1
    return literals


def _split_top_level_args(text):
    """按顶层逗号切分调用参数（不跨括号/引号）。"""
    args, depth, cur = [], 0, []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        if ch in ("'", '"', "`"):
            triple = text.startswith(ch * 3, i)
            quote = ch * 3 if triple else ch
            j = i + len(quote)
            while j < n:
                if text[j] == "\\":
                    j += 2
                    continue
                if text.startswith(quote, j):
                    j += len(quote)
                    break
                j += 1
            cur.append(text[i:j])
            i = j
        elif ch in ("([{"):
            depth += 1
            cur.append(ch)
            i += 1
        elif ch in (")]}"):
            depth -= 1
            cur.append(ch)
            i += 1
        elif ch == "," and depth == 0:
            args.append("".join(cur))
            cur = []
            i += 1
        else:
            cur.append(ch)
            i += 1
    args.append("".join(cur))
    return args


def _find_calls(text):
    """产出 (调用名, 参数原文, 行号)：path.join / path.resolve / new URL。"""
    calls = []
    for m in re.finditer(r"(path\.(?:join|resolve)|new\s+URL)\s*\(", text):
        start = m.end()
        depth, j = 1, start
        while j < len(text) and depth > 0:
            if text[j] in ("'", '"', "`"):
                triple = text.startswith(text[j] * 3, j)
                quote = text[j] * 3 if triple else text[j]
                k = j + len(quote)
                while k < len(text):
                    if text[k] == "\\":
                        k += 2
                        continue
                    if text.startswith(quote, k):
                        k += len(quote)
                        break
                    k += 1
                j = k
            elif text[j] == "(":
                depth += 1
                j += 1
            elif text[j] == ")":
                depth -= 1
                j += 1
            else:
                j += 1
        calls.append((m.group(1), text[start:j - 1],
                      text.count("\n", 0, m.start()) + 1))
    return calls


class _Ref:
    """一条基线引用。kind：'env-default' 或 'versioned'。"""

    def __init__(self, path, line, kind, literal, candidates, note=""):
        self.path = path                # 引用文件（相对仓库）
        self.line = line
        self.kind = kind
        self.literal = literal
        self.candidates = candidates    # 待核对的仓库内候选路径（Path，相对仓库根）
        self.note = note

    def key(self):
        return (self.path, self.literal)

    def __repr__(self):
        return "%s:%s %s %r -> %s" % (
            self.path, self.line, self.kind, self.literal,
            [str(c) for c in self.candidates])


def _is_versioned_basename(name):
    return bool(_VERSIONED.search(name)) and _PATH_SHAPE.match(name)


def _scan_file(path):
    """扫描一个测试文件，返回 (refs, unparsed)。

    refs：_Ref 列表；unparsed：无法静态解析的 TEST_*_SRC 引用描述。
    """
    rel = str(path.relative_to(REPO_ROOT))
    lang = "py" if path.suffix == ".py" else "mjs"
    raw = path.read_text(encoding="utf-8", errors="replace")
    text = _strip_comments(raw, lang)
    refs, unparsed = [], []

    # --- 1. 环境变量默认值 ---
    env_matches = []
    for m in _JS_ENV_RE.finditer(text):
        env_matches.append((m.group(1), m.group(3),
                            text.count("\n", 0, m.start()) + 1))
    for m in _PY_ENV_RE.finditer(text):
        if m.group(1) is not None:
            env_matches.append((m.group(1), m.group(3),
                                text.count("\n", 0, m.start()) + 1))
        else:
            env_matches.append((m.group(4), m.group(6),
                                text.count("\n", 0, m.start()) + 1))
    covered = set()
    for var, literal, line in env_matches:
        covered.add((var, line))
        if not _PATH_SHAPE.match(literal):
            unparsed.append("%s:%s %s 默认值 %r 不是路径形状，无法解析"
                            % (rel, line, var, literal))
            continue
        base_dir = path.parent
        cands = []
        for base in (base_dir, REPO_ROOT):
            cand = _rel_to_repo(os.path.normpath(os.path.join(base, literal)))
            if cand not in cands:
                cands.append(cand)
        refs.append(_Ref(rel, line, "env-default", literal, cands,
                         note="env %s" % var))
    for use_re in (_JS_ENV_USE_RE, _PY_ENV_USE_RE):
        for m in use_re.finditer(text):
            var = m.group(1) or m.group(2)
            line = text.count("\n", 0, m.start()) + 1
            if (var, line) not in covered:
                unparsed.append("%s:%s %s 的默认值不是字符串字面量，"
                                "无法静态解析" % (rel, line, var))

    # --- 2. 版本化基线文件名（只计仓库读路径上下文） ---
    for call, argtext, line in _find_calls(text):
        args = _split_top_level_args(argtext)
        lits = []
        for arg in args:
            lits.extend(_string_literals(arg))
        if not any(_VERSIONED.search(content) for content, _ in lits):
            continue
        if call.startswith("new"):
            # new URL('...', import.meta.url)：相对引用文件所在目录。
            for content, _ in lits:
                if _is_versioned_basename(content):
                    cand = _rel_to_repo(os.path.normpath(
                        os.path.join(path.parent, content)))
                    refs.append(_Ref(rel, line, "versioned", content,
                                     _with_b64_twin(cand)))
            continue
        first = args[0].strip() if args else ""
        if first not in _ANCHORS:
            continue  # 拼到临时目录 / 工作目录的是运行时副本，不是仓库引用
        anchor_dir = TESTS_DIR if first in ("HERE", "__dirname") else REPO_ROOT
        parts, has_variable = [], False
        for arg in args[1:]:
            arg_lits = _string_literals(arg)
            stripped = arg.strip()
            if len(arg_lits) == 1 and stripped in (
                    "'%s'" % arg_lits[0][0], '"%s"' % arg_lits[0][0],
                    "`%s`" % arg_lits[0][0]):
                parts.append(arg_lits[0][0])
            else:
                # 变量或混合表达式（如 path.join(HERE, '..', SERVER_SRC)）：
                # 其中的基线由 env-default 规则覆盖，这里不重复报。
                has_variable = True
        if not any(_VERSIONED.search(p) for p in parts):
            continue
        if has_variable:
            unparsed.append(
                "%s:%s path 调用里版本化基线与变量混用，无法静态解析：%s"
                % (rel, line, "/".join(parts)))
            continue
        cand = _rel_to_repo(os.path.normpath(
            os.path.join(anchor_dir, *parts)))
        refs.append(_Ref(rel, line, "versioned", "/".join(parts),
                         _with_b64_twin(cand)))
    return refs, unparsed


def _rel_to_repo(path):
    """把绝对路径换算成相对仓库根的路径；仓库外的返回原绝对路径。"""
    try:
        return Path(path).relative_to(REPO_ROOT)
    except ValueError:
        return Path(path)


def _with_b64_twin(cand):
    """版本化基线引用的候选路径：原文 + 同目录 .b64 孪生文件。"""
    cands = [cand]
    if cand.suffix == ".mjs" and not str(cand).endswith(".b64"):
        twin = Path(str(cand) + ".b64")
        if twin != cand:
            cands.append(twin)
    return cands


def _scan_repo():
    """扫描 tests/ 下全部 .mjs 与 .py 文件，返回 (refs, unparsed, files)。"""
    files = sorted(
        [p for p in TESTS_DIR.rglob("*.mjs") if "__pycache__" not in p.parts]
        + [p for p in TESTS_DIR.rglob("*.py") if "__pycache__" not in p.parts]
    )
    files = [p for p in files if p.name != SELF_NAME]
    refs, unparsed = [], []
    for path in files:
        r, u = _scan_file(path)
        refs.extend(r)
        unparsed.extend(u)
    return refs, unparsed, files


def _exists_in_repo(cand, repo_root=None):
    # 只认仓库内的路径：超出仓库根的候选（如 ../../.. 逃出仓库）不计入，
    # 即便仓库外的同名文件恰好存在。物化临时链接指向真实文件时 is_file
    # 为真，照常算存在，但本测试不依赖链接在场（见 _resolves）。
    if Path(cand).is_absolute() or ".." in Path(cand).parts:
        return False
    return ((repo_root or REPO_ROOT) / cand).is_file()


_GIT_HISTORY_CACHE = {}


def _git_history_exists(cand, repo_root=None):
    """候选路径是否在 Git 历史任一提交里存在过（#1004，同 #1003 口径）。

    git --literal-pathspecs log --all 列出触碰过该路径的提交（新到旧），
    逐个 git cat-file -e <提交>:<路径> 确认；删除提交本身不存在、自动
    跳过。路径以参数数组传递并加 --literal-pathspecs，特殊字符不经
    shell、不被当 pathspec 通配符。只查仓库内相对路径；不在 Git 仓库、
    git 不可用或查不到一律返回 False（仍报红，不静默通过）。
    """
    root = Path(repo_root or REPO_ROOT)
    cand = Path(cand)
    if cand.is_absolute() or ".." in cand.parts or not cand.parts:
        return False
    rel = cand.as_posix()
    # .b64 本身从未进 Git、但同名原文在历史里时认原文
    # （server-v87.mjs.b64 实测，同 run_tests 物化口径）。
    if rel.endswith(".b64") and _git_history_exists(rel[:-4], repo_root):
        return True
    key = (str(root), rel)
    if key in _GIT_HISTORY_CACHE:
        return _GIT_HISTORY_CACHE[key]
    found = False
    try:
        log = subprocess.run(
            ["git", "-C", str(root), "--literal-pathspecs", "log",
             "--all", "--format=%H", "--", rel],
            capture_output=True, text=True, timeout=60)
        if log.returncode == 0:
            for commit in log.stdout.split():
                probe = subprocess.run(
                    ["git", "-C", str(root), "cat-file", "-e",
                     "%s:%s" % (commit, rel)],
                    capture_output=True, text=True, timeout=60)
                if probe.returncode == 0:
                    found = True
                    break
    except (OSError, subprocess.TimeoutExpired):
        found = False
    _GIT_HISTORY_CACHE[key] = found
    return found


def _resolves(cand, repo_root=None):
    """引用候选是否解析得到：工作区存在，或 Git 历史里存在过。"""
    return _exists_in_repo(cand, repo_root) or \
        _git_history_exists(cand, repo_root)


class BaselineRefsResolveTest(unittest.TestCase):
    def test_all_baseline_refs_resolve(self):
        """全部基线引用都能在仓库里解析到（allowlist 除外）。"""
        refs, unparsed, files = _scan_repo()
        missing, allowlisted, history_only = [], [], []
        seen_groups = {}
        for ref in refs:
            if (ref.path, ref.literal) in ALLOWLIST or \
                    (ref.path, os.path.basename(ref.literal)) in ALLOWLIST:
                allowlisted.append(ref)
                continue
            if ref.kind == "versioned":
                # 同一文件同一基线名的多个候选位置任一存在即通过。
                group_key = (ref.path, re.sub(r"\.b64$", "",
                                              os.path.basename(ref.literal)))
                seen_groups.setdefault(group_key, []).append(ref)
                continue
            if any(_exists_in_repo(c) for c in ref.candidates):
                continue
            if any(_git_history_exists(c) for c in ref.candidates):
                history_only.append(ref)
                continue
            missing.append(ref)
        for (fpath, _base), group in seen_groups.items():
            cands = [c for ref in group for c in ref.candidates]
            if any(_exists_in_repo(c) for c in cands):
                continue
            if any(_git_history_exists(c) for c in cands):
                history_only.extend(group)
                continue
            missing.extend(group)
        print("\n[baseline-refs] 扫描 %d 个文件，%d 条引用（%d 条 env 默认值，"
              "%d 条版本化基线），%d 条 allowlist，%d 条无法静态解析，"
              "%d 条靠 Git 历史解析（工作区已删、历史存在）"
              % (len(files), len(refs),
                 sum(1 for r in refs if r.kind == "env-default"),
                 sum(1 for r in refs if r.kind == "versioned"),
                 len(allowlisted), len(unparsed), len(history_only)))
        for ref in history_only:
            print("[baseline-refs] Git 历史存在：%s" % ref)
        for item in unparsed:
            print("[baseline-refs] 未解析（只报告，不判失败）：" + item)
        for ref in allowlisted:
            print("[baseline-refs] allowlist 放行：%s" % ref)
        if missing:
            detail = "\n".join(
                "  %s:%s %s %r 试过：%s" % (
                    r.path, r.line, r.kind, r.literal,
                    ", ".join(str(c) for c in r.candidates))
                for r in missing)
            self.fail("以下基线引用在仓库里解析不到（共 %d 条）：\n%s"
                      % (len(missing), detail))

    def test_known_690_corrected_path(self):
        """#690 订正后路径 ../server-v75.mjs 须在扫描范围内且通过。"""
        refs, _unparsed, _files = _scan_repo()
        target = REPO_ROOT / KNOWN_690_TEST
        if not target.is_file():
            self.skipTest("%s 尚未放进 tests/，#690 订正路径暂无文件可验"
                          % KNOWN_690_TEST)
        found = [r for r in refs
                 if r.path == KNOWN_690_TEST and r.kind == "env-default"
                 and "BASELINE" in r.note]
        self.assertTrue(found, "%s 里没有找到 TEST_BASELINE_SRC 默认值"
                        % KNOWN_690_TEST)
        for ref in found:
            self.assertEqual(ref.literal, KNOWN_690_BASELINE_DEFAULT,
                             "%s 的 TEST_BASELINE_SRC 默认值应为订正后路径 %s"
                             % (KNOWN_690_TEST, KNOWN_690_BASELINE_DEFAULT))
            self.assertTrue(
                any(_resolves(c) for c in ref.candidates),
                "%s 的订正路径 %s 在仓库里解析不到，试过：%s"
                % (KNOWN_690_TEST, ref.literal,
                   ", ".join(str(c) for c in ref.candidates)))

    def test_allowlist_entries_documented(self):
        """allowlist 每条有原因，且指向扫描中真实存在的引用（防腐烂）。"""
        refs, _unparsed, _files = _scan_repo()
        present = {(r.path, r.literal) for r in refs} | \
            {(r.path, os.path.basename(r.literal)) for r in refs}
        for (fpath, literal), reason in ALLOWLIST.items():
            self.assertTrue(isinstance(reason, str) and reason.strip(),
                            "allowlist %r 缺少原因" % ((fpath, literal),))
            self.assertIn((fpath, literal), present,
                          "allowlist 条目 %r 在扫描中已不存在，请删除"
                          % ((fpath, literal),))

    def test_git_history_recognition_and_true_missing(self):
        """#1004：已删但历史存在的基线认，真不存在的引用仍不认。

        临时 Git 仓库里提交 server-v1.mjs 后删除：工作区不存在、
        Git 历史存在，_resolves 应为真；从未提交过的
        server-v999999.mjs 应为假（负面，证明不放水）；逃出仓库的
        ../ 路径与不在 Git 仓库里的缺失文件同样为假。
        """
        def git(root, *args):
            return subprocess.run(
                ["git", "-C", str(root), "-c", "user.email=t@t",
                 "-c", "user.name=t"] + list(args),
                capture_output=True, text=True, timeout=60)

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            if git(root, "init", "-q").returncode != 0:
                self.skipTest("git 不可用，无法验 Git 历史存在性")
            (root / "server-v1.mjs").write_text("// v1\n",
                                                encoding="utf-8")
            git(root, "add", "server-v1.mjs")
            self.assertEqual(git(root, "commit", "-q", "-m", "add").returncode, 0)
            git(root, "rm", "-q", "server-v1.mjs")
            self.assertEqual(
                git(root, "commit", "-q", "-m", "delete").returncode, 0)
            self.assertFalse(_exists_in_repo("server-v1.mjs", root))
            self.assertTrue(_git_history_exists("server-v1.mjs", root))
            self.assertTrue(_resolves("server-v1.mjs", root))
            # 真不存在：工作区与全部历史都没有，仍报红
            self.assertFalse(_resolves("server-v999999.mjs", root))
            self.assertFalse(_resolves("../server-v1.mjs", root))
        with tempfile.TemporaryDirectory() as td:
            # 不在 Git 仓库里：缺失不静默通过
            self.assertFalse(_resolves("server-v1.mjs", Path(td)))

    def test_scanner_finds_known_refs(self):
        """扫描器不是空转：至少找到一条引用，且覆盖已知的真实引用。"""
        refs, _unparsed, files = _scan_repo()
        self.assertGreater(len(files), 0, "tests/ 下没有扫描到任何测试文件")
        self.assertGreater(len(refs), 0,
                           "扫描器一条基线引用都没找到，可能是匹配规则失效")
        known = [r for r in refs
                 if r.path == "tests/test_console_task_review_live.mjs"
                 and r.literal.endswith("server-v75.mjs")]
        if (REPO_ROOT / "tests/test_console_task_review_live.mjs").is_file():
            self.assertTrue(
                known,
                "扫描器没有找到 test_console_task_review_live.mjs 里的 "
                "../server-v75.mjs 引用，匹配规则可能失效")


if __name__ == "__main__":
    unittest.main()
