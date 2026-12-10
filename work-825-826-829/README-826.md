# 任务 #826：产出库缩略图服务端生成并缓存

只改 `server.mjs`（基线：共享区 `server-v102.mjs.b64`，解码后 356182 字节，现网 v102）。不部署。

## 背景

产出库图片列表直出原图（`/api/ws/file?path=…`），原图 200KB+ 时列表加载慢。

## 改了什么（都在 server.mjs 内）

- `listOutputs`：图片项多返回 `thumb` 字段（`/api/ws/thumb?path=<原图相对路径>`）；视频/文档项形状不变。列表里不再出现原图链接。
- 新增 `GET /api/ws/thumb?path=…`：按需生成宽 ≤320 的缩略图并返回；响应头 `X-Thumb-Cache: HIT/MISS`、`X-Thumb-Resized: true/false`；`Cache-Control: public, max-age=3600`。
- `GET /api/ws/file` 不动：点开放大仍返回原图字节。
- 生成方式：PNG 用纯 Node 编解码（`zlib`，无外部依赖，支持非隔行、位深 1/2/4/8/16、色型 0/2/3/4/6）；JPEG/GIF/WebP 先试 `ffmpeg`（`ffprobe` 探宽 + `scale`），失败再试 Python PIL，都没有时回原图（`resized=false`，不断列表）。
- 小图（宽 ≤320）与解不出的图不重复生成，直接回原图。

## 缓存

- **缓存键**：`sha256("<原图相对路径>\0<mtimeMs>\0<大小>")`（`thumbKeyFor`）。原图一改（mtime 或大小变）键就变，旧缓存自然失效，不会读到过期缩略图。
- **内存缓存**：进程内 `Map`，上限 200 条 FIFO；命中时 `X-Thumb-Cache: HIT`。
- **磁盘缓存**：控制台目录 `.thumb-cache/`（环境变量 `FLEET_THUMB_CACHE_DIR` 可改），文件名 `<键><原扩展名>`，另有同名 `.json` 存 `{resized, contentType}`。**不在 `WS_ROOT` 内**，不会混进产出库/工作区列表。
- **回滚办法**：删 `.thumb-cache/` 整目录即可（下次请求重新生成）；再严重就把 `server.mjs` 换回 v102 基线。都不动原图与现网数据。

## 前端接线（需下个 console 版本改一行，不在本任务交付内）

`console.html` 的 `renderOutputs` 里图片 `<img src>` 从原图 URL 改成 `f.thumb`：

```js
// 原：const url = '/api/ws/file?path=' + encodeURIComponent(f.path);
// 改：const url = f.thumb || ('/api/ws/file?path=' + encodeURIComponent(f.path));
```

`preview()`（点开放大）继续走 `/api/ws/file`，不动。验收项“列表页图片请求均为缩略图”以 API 契约验证（见测试 8：`/api/outputs` 图片项只含 `thumb`、不含原图链接）；上线该行前端改动后，浏览器列表请求即全部走缩略图。

## 测试

`tests/test_console_outputs_thumb_826.mjs`，13 项，全部自含夹具（PNG 用测试内迷你编码器现做；JPEG 用内嵌 base64 夹具；不联网、不碰现网文件）：

```sh
node --test tests/test_console_outputs_thumb_826.mjs
```

- 新服务端：13/13 通过；`node --check server.mjs` 通过。
- 同套跑 v102 基线（`SERVER_FILE=…/server-v102.mjs`）：13 项全失败（无 thumb 导出与接口）。
- 覆盖：PNG 编解码往返、800×600→320×240、100×50 小图原样返回、缓存键稳定性、内存/磁盘双命中、原图改动后失效重生成、越权/缺失/非图片 404、JPEG 有外部工具时缩到 ≤320（无工具时原样回退）、放大仍取原图。

## 已知局限

- 隔行（Adam7）PNG 解不出，走原样回退（不报错）。
- 动画 GIF 经 ffmpeg/PIL 缩放后只剩首帧静态图；如需保留动画，应跳过 GIF 缩放。
- JPEG/GIF/WebP 缩放依赖部署机上有 `ffmpeg` 或 Python PIL；两者都没有时这些格式只走缓存直出原图，列表仍可用、只是不大变小。
- 磁盘缓存旧文件不自动清理；原图删了也不影响（键已失效），定期删 `.thumb-cache/` 即可。
