# 凭证权限巡检速查（credential_perm_scan.py）

一页速查：`credential_perm_scan.py` 只做 `os.stat` 权限巡检，只看文件名与权限位，
不打开、不读取、不打印任何文件内容。用法：
`credential_perm_scan.py [DIR ...] [--recursive] [--json] [--fail-on-hit]`。
与运维索引互链：`docs/ops-index.md` 第 8 节「安全扫描」。

## 1. credential / code 两类判定与扩展名清单

先按文件名（大小写不敏感）匹配候选：`*token*.txt`、`*key*.txt`、`*secret*`。
命中候选再按扩展名分两类：

- `credential` 类：非代码扩展名（如 `.txt`、`.json`、无扩展名等）。权限宽于
  `0600`（即 `0o600` 之外任一权限位被置，包括组/其他访问与执行位）即为真命中。
- `code` 类：代码文件，单列不计凭证命中。扩展名清单（大小写不敏感）：
  `.py`、`.mjs`、`.js`、`.cjs`、`.ts`、`.tsx`、`.jsx`、`.sh`、`.bash`、`.zsh`、
  `.fish`、`.ps1`、`.bat`、`.cmd`、`.rb`、`.pl`、`.php`、`.go`、`.rs`、`.java`、
  `.c`、`.h`、`.cpp`、`.hpp`、`.cs`、`.swift`、`.kt`、`.scala`、`.lua`、`.r`。
  例：`git_tracked_secret_scan.py` 这类脚本本体即使权限 `0660`，也只进 `code`
  类单列，不算凭证命中；单列而非直接排除，是为了审计误分类。

## 2. 退出码 0 / 2 / 3 口径

- 退出码 `0`：扫描完成。无凭证命中时为 0；有命中但未给 `--fail-on-hit` 时也为 0。
- 退出码 `2`：目录参数坏（不存在或不是目录），stderr 打印 `error: not a directory:`。
- 退出码 `3`：有 `credential` 真命中且给了 `--fail-on-hit`。
- `code` 类不触发退出码 3：只有代码文件宽于 `0600` 时，`--fail-on-hit` 仍退出 0。

## 3. --json 字段

`--json` 输出字段逐字如下：

- `dirs`：扫描目录列表；`recursive`：是否递归。
- `scanned`：`credential` 类候选计数；`hit_count`：真命中数；`hits`：命中清单。
- `code_scanned`：`code` 类候选计数；`code_count`：宽于 `0600` 的代码文件数；
  `code_files`：代码文件单列清单。
- `hits` 与 `code_files` 每项含 `path`、`mode`（四位八进制字符串）、`size`、
  `category`；`category` 取值 `credential` 或 `code`。

## 4. 文本输出读法

不带 `--json` 时逐行输出：

- 真命中行：`<mode> <size> <path>`，如 `0644 123 /path/worker-token.txt`。
- 代码单列行：`code <mode> <size> <path> (excluded, not a credential hit)`，
  看到 `code` 前缀即知已排除、不是凭证命中，不必处置。
- 末行汇总：`scanned N credential-like file(s), M hit(s) wider than 0600;`
  `K code file(s) excluded (L wider than 0600)`，M 为真命中数，L 为单列代码数。

## 5. 真命中处置

- 只处置 `credential` 真命中：把权限收紧到 `600`（`chmod 600 <path>`），
  然后重跑巡检确认命中清零、`--fail-on-hit` 退出 0。
- 不读内容：处置全程不要打开、复制或打印命中文件内容；只看路径与权限位。
- `code` 类单列项不处置、不收紧脚本权限；若怀疑代码文件里真藏了凭证，
  另走密钥扫描流程，不要靠本巡检读内容确认。
