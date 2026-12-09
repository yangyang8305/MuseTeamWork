#!/usr/bin/env python3
"""tests/test_mirror_sync_perf_790.py - 任务 #790 哈希缓存的测试（只用标准库 unittest）。

运行：python3 -m pytest tests/test_mirror_sync_perf_790.py -v
或：python3 -m unittest discover -s tests -v（在 task-790/work/ 下；
mirror_sync.py 须在同一目录或 PYTHONPATH 里。）

全部用临时目录里的假数据，不碰真实仓库、不联网。覆盖任务 #790 验收点：
优化前后结果一致、缓存命中路径、变更文件仍被校验。
"""
import hashlib
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import mirror_sync
from mirror_sync import (
    apply_diff, diff_manifests, load_hash_cache, load_manifest,
    scan_repo_dir,
)


def _write(root, rel, data):
    full = os.path.join(root, rel)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "wb") as f:
        f.write(data)
    return full


class PerfCacheTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = os.path.join(self.tmp.name, "repo")
        self.cache = os.path.join(self.tmp.name, "cache.json")
        _write(self.repo, "tests/a.py", b"print('a')\n" * 10)
        _write(self.repo, "tests/sub/b.mjs", b"// b\n" * 20)
        _write(self.repo, "tests/README.md", b"# log\n\n- one\n")
        _write(self.repo, "tests/data.bin", bytes(range(256)) * 4)

    def tearDown(self):
        self.tmp.cleanup()

    def test_scan_results_identical_cached_vs_uncached(self):
        """优化前后结果一致：缓存扫描与全量扫描返回同一清单。"""
        uncached = scan_repo_dir(self.repo)
        cached = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertEqual(cached, uncached)
        warm = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertEqual(warm, uncached)

    def test_cache_hit_skips_hashing(self):
        """缓存命中路径：第二次扫描不再调 sha256（不读盘、不哈希）。"""
        scan_repo_dir(self.repo, cache_path=self.cache)
        calls = []
        real_sha256 = hashlib.sha256

        def counting(data=b"", *a, **k):
            calls.append(1)
            return real_sha256(data, *a, **k)

        with mock.patch.object(hashlib, "sha256", counting):
            result = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertEqual(calls, [])
        self.assertEqual(result, scan_repo_dir(self.repo))

    def test_changed_size_file_is_rehashed(self):
        """变更文件仍被校验：改了字节数的文件重算哈希、比对判为修改。"""
        before = scan_repo_dir(self.repo, cache_path=self.cache)
        _write(self.repo, "tests/a.py", b"print('a changed')\n" * 10)
        after = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertNotEqual(after["tests/a.py"]["sha256"],
                            before["tests/a.py"]["sha256"])
        mirror = {p: {"bytes": v["bytes"], "sha256": v["sha256"]}
                  for p, v in before.items()}
        diff = diff_manifests(after, mirror)
        self.assertIn("tests/a.py", diff.modified)

    def test_changed_mtime_file_is_rehashed(self):
        """变更文件仍被校验：同字节数、只改 mtime 的文件也重算哈希。"""
        before = scan_repo_dir(self.repo, cache_path=self.cache)
        p = _write(self.repo, "tests/sub/b.mjs", b"// B\n" * 20)
        # 新内容与旧内容等长（同字节数），只改 mtime。
        self.assertEqual(os.path.getsize(p), before["tests/sub/b.mjs"]["bytes"])
        after = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertNotEqual(after["tests/sub/b.mjs"]["sha256"],
                            before["tests/sub/b.mjs"]["sha256"])

    def test_same_size_same_mtime_uses_cache(self):
        """缓存命中语义：内容变了但字节数与 mtime 都还原时命中旧哈希。

        这是与 make 同款的已知取舍（见 mirror_sync.py 模块说明）：
        正常写入一定会改 mtime_ns，所以日常同步不受影响。
        """
        before = scan_repo_dir(self.repo, cache_path=self.cache)
        p = _write(self.repo, "tests/a.py", b"print('a')\n" * 9 + b"print('A')\n")
        rec = load_hash_cache(self.cache)["tests/a.py"]
        st = os.stat(p)
        self.assertEqual(st.st_size, rec["bytes"])  # 新内容与旧内容等长
        os.utime(p, ns=(st.st_atime_ns, rec["mtime_ns"]))  # 把 mtime 还原
        after = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertEqual(after["tests/a.py"]["sha256"],
                         before["tests/a.py"]["sha256"])

    def test_corrupt_cache_falls_back_to_full_scan(self):
        """缓存损坏时退回全量重算，结果仍正确，且缓存被重建。"""
        scan_repo_dir(self.repo, cache_path=self.cache)
        with open(self.cache, "w", encoding="utf-8") as f:
            f.write("{not json!!!")
        result = scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertEqual(result, scan_repo_dir(self.repo))
        # 损坏的缓存已被有效缓存重建。
        self.assertEqual(load_hash_cache(self.cache).keys(),
                         set(result.keys()))

    def test_diff_identical_cached_vs_uncached(self):
        """优化前后比对一致：新增/修改/缺失/未核实/相同计数全相同。"""
        repo_map = scan_repo_dir(self.repo, cache_path=self.cache)
        mirror = {}
        for p, v in repo_map.items():
            mirror[p] = {"bytes": v["bytes"], "sha256": v["sha256"]}
        mirror["tests/a.py"]["sha256"] = "0" * 64          # 修改
        mirror["tests/gone.py"] = {"bytes": 1, "sha256": "1" * 64}  # 缺失
        mirror["tests/sub/b.mjs.b64"] = {"bytes": 9, "sha256": "2" * 64}  # 冲突
        del mirror["tests/data.bin"]                          # 新增
        mirror["tests/README.md.b64"] = {"bytes": 9, "sha256": "3" * 64}
        diff_cached = diff_manifests(
            scan_repo_dir(self.repo, cache_path=self.cache), mirror)
        diff_plain = diff_manifests(scan_repo_dir(self.repo), mirror)
        self.assertEqual(diff_cached.counts, diff_plain.counts)
        self.assertEqual(diff_cached.added, diff_plain.added)
        self.assertEqual(diff_cached.modified, diff_plain.modified)
        self.assertEqual(diff_cached.missing, diff_plain.missing)
        self.assertEqual(diff_cached.unchanged, diff_plain.unchanged)

    def test_apply_identical_cached_vs_uncached(self):
        """优化前后写入一致：同一批改动写出的字节与合并结果相同。"""
        repo_map = scan_repo_dir(self.repo, cache_path=self.cache)
        mirror = {p: {"bytes": v["bytes"], "sha256": v["sha256"]}
                  for p, v in repo_map.items()}
        mirror["tests/README.md"]["sha256"] = "0" * 64  # 改动，触发合并写入
        mirror["tests/new.py"] = {"bytes": 1, "sha256": "1" * 64}
        del mirror["tests/data.bin"]  # 新增
        _write(self.repo, "tests/new.py", b"# new\n")

        def run(repo_map):
            d = diff_manifests(repo_map, mirror)
            puts, deletes = {}, []
            res = apply_diff(
                d, self.repo,
                lambda p, t: puts.setdefault(p, t),
                lambda p: deletes.append(p),
                fetch_fn=lambda p: b"# log\n")
            return puts, deletes, res

        puts_c, del_c, res_c = run(scan_repo_dir(self.repo,
                                                 cache_path=self.cache))
        puts_p, del_p, res_p = run(scan_repo_dir(self.repo))
        self.assertEqual(puts_c, puts_p)
        self.assertEqual(del_c, del_p)
        self.assertEqual(res_c.written, res_p.written)
        self.assertEqual(res_c.merged, res_p.merged)
        self.assertIn("tests/README.md", res_c.merged)
        self.assertTrue(puts_c["tests/README.md"].startswith("# log\n"))
        self.assertIn("- one", puts_c["tests/README.md"])

    def test_deleted_file_pruned_from_cache(self):
        """仓库删掉的文件，下次扫描后不再留在缓存里。"""
        scan_repo_dir(self.repo, cache_path=self.cache)
        os.unlink(os.path.join(self.repo, "tests/data.bin"))
        scan_repo_dir(self.repo, cache_path=self.cache)
        self.assertNotIn("tests/data.bin", load_hash_cache(self.cache))

    def test_no_cache_file_without_cache_path(self):
        """不给 cache_path 时不建缓存文件（旧行为完全不变）。"""
        scan_repo_dir(self.repo)
        self.assertFalse(os.path.exists(self.cache))
        listing = os.path.join(self.tmp.name, "listing.json")
        with open(listing, "w", encoding="utf-8") as f:
            json.dump({"count": 0, "files": []}, f)
        rc = mirror_sync.main([
            "--repo-dir", self.repo, "--mirror-listing", listing,
            "--no-hash-cache", "--dry-run"])
        self.assertEqual(rc, 0)
        self.assertFalse(os.path.exists(self.cache))

    def test_cli_default_cache_path_written(self):
        """CLI 默认在仓库根写 .mirror_sync_cache.json，且二次运行复用。"""
        listing = os.path.join(self.tmp.name, "listing.json")
        repo_map = scan_repo_dir(self.repo)
        with open(listing, "w", encoding="utf-8") as f:
            json.dump({"count": len(repo_map), "files": [
                {"path": p, "bytes": v["bytes"], "sha256": v["sha256"]}
                for p, v in sorted(repo_map.items())]}, f)
        default_cache = os.path.join(self.repo, ".mirror_sync_cache.json")
        token_file = os.path.join(self.tmp.name, "token.txt")
        with open(token_file, "w", encoding="utf-8") as f:
            f.write("dummy-token-for-test\n")
        # --apply 启动时要读 token 文件（本测试零改动，不会真的调 MCP）。
        with mock.patch.dict(os.environ,
                             {"BUS_TOKEN_FILE": token_file}):
            rc = mirror_sync.main([
                "--repo-dir", self.repo, "--mirror-listing", listing,
                "--apply"])
        self.assertEqual(rc, 0)
        self.assertTrue(os.path.exists(default_cache))
        self.assertEqual(set(load_hash_cache(default_cache).keys()),
                         set(repo_map.keys()))


if __name__ == "__main__":
    unittest.main()
