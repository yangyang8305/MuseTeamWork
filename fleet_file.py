#!/usr/bin/env python3
"""fleet_file.py - reference-based file exchange over the bus shared workspace.

put <local-file>:
  Stores the file in the shared workspace as <name>.b64 (base64 text) and
  prints a reference block: shared name, original size, sha256, media type.
  Task/message bodies carry ONLY the reference, never the content.

get <shared-name> <sha256> <out-file>:
  Fetches the .b64 from the shared workspace, decodes, verifies sha256 and
  size, writes the binary to <out-file>. Exits non-zero on mismatch.

get <shared-name> <sha256> (task #518: three-argument form):
  If the second argument is a full 64-char hex sha256 (case-insensitive),
  it is treated as an explicit sha and the output defaults to the shared
  name with a trailing ".b64" stripped (.b64 files are decoded to disk,
  non-.b64 names are written as-is). Otherwise the three-argument form
  below (lookup mode) applies, with the second argument as the out file.

get <shared-name> <out-file>:
  Same, but the expected sha256 is first read from workspace_list_files
  (task #394: list entries now carry sha256). Fails if the file is not
  listed or the entry has no sha256 (old relay).

Raw files (task #413: shared name NOT ending in .b64, e.g. reviews40/*.md):
  The stored text is written as-is (no base64 decode); the sha256 checked
  is the stored text's own sha256 (same value as the list field). The
  printed JSON carries "raw": true. put() is unchanged.

Raw .b64 name holding raw text (task #453: e.g. tests/*.mjs.b64 storing
  raw .mjs text, not base64): base64 decode failure no longer errors out;
  the raw text is written as-is with a WARNING (raw-text fallback) and
  its sha256; lookup mode verifies against the list sha, explicit mode
  against the raw-text sha. Valid base64, double-encoded (#420) and
  non-.b64 raw (#413) paths are unchanged.

Same-name upload conflict guard (task #470: put checks
workspace_list_files first):
  If a file with the same shared name already exists and its stored-text
  sha256 differs from the text about to be uploaded, the write is refused,
  exits non-zero, and prints the existing file's sha256. Identical content
  is allowed (idempotent re-upload). --force overrides the guard. A failed
  list read fails closed (nothing is written). Comparison uses the same
  measure as the list field: the sha256 of the stored text (for .b64
  files, the base64 text itself), not the decoded file bytes.

  Task #523: if the workspace_list_files read itself raises (e.g. a
  transient tunnel/proxy drop), check_put_conflict retries once after
  2 seconds; only if the retry also fails does it fail closed as before.
  Same-name-different-content refusal, same-content allow, and --force
  override are unchanged.

--force different-content overwrite (task #525, option (a)):
  The relay itself refuses a same-name different-content
  workspace_put_file with an empty (non-JSON) response, so skipping the
  client-side guard was not enough and mcp() crashed with
  JSONDecodeError. Now mcp() raises RelayResponseError with a clear
  message on an empty/non-JSON/malformed relay response (never a raw
  traceback), and do_put(force=True) first tries the put directly --
  same-content --force and new-file put are unchanged and still skip
  the list check entirely. Only if that put is refused with a
  RelayResponseError does it fall back to: list files and confirm the
  existing entry really has different content (same content, missing
  entry, or missing sha256 all fail closed without deleting), delete
  the old file, list again to verify it is gone, then put again. Any
  failure along the way prints a clear error and exits non-zero.

put 双层编码防护（任务 #570）：
  本地文件名以 .b64 结尾、且文件内容本身就是严格 base64 文本（去空白
  后 base64.b64decode(validate=True) 通过、且重编码后与原文一致，忽略
  末尾 = 填充差异）时，put 直接拒绝：打印明确错误、退出码非零、共享
  区不产生任何新文件。只有显式 --allow-double-b64 才放行这类文件；
  --force（同名覆盖）不能代替它，双层编码拒绝仍生效。正常原文 put
  （普通源码、非 .b64 名的 base64 内容等）不受影响。get 与
  check_put_conflict 的既有行为不动。

get 写盘去 .b64 后缀（任务 #671）：
  get 写盘前，若本次实际写的是解码后字节（非 raw-text fallback），且
  out 以 .b64 结尾，把 out 去掉 .b64 后缀再写；输出 JSON 的 written
  字段写实际落盘名，另附一行 stderr 提示原名与改后名。显式
  --keep-b64-name 可越过（保留原名）。raw-text fallback 与非 .b64
  共享名行为不变；三参数显式 sha 的默认输出名本来就已去后缀，不变。

sha256 prefix get (task #515):
  get <shared> <prefix> <out> accepts a short hex prefix (< 64 chars)
  instead of a full sha256. Resolution order:
  1. workspace_list_files: entries whose list sha256 starts with the
     prefix. Exactly one match and it is the requested file -> verify
     the stored-text sha (lookup mode) and decode as usual.
  2. Otherwise, if the prefix matches no list sha, try the requested
     file's own content sha (decoded bytes for .b64, raw text otherwise,
     incl. the double-encoded inner sha): a match fetches it with the
     resolved full sha, exactly as if the full sha had been given.
  More than one list match -> error listing the candidates; no match
  anywhere -> error; a non-hex prefix -> error before any bus call.
  A full 64-char sha is unchanged (explicit mode, no list call).
"""
import base64
import binascii
import hashlib
import json
import mimetypes
import os
import sys
import time
import urllib.request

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


