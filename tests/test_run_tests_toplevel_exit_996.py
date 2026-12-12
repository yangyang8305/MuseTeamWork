#!/usr/bin/env python3
"""test_run_tests_toplevel_exit_996.py - run_tests 预检顶层退出扫描测试（#996）。

跑法: python3 tests/test_run_tests_toplevel_exit_996.py [run_tests.py 路径]
缺省测仓库根 run_tests.py（本文件上级目录）；交付布局回落：
同目录 run_tests.py、或上级 run_tests-996.py；也可给基线路径
做对照（基线应多项失败），或用环境变量 RUN_TESTS_996_PATH。
"""
import importlib.util
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
results = []


def check(name, cond, detail=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name
          + ("" if cond else "  " + str(detail)[:300]))


def resolve_path():
    arg = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1].endswith(".py") else None
    if arg:
        return arg
    if os.environ.get("RUN_TESTS_996_PATH"):
        return os.environ["RUN_TESTS_996_PATH"]
    for cand in (os.path.join(os.path.dirname(HERE), "run_tests.py"),
                 os.path.join(HERE, "run_tests.py"),
                 os.path.join(os.path.dirname(HERE), "run_tests-996.py"),
                 os.path.join(HERE, "run_tests-996.py")):
        if os.path.isfile(cand):
            return cand
    return os.path.join(os.path.dirname(HERE), "run_tests.py")


def load_module(path):
    spec = importlib.util.spec_from_file_location("run_tests_996", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def scan(mod, files):
    """在临时仓库根下放 tests/<name> 并跑 check_toplevel_exit。"""
    root = tempfile.mkdtemp()
    os.makedirs(os.path.join(root, "tests"))
    for name, src in files.items():
        with open(os.path.join(root, "tests", name), "w",
                  encoding="utf-8") as f:
            f.write(src)
    return root, mod.check_toplevel_exit(root)


def main():
    path = resolve_path()
    try:
        mod = load_module(path)
    except Exception as e:
        check("加载 run_tests", False, repr(e))
        print("== 0/1 passed (%s)" % path)
        return 1
    scan_fn = getattr(mod, "check_toplevel_exit", None)
    check("预检含 check_toplevel_exit 扫描", callable(scan_fn), scan_fn)
    if not callable(scan_fn):
        for name in ("顶层 sys.exit 报文件名与行号", "__main__ 守卫内不报",
                     "函数/类内不报", "注释/字符串不报",
                     "顶层用例执行循环被报", "raise SystemExit 被报",
                     "预检命中 main 退出非0", "现行 tests/ 全扫无误报"):
            check(name, False, "check_toplevel_exit missing")
        passed = sum(1 for _, ok in results if ok)
        print("== %d/%d passed (%s)" % (passed, len(results), path))
        return 1

    # 1) 顶层 sys.exit：报文件名与行号
    try:
        _, probs = scan(mod, {"test_bad_exit.py":
                              "import sys\n\nprint('x')\nsys.exit(0)\n"})
        check("顶层 sys.exit 报文件名与行号",
              len(probs) == 1 and probs[0]["line"] == 4
              and "test_bad_exit.py" in probs[0]["message"]
              and "4" in probs[0]["message"], probs)
    except Exception as e:
        check("顶层 sys.exit 报文件名与行号", False, repr(e))

    # 2) __main__ 守卫内不报
    try:
        _, probs = scan(mod, {"test_guarded.py":
                              "import sys\n\ndef main():\n    return 0\n\n"
                              "if __name__ == '__main__':\n"
                              "    sys.exit(main())\n"})
        check("__main__ 守卫内不报", probs == [], probs)
    except Exception as e:
        check("__main__ 守卫内不报", False, repr(e))

    # 3) 函数/类内不报
    try:
        _, probs = scan(mod, {"test_in_func.py":
                              "import sys\n\ndef f():\n    sys.exit(1)\n\n"
                              "class T:\n    def m(self):\n"
                              "        raise SystemExit(1)\n"})
        check("函数/类内不报", probs == [], probs)
    except Exception as e:
        check("函数/类内不报", False, repr(e))

    # 4) 注释/字符串不报
    try:
        _, probs = scan(mod, {"test_comment.py":
                              "# sys.exit(0) 在注释里\n"
                              "s = 'sys.exit(0)'\n"
                              't = """raise SystemExit"""\n'})
        check("注释/字符串不报", probs == [], probs)
    except Exception as e:
        check("注释/字符串不报", False, repr(e))

    # 5) 顶层用例执行循环被报
    try:
        _, probs = scan(mod, {"test_loop.py":
                              "def check_x():\n    pass\n\n"
                              "for i in range(3):\n    check_x()\n"
                              "    assert i >= 0\n"})
        check("顶层用例执行循环被报",
              len(probs) == 1 and probs[0]["line"] == 4, probs)
    except Exception as e:
        check("顶层用例执行循环被报", False, repr(e))

    # 6) 顶层 raise SystemExit 被报
    try:
        _, probs = scan(mod, {"test_raise.py": "raise SystemExit(0)\n"})
        check("raise SystemExit 被报",
              len(probs) == 1 and probs[0]["line"] == 1, probs)
    except Exception as e:
        check("raise SystemExit 被报", False, repr(e))

    # 7) 预检命中时 main 退出非 0（套件未启动）
    try:
        root, _ = scan(mod, {"test_bad_exit.py":
                             "import sys\nsys.exit(0)\n"})
        code = mod.main(["--root", root])
        check("预检命中 main 退出非0", code == 2, code)
    except Exception as e:
        check("预检命中 main 退出非0", False, repr(e))

    # 8) 现行 tests/ 全扫无误报（仓库布局：本文件上级为仓库根）
    try:
        repo_root = os.path.dirname(HERE)
        probs = mod.check_toplevel_exit(repo_root)
        check("现行 tests/ 全扫无误报", probs == [], probs[:5])
    except Exception as e:
        check("现行 tests/ 全扫无误报", False, repr(e))

    passed = sum(1 for _, ok in results if ok)
    print("== %d/%d passed (%s)" % (passed, len(results), path))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
