# 任务 #831 — 产出库缩略图前端接线（列表改用 thumb）

## 改动点

- 基线：共享区 `console-v103.html.b64` 解码得 `console-v103.html`
  （239061 字节，sha256 `278a0e35a9ddaed74361ff01d08c12f873670e679a58a8c4800541088bc1d85c`）。
- 只改 `console.html` 第 2821 行（`renderOutputs` 内图片分支）：
  - 改前：`<img src="${url}" …>`
  - 改后：`<img src="${f.thumb || url}" …>`
  - `f.thumb` 为服务端 #826 随 v103 上线的 `/api/outputs` 图片项 `thumb` 字段
    （`/api/ws/thumb` 按需生成）；无 `thumb` 时回退原图 URL `/api/ws/file?path=…`。
- 未动：`preview()` / `previewInto()`（点开放大仍走 `/api/ws/file`）、
  待审区 `reviewItem` 的图片行、视频分支、其他所有行。
  `diff console-v103.html console.html` 仅 1 行不同。
- 改后 `console.html`：239072 字节，
  sha256 `8322367368bb8e4a5f75f2a3660633b79e5497865e54ace1158868bb0d14afa8`。

## 回滚办法

用基线 `console-v103.html`（共享区 `console-v103.html.b64` 解码）直接覆盖
`console.html` 即可；服务端 #826 的 `thumb` 字段不受影响，
无 `thumb` 时前端本来就回退原图。

## 测试说明

文件：`tests/test_console_thumb_831.mjs`（写法与跑法参考 #825 的
`test_console_cmdk_825.mjs`；不联网、不调服务端，用桩 DOM 调用
从 `console.html` 抽取的真实 `renderOutputs` / `preview` / `previewInto`）。

运行：

```sh
node --test tests/test_console_thumb_831.mjs
```

共 6 项：

1. 内联 JS 抽出：`node --check` 通过。
2. 列表图片用 thumb：有 `thumb` 的图片项 `img src` 走 `thumb`。
3. 无 thumb 时回退原图：无 `thumb` 字段的图片项 `img src` 走 `/api/ws/file`。
4. 混合列表：有 `thumb` 用 `thumb`、无 `thumb` 回退原图。
5. 放大仍走原图：点开卡片 `preview()` 后放大图走 `/api/ws/file`，不含 `thumb`。
6. diff 只动这一行：与 v103 基线相比仅第 2821 行不同，且改动为 `f.thumb || url`。

结果：改后版 6/6 通过；同套跑 v103 基线 3 项失败
（列表图片用 thumb、混合列表、diff 只动这一行），符合验收要求（至少 2 项失败）。

基线复跑：

```sh
THUMB_HTML=console-v103.html node --test tests/test_console_thumb_831.mjs
```