_SECRETS = None


def _secrets():
    """延迟读中转凭证（任务 #1565）：导入期不读文件，首次真正调用
    中转时才读并缓存；--help / import 在无凭证目录也能退出 0。"""
    global _SECRETS
    if _SECRETS is None:
        _SECRETS = _read_bus_credentials()
    return _SECRETS
hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host（2026-12-09 22:49 轮定位：凭证轮换后
# 过期凭证会被拒；urllib 会把代理 URL 里的 userinfo 转成 Proxy-Authorization 头）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {})
)


class RelayResponseError(Exception):
    """中转返回空响应/非 JSON/结构异常（任务 #525）。

    中转 workspace_put_file 同名异内容拒绝写入时返回空响应（非 JSON），
    旧版 mcp() 在 json.loads 上崩 JSONDecodeError 抛 traceback。改抛本
    异常并带清晰信息，调用方据此报错退出非零，或在 --force 时走
    先删旧再传的回退路径。
    """


def mcp(name, args, timeout=120):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": args}}).encode()
    _key, _tok = _secrets()
    req = urllib.request.Request(BASE + "/mcp", data=body, headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "x-bus-key": _key, "x-agent-token": _tok})
    with OPENER.open(req, timeout=timeout) as r:
        raw = r.read().decode(errors="replace")
    if not raw.strip():
        raise RelayResponseError(
            f"empty response from relay for {name} (the relay returns an "
            f"empty, non-JSON response when it refuses a same-name "
            f"different-content workspace_put_file)")
    try:
        d = json.loads(raw)
        text = d["result"]["content"][0]["text"]
    except (ValueError, KeyError, IndexError, TypeError) as e:
        raise RelayResponseError(
            f"malformed response from relay for {name}: {e}; "
            f"response starts with {raw[:200]!r}") from None
    if d["result"].get("isError"):
        raise RelayResponseError(f"relay error for {name}: {text[:500]}")
    try:
        return json.loads(text)
    except ValueError:
        raise RelayResponseError(
            f"non-JSON result from relay for {name}: {text[:500]!r}") from None


def _list_files_with_retry():
    """读 workspace_list_files，失败重试一次（间隔 2 秒，任务 #523）。

    成功返回文件条目列表；两次都失败返回 (None, last_error)。
    """
    last_error = None
    for attempt in range(2):
        try:
            listed = mcp("workspace_list_files",
                         {"agent": "chovy", "token": _secrets()[1]})
            files = listed.get("files", []) if isinstance(listed, dict) else []
            return files, None
        except Exception as e:
            last_error = e
            if attempt == 0:
                time.sleep(2)
    return None, last_error


