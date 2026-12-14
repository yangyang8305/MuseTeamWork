# #1387 伪测试重写第二十五批：inbox_dedup 与 baseline_local_path

动手前已读共享区 coding-discipline.md.b64 解码版（11090B，
sha256 90608cd0b25bd8e05c26c9812c1c3664227974f6a9f2f8a774b705ccc9bbcea2）。

## 取件依据
#1382 报告队列其后两件（#1267 inventory 口径）：
tests/test_console_inbox_dedup.mjs（B 类 13，16979B，
sha256 3814cd1e636b81012e7ecb05b869d864cde7df140274dcb5d682d578ffa89bb6）与
tests/test_fleet_send_baseline_local_path.py（B 类 13，
14563B，sha256 fa9a3ea7b784d109e63a9afe38e4760d0f25c01911a7fbbb53ec3620cb9cc45a）。原件自本地 corpus 镜像取回，
字节与 inventory 一致。被测现行真源：console 本地镜像
526787B sha256 d8960e68585f8d7e00632b6aa1a754252b058ef0d7752a7252a9646b66056bbf，重写缺省
../console/console.html；fleet_send.py 本地镜像 122083B
sha256 520d3dad89598764a4c9608e3d51c785ff6036c5ed9600baa58626b6611e86e6，重写缺省 ../fleet_send.py。原测试未删
未改，未改现网、未部署、密钥不进报告。
队列其后下两件：test_console_cmdk_825.mjs（12）、
test_console_forbidden_overview_1049.mjs（12）。

## 逐件伪在哪（实跑见 run.log）
- inbox_dedup：绑历史交付件 console-inbox-dedup.html、
  真实三连发实例与 CDP 高度检查；原件布局缺交付件
  exit 1（ENOENT）。
- baseline_local_path：绑历史事故夹具与
  WORK/fleet_send.py 布局、main 派发全链；原件
  18 项全 error，exit 1。

## 重写（rewritten/，缺省指向现行真源）
- test_console_inbox_dedup_spec.mjs（4203B，sha256
  7ee0e512da5a56345540015806c03f926d796f804be3c61b8813c97ac5620226）6 项：10 分钟窗口、三连发折叠、恰界/超
  1 秒/锚最新一条链式、异文/异人不折、非相邻/坏
  时间/空输入、createdAt 回落与徽标文案。
- test_fleet_send_baseline_local_path_spec.py（6819B，
  sha256 7db7de5821fcbd498213603f09f4d9154c1f80b5801793b16a66984c2d77c07d）8 项：本地名去版本、候选顺序与跳
  隐藏目录、裸名内容消歧与根优先、子路径与
  local-path 优先、歧义抛错列候选/单候选/缺失、
  local-path 越界拒绝、新鲜度三态、重放读回不一致。

## 实测与变异（run.log，538B，sha256 b975206406121b596cb6e5e4c75103ce0e862bcd30cbbb01f6f42bbc9ef60b1a）
原件两件均 exit 1。重写 6+8=14 全过。变异：折叠
窗口 10 分钟改 1 分钟 → 3 红；基线内容消歧忽略
→ 2 红（1 failure+1 error）；恢复 14/14 全过。

## 未搬运（明说）
- inbox 的 renderInbox DOM 展开与 CDP 高度检查
  未搬运，只测 foldInboxMessages/徽标纯函数。
- baseline 的 main 派发/守门全链未搬运，只测解析/
  新鲜度/重放纯逻辑。

## 编码纪律交付前自查
- 新接口鉴权：不适用；只用桩数据/打桩密钥，无真实密钥。
- 异常不崩：坏时间、歧义、越界路径、读回不一致负面实跑。
- 状态文件原子写：不适用。同类调用点：取件按队列核对。
- 测试负面/边界/变异：见上，变异各一处变红、恢复转绿。
- 真源/基线 sha：见取件依据。交付 task-1387/ report.md、
  run.log、rewritten/ 两件原文+.b64 双路，读回核 sha 一致。
