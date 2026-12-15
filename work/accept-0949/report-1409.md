# #1409 伪测试重写第二十九批：search_highlight_850 与 silence_get_readonly_788

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1404 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_search_highlight_850.mjs（B 类 6，3497B，
sha256 87d1ceaeb99b083824e4e6a3277a081d92d16e91ff59195e3bae0343b2e91391）与
tests/test_console_silence_get_readonly_788.mjs（C 类 0，12506B，
sha256 ab41b08ac61b3bafafc8002ff53920292f9c45f628f2ebcec50da2aca31c6b39）。原件自中转 tests/ 取回，字节与
inventory 一致。被测现行 console 真源本地镜像
526787B sha256 d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf，重写缺省
../console/console.html。原测试未删未改，未改现网、
未部署、密钥不进报告。
队列其后下两件：test_console_soul.mjs（B+C 类 5）、
test_console_spacing_scale_761.mjs（C 类 2）。

## 逐件伪在哪（实跑见 run.log）
- search_highlight_850：绑 v107 基线与四处接线
  精确文本计数；原件缺基线 exit 1。
- silence_get_readonly_788：绑 server-788/v95
  基线真服务精确断言；原件缺布局 exit 1。

## 重写（rewritten/，缺省 ../console/console.html）
- test_console_search_highlight_850_spec.mjs（2994B，sha256
  594980c7745a7cf9deea4f22e71844bf0d314ea5874d32ec0f9d1b4c63c90f94）6 项：多处/相邻全标、大小写不敏感、
  正则特殊字符字面、空关键词与 esc 一致、先转
  义防注入、无命中基线与首尾空白。
- test_console_silence_get_readonly_788_spec.mjs（6032B，sha256
  19b8e93adfeb441ac7e0c813b3e9627fec75428418ac971d7efcc9d258552bae）6 项：渲染三态转义、加载只发 GET 纯
  读、非数组空列表与失败提示、创建须选 kind、
  payload agent 省略/透传、取消 DELETE 参数。

## 实测与变异（run.log，360B，sha256 f3d3e28919762ddf147ca35ada07584919670aa6c2407289cc0fee6ab892812a）
原件两件均 exit 1。重写 6+6=12 全过。变异：
高亮改大小写敏感 → 1 红；静默加载改 POST
→ 1 红；恢复 12/12 全过。

## 未搬运（明说）
- search 四处渲染接线计数未搬运，只测 hl 行为。
- silence 服务端 GET 纯读不写文件/过期清理未
  搬运，只测前端加载/创建/取消规格。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只用桩 fetch/DOM，无真实密钥。
- 异常不崩：空关键词、非数组返回、读取失败负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1409/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