def check_put_conflict(shared, text):
    """同名上传冲突防护（任务 #470；任务 #523：列表读失败重试一次）。

    返回 None 表示可以写；返回错误信息字符串表示拒绝写入。
    比较口径与 workspace_list_files 的 sha256 字段一致：所存文本
    （.b64 文件即 base64 文本本身）的 sha256。
    列表读失败（抛错）时重试一次（间隔 2 秒）；两次都失败才按原样
    fail closed 拒绝写入；同名异内容拒绝、同内容放行、--force 越过
    等既有行为不变。
    """
    files, last_error = _list_files_with_retry()
    if files is None:
        return (f"workspace_list_files failed ({last_error}); refusing to write "
                f"{shared} (fail closed)")
    entry = next((f for f in files if f.get("path") == shared), None)
    if entry is None:
        return None
    existing_sha = entry.get("sha256")
    if not existing_sha:
        return (f"{shared} already exists but its list entry has no sha256 "
                f"(old relay?); refusing to overwrite (fail closed)")
    new_sha = hashlib.sha256(text.encode()).hexdigest()
    if new_sha == existing_sha:
        return None  # 内容相同，幂等重传，放行
    return (f"CONFLICT: {shared} already exists with different content; "
            f"existing sha256 {existing_sha} (use --force to overwrite)")


def _force_overwrite(shared, text, first_error):
    """--force 直传被中转拒绝后的回退（任务 #525 方案 (a)）。

    先查列表确认旧文件确实是异内容（同内容/不存在/无 sha256 都不删、
    fail closed），再删旧文件、查列表核对已不存在，最后重新上传。
    成功返回 None；失败返回清晰的错误信息字符串（不抛 traceback）。
    """
    files, last_error = _list_files_with_retry()
    if files is None:
        return (f"--force put of {shared} was refused by the relay "
                f"({first_error}) and workspace_list_files then failed "
                f"({last_error}); not deleting anything (fail closed)")
    entry = next((f for f in files if f.get("path") == shared), None)
    if entry is None:
        return (f"--force put of {shared} was refused by the relay "
                f"({first_error}) but {shared} is not in the workspace "
                f"list; nothing to delete, giving up")
    existing_sha = entry.get("sha256")
    if not existing_sha:
        return (f"--force put of {shared} was refused by the relay "
                f"({first_error}) and its list entry has no sha256 "
                f"(old relay?); refusing to delete (fail closed)")
    if existing_sha == hashlib.sha256(text.encode()).hexdigest():
        return (f"--force put of {shared} was refused by the relay "
                f"({first_error}) although the existing content is "
                f"identical; not deleting, giving up")
    try:
        mcp("workspace_delete_file",
            {"agent": "chovy", "token": _secrets()[1], "path": shared})
    except Exception as e:
        return (f"--force overwrite of {shared}: deleting the old file "
                f"failed ({e}); not uploading")
    files, last_error = _list_files_with_retry()
    if files is None:
        return (f"--force overwrite of {shared}: old file deleted but "
                f"workspace_list_files then failed ({last_error}); "
                f"cannot verify it is gone, not uploading (fail closed)")
    if any(f.get("path") == shared for f in files):
        return (f"--force overwrite of {shared}: old file still present "
                f"after delete; not uploading")
    try:
        mcp("workspace_put_file",
            {"agent": "chovy", "token": _secrets()[1], "path": shared, "text": text})
    except Exception as e:
        return (f"--force overwrite of {shared}: old file deleted and "
                f"verified gone, but re-upload failed ({e})")
    return None


def _is_double_b64(name, data):
    """任务 #570：本地文件是不是“已编码的 .b64 文本”。

    文件名以 .b64 结尾、且内容本身就是严格 base64 文本（去空白后
    base64.b64decode(validate=True) 通过、且重编码后与去空白后的原文
    一致，忽略末尾 = 填充差异）时为真。内容含非 ASCII 字节、解码失败、
    或重编码不一致时为假。空文件与过短文本（< 4 字符）不算。
    """
    if not name.endswith(".b64"):
        return False
    try:
        text = data.decode("ascii")
    except UnicodeDecodeError:
        return False
    stripped = "".join(text.split())
    if len(stripped) < 4:
        return False
    # 容忍末尾 = 填充缺失：先按需补齐到 4 的倍数再严格解码。
    padded = stripped + "=" * (-len(stripped) % 4)
    try:
        decoded = base64.b64decode(padded, validate=True)
    except (ValueError, binascii.Error):
        return False
    return (base64.b64encode(decoded).decode().rstrip("=")
            == stripped.rstrip("="))


def do_put(path, force=False, allow_double_b64=False):
    data = open(path, "rb").read()
    name = os.path.basename(path)
    shared = name + ".b64"
    if not allow_double_b64 and _is_double_b64(name, data):
        # 任务 #570：已编码的 .b64 文本再上传会悄无声息编出双层编码文件
        # （如 server-v62.mjs.b64.b64）。直接拒绝，不产生任何新文件；
        # --force 不能代替 --allow-double-b64。
        print(f"REFUSED: {name} looks like already-base64-encoded text; "
              f"refusing to upload as {shared} (would create a "
              f"double-encoded file). Use --allow-double-b64 to upload "
              f"it anyway.", file=sys.stderr)
        return 1
    sha = hashlib.sha256(data).hexdigest()
    text = base64.b64encode(data).decode()
    if not force:
        refused = check_put_conflict(shared, text)
        if refused:
            print(f"REFUSED: {refused}", file=sys.stderr)
            return 1
    try:
        mcp("workspace_put_file", {"agent": "chovy", "token": _secrets()[1],
                                   "path": shared, "text": text})
    except RelayResponseError as e:
        if not force:
            print(f"ERROR: put of {shared} failed: {e}", file=sys.stderr)
            return 1
        # --force：中转侧同名异内容拒绝（空响应）时先删旧再传（#525）。
        # 同内容 --force 与新文件 put 在上面已直传成功，不走这里，
        # 行为与旧版一致（不查列表、不删文件）。
        refused = _force_overwrite(shared, text, e)
        if refused:
            print(f"ERROR: {refused}", file=sys.stderr)
            return 1
    ref = {"file": shared, "size": len(data), "sha256": sha,
           "mediaType": mimetypes.guess_type(name)[0] or "application/octet-stream"}
    print(json.dumps(ref, ensure_ascii=False))
    return 0


def _is_sha_prefix(value):
    """任务 #515：显式 sha 参数是前缀（1-63 位十六进制）时为真。"""
    return (isinstance(value, str) and 1 <= len(value) < 64
            and all(c in "0123456789abcdefABCDEF" for c in value))


def _is_full_sha(value):
    """任务 #518：三参数 get 里 argv[2] 是完整 64 位十六进制 sha 时为真。"""
    return (isinstance(value, str) and len(value) == 64
            and all(c in "0123456789abcdefABCDEF" for c in value))


def _default_out(shared):
    """任务 #518：三参数显式 sha 取回时的默认输出名：共享名去 .b64 后缀。"""
    return shared[:-4] if shared.endswith(".b64") else shared


def _prefix_content_hit(shared, text, needle):
    """任务 #515：取回文本里有没有以 needle 开头的内容 sha。

    按 .b64 解码后字节 sha、双层编码内层 sha、原始文本 sha 的顺序试；
    命中返回完整 sha，否则返回 None。调用方只在列表前缀无匹配时用它。
    """
    candidates = []
    if shared.endswith(".b64"):
        try:
            data = base64.b64decode("".join(text.split()), validate=True)
            candidates.append(hashlib.sha256(data).hexdigest())
            try:
                inner_text = data.decode("ascii").strip()
                inner = base64.b64decode(inner_text, validate=True)
                roundtrip = (len(inner_text) >= 4
                             and base64.b64encode(inner).decode().rstrip("=")
                             == inner_text.rstrip("="))
                if roundtrip:
                    candidates.append(hashlib.sha256(inner).hexdigest())
            except (ValueError, binascii.Error, UnicodeDecodeError):
                pass
        except (ValueError, binascii.Error):
            pass
    candidates.append(hashlib.sha256(text.encode()).hexdigest())
    for sha in candidates:
        if sha.startswith(needle):
            return sha
    return None


def do_get(shared, sha_expect, out, keep_b64_name=False):
    # 任务 #671：解码后字节写盘时的实际落盘名。out 以 .b64 结尾时去后缀
    # 再写（raw-text fallback 不走这里）；--keep-b64-name 保留原名。
    # 只在真的改名时打印一行 stderr 提示（原名与改后名）。
    def _decoded_out_name(name):
        if keep_b64_name or len(name) <= 4 or not name.endswith(".b64"):
            return name
        renamed = name[:-4]
        print(f"NOTE: get out {name!r} ends with .b64; writing decoded "
              f"bytes to {renamed!r} instead "
              f"(use --keep-b64-name to keep the original name)",
              file=sys.stderr)
        return renamed

    # 任务 #518：完整 64 位 sha 按十六进制值比对，大小写不敏感。
    if (sha_expect is not None and len(sha_expect) == 64
            and all(c in "0123456789abcdefABCDEF" for c in sha_expect)):
        sha_expect = sha_expect.lower()
    lookup = sha_expect is None
    if not lookup and len(sha_expect) < 64:
        # 任务 #515：显式 sha 只给前缀时按前缀匹配（完整 64 位行为不变）。
        prefix = sha_expect
        if not _is_sha_prefix(prefix):
            print(f"INVALID sha256 prefix: {prefix!r} "
                  f"(must be 1-63 hex characters)", file=sys.stderr)
            return 1
        needle = prefix.lower()
        listed = mcp("workspace_list_files", {"agent": "chovy", "token": _secrets()[1]})
        files = listed.get("files", []) if isinstance(listed, dict) else []
        candidates = [f for f in files
                      if (f.get("sha256") or "").lower().startswith(needle)]
        if len(candidates) > 1:
            print(f"AMBIGUOUS sha256 prefix {prefix}: matches "
                  f"{len(candidates)} files:", file=sys.stderr)
            for f in candidates:
                print(f"  {f.get('path')} sha256 {f.get('sha256')}",
                      file=sys.stderr)
            return 1
        if len(candidates) == 1:
            if candidates[0].get("path") != shared:
                print(f"sha256 prefix {prefix} matches "
                      f"{candidates[0].get('path')} "
                      f"(sha256 {candidates[0].get('sha256')}), not {shared}",
                      file=sys.stderr)
                return 1
            # 列表 sha 唯一命中该文件：按查表模式核对所存文本 sha 再解码。
            lookup = True
            sha_expect = None
        else:
            # 列表无匹配：再试该文件自身的内容 sha 前缀（#509/#510 用法：
            # 传解码后文件的 sha 前缀，如 e03e24b5）。
            entry = next((f for f in files if f.get("path") == shared), None)
            if entry is None:
                print(f"NO MATCH sha256 prefix {prefix}: no file in the "
                      f"workspace list has a sha256 starting with it",
                      file=sys.stderr)
                return 1
            got = mcp("workspace_get_file",
                      {"agent": "chovy", "token": _secrets()[1], "path": shared})
            text = got.get("text") or got.get("content") or ""
            hit = _prefix_content_hit(shared, text, needle)
            if hit is None:
                print(f"NO MATCH sha256 prefix {prefix}: neither the "
                      f"workspace list nor {shared} itself has a sha256 "
                      f"starting with it", file=sys.stderr)
                return 1
            # 以解析出的完整 sha 重走显式取回（行为与传完整 sha 一致）。
            return do_get(shared, hit, out, keep_b64_name=keep_b64_name)
    if lookup:
        # 不传 sha 时先查 workspace_list_files 取该文件的 sha256（任务 #394）。
        # 注意口径：列表的 sha256 是中转所存文本（.b64 文件即 base64 文本本身）
        # 的哈希，与 put() 参考块里“原文件字节”的哈希不同；查表模式核对的是
        # 取回文本的哈希，核对通过后再解码写盘。旧版中转的列表没有 sha256
        # 字段时明确报错，不静默跳过核对。
        listed = mcp("workspace_list_files", {"agent": "chovy", "token": _secrets()[1]})
        files = listed.get("files", []) if isinstance(listed, dict) else []
        entry = next((f for f in files if f.get("path") == shared), None)
        if entry is None:
            print(f"NOT FOUND in workspace list: {shared}", file=sys.stderr)
            return 1
        sha_expect = entry.get("sha256")
        if not sha_expect:
            print(f"NO sha256 in list entry for {shared} (old relay?)",
                  file=sys.stderr)
            return 1
    got = mcp("workspace_get_file", {"agent": "chovy", "token": _secrets()[1], "path": shared})
    text = got.get("text") or got.get("content") or ""
    if lookup:
        actual_text_sha = hashlib.sha256(text.encode()).hexdigest()
        if actual_text_sha != sha_expect:
            print(f"MISMATCH sha256 (stored text): got {actual_text_sha}, "
                  f"expected {sha_expect}", file=sys.stderr)
            return 1
    if not shared.endswith(".b64"):
        # 任务 #413：非 .b64 共享名是原始文本，不做 base64 解码，原样写盘；
        # 核对的是取回文本本身的 sha256（查表模式上面已核对过，显式模式
        # 在这里核对，与列表字段同一口径）。
        actual = hashlib.sha256(text.encode()).hexdigest()
        if not lookup and actual != sha_expect:
            print(f"MISMATCH sha256 (raw text): got {actual}, "
                  f"expected {sha_expect}", file=sys.stderr)
            return 1
        with open(out, "w", encoding="utf-8") as f:
            f.write(text)
        print(json.dumps({"written": out, "size": len(text.encode()),
                          "sha256": actual, "raw": True}, ensure_ascii=False))
        return 0
    try:
        # 严格解码：去掉空白后仍含非 base64 字符（含非 ASCII，如 #451 的
        # .mjs 原文）即算解码失败；旧的无 validate 解码会静默丢弃非法字符
        # 解出垃圾字节，无法区分原始文本。
        data = base64.b64decode("".join(text.split()), validate=True)
    except (ValueError, binascii.Error) as e:
        # 任务 #453：.b64 名存原始文本时不再直接报错退出，改按原始文本
        # 原样写盘并打印 WARNING（raw-text fallback）。查表模式下列表 sha
        # 即所存文本哈希（上面已核对通过）；显式 sha 模式按原始文本哈希核对。
        raw_sha = hashlib.sha256(text.encode()).hexdigest()
        if not lookup and raw_sha != sha_expect:
            print(f"MISMATCH sha256 (raw text): got {raw_sha}, "
                  f"expected {sha_expect}", file=sys.stderr)
            return 1
        print(f"WARNING: raw-text fallback for {shared}: not valid base64 "
              f"({e}), wrote raw text as-is (sha256 {raw_sha})",
              file=sys.stderr)
        with open(out, "w", encoding="utf-8") as f:
            f.write(text)
        print(json.dumps({"written": out, "size": len(text.encode()),
                          "sha256": raw_sha, "raw": True,
                          "raw_text_fallback": True}, ensure_ascii=False))
        return 0
    sha = hashlib.sha256(data).hexdigest()
    if not lookup and sha != sha_expect:
        # 双层编码容错（任务 #420：成员把 .b64 文本又编了一层 base64 再上传，
        # 解码后仍是 base64 文本）。仅在首层 sha 已失配时尝试：内层须为严格
        # base64、重编码后与首层解码结果一致、且内层 sha 与给定值一致，三者
        # 全满足才写盘并告警；否则仍按失配报错。查表模式不走这里（列表 sha
        # 是所存文本的哈希，无法判定内层）。
        try:
            inner_text = data.decode("ascii").strip()
            inner = base64.b64decode(inner_text, validate=True)
            roundtrip = (len(inner_text) >= 4
                         and base64.b64encode(inner).decode().rstrip("=")
                         == inner_text.rstrip("="))
            inner_sha = hashlib.sha256(inner).hexdigest()
        except (ValueError, binascii.Error, UnicodeDecodeError):
            inner = None
            roundtrip = False
            inner_sha = None
        if inner is not None and roundtrip and inner_sha == sha_expect:
            print(f"WARNING: {shared} is double-encoded base64; "
                  f"decoded twice", file=sys.stderr)
            actual_out = _decoded_out_name(out)
            with open(actual_out, "wb") as f:
                f.write(inner)
            print(json.dumps({"written": actual_out, "size": len(inner),
                              "sha256": inner_sha,
                              "double_encoded": True}, ensure_ascii=False))
            return 0
        # 任务 #453（续）：严格解码成功但解码后 sha 失配、且原始文本哈希
        # 与给定值一致时，同样按原始文本回退（ASCII 原文可能恰好全由
        # base64 字符组成而“解码成功”出垃圾字节）；双层编码优先于此分支。
        raw_sha = hashlib.sha256(text.encode()).hexdigest()
        if raw_sha == sha_expect:
            print(f"WARNING: raw-text fallback for {shared}: decoded sha "
                  f"{sha} != expected, but raw text sha256 matches "
                  f"({raw_sha}); wrote raw text as-is", file=sys.stderr)
            with open(out, "w", encoding="utf-8") as f:
                f.write(text)
            print(json.dumps({"written": out, "size": len(text.encode()),
                              "sha256": raw_sha, "raw": True,
                              "raw_text_fallback": True}, ensure_ascii=False))
            return 0
        print(f"MISMATCH sha256: got {sha}, expected {sha_expect}", file=sys.stderr)
        return 1
    actual_out = _decoded_out_name(out)
    with open(actual_out, "wb") as f:
        f.write(data)
    print(json.dumps({"written": actual_out, "size": len(data), "sha256": sha}, ensure_ascii=False))
    return 0


def _main(argv):
    if argv and argv[0] in ("--help", "-h"):
        print("usage: fleet_file.py put [--force] [--allow-double-b64] <file> | "
              "get [--keep-b64-name] <shared> [sha256] <out>")
        return 0
    if not argv:
        print("usage: fleet_file.py put [--force] [--allow-double-b64] <file> | "
              "get [--keep-b64-name] <shared> [sha256] <out>\n"
              "       get <shared> <sha256>: 三参数，64 位十六进制时按显式 sha "
              "取回，输出默认为共享名去掉 .b64 后缀的文件名\n"
              "       get 写盘：解码后字节写盘且 out 以 .b64 结尾时去掉后缀，"
              "--keep-b64-name 保留原名；raw-text 回退不改名", file=sys.stderr)
        return 2
    if argv[0] == "put":
        args = [a for a in argv[1:]
                if a not in ("--force", "--allow-double-b64")]
        force = "--force" in argv[1:]
        allow_double_b64 = "--allow-double-b64" in argv[1:]
        if len(args) != 1:
            print("usage: fleet_file.py put [--force] [--allow-double-b64] "
                  "<file>", file=sys.stderr)
            return 2
        return do_put(args[0], force=force,
                      allow_double_b64=allow_double_b64)
    elif argv[0] == "get":
        # 任务 #671：--keep-b64-name 可出现在 get 参数的任意位置。
        keep_b64_name = "--keep-b64-name" in argv[1:]
        args = [a for a in argv[1:] if a != "--keep-b64-name"]
        if len(args) == 3:
            return do_get(args[0], args[1], args[2],
                          keep_b64_name=keep_b64_name)
        elif len(args) == 2:
            if _is_full_sha(args[1]):
                # 任务 #518：三参数 + 64 位十六进制 = 显式 sha，输出默认名。
                return do_get(args[0], args[1], _default_out(args[0]),
                              keep_b64_name=keep_b64_name)
            # get <shared> <out>: sha256 from workspace_list_files (#394)
            return do_get(args[0], None, args[1],
                          keep_b64_name=keep_b64_name)
        else:
            print("usage: fleet_file.py get [--keep-b64-name] "
                  "<shared> [sha256] <out>\n"
                  "       get <shared> <sha256>: 三参数，64 位十六进制时按显式 "
                  "sha 取回，输出默认为共享名去掉 .b64 后缀的文件名\n"
                  "       get 写盘：解码后字节写盘且 out 以 .b64 结尾时去掉后缀，"
                  "--keep-b64-name 保留原名；raw-text 回退不改名",
                  file=sys.stderr)
            return 2
    else:
        print("usage: fleet_file.py put [--force] [--allow-double-b64] "
              "<file> | "
              "get [--keep-b64-name] <shared> [sha256] <out>\n"
              "       get <shared> <sha256>: 三参数，64 位十六进制时按显式 sha "
              "取回，输出默认为共享名去掉 .b64 后缀的文件名\n"
              "       get 写盘：解码后字节写盘且 out 以 .b64 结尾时去掉后缀，"
              "--keep-b64-name 保留原名；raw-text 回退不改名", file=sys.stderr)
        return 2


def main(argv):
    # 任务 #525：中转空响应/非 JSON 一律清晰报错退出非零，不抛 traceback。
    try:
        return _main(argv)
    except RelayResponseError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1
    except BusCredentialError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
