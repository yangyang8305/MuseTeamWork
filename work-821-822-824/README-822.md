# 任务 #822：写接口令牌弹层遮罩改浅色

## 改动

只改 `.auth-modal` 全屏遮罩的背景色（第 408 行）：

- 改前：`background:rgba(0,0,0,.45)`（黑色半透明）
- 改后：`background:rgba(63,97,136,.18)`（浅色雾蓝灰）

弹层本身（`.auth-modal__box`、密码框、按钮、文案）一行未动。

## 为什么选纯色浅遮罩，不用毛玻璃

二选一中选了纯色 `rgba(63,97,136,.18)`，不用 `backdrop-filter` 毛玻璃：

1. **确定性**：纯色在所有浏览器渲染一致；`backdrop-filter` 在部分旧浏览器/嵌入式 WebView 不支持，降级后遮罩会近乎透明，失去“遮罩”作用。
2. **可读性**：毛玻璃会模糊遮罩后的页面内容；纯色浅遮罩只均匀提亮/压暗背景，页面轮廓仍可辨认，不干扰用户判断当前页面状态。
3. **与浅色主题一致**：控制台是浅色主题（`--bg:#f3f5f7`），雾蓝灰 `rgb(63,97,136)` 与主题冷色系同源，0.18 透明度既能区分弹层与背景，又不显沉重。

## diff 摘要（与 v99 基线 `console-v99.html` 对比）

`diff console-v99.html console.html` 仅 1 行不同：第 408 行 `.auth-modal` 规则中
`background:rgba(0,0,0,.45)` → `background:rgba(63,97,136,.18)`。
其余内容逐字节相同。

补充说明：全文件原先唯一的 `rgba(0,0,0` 出现就在遮罩处（第 408 行），改后全文件
已无 `rgba(0,0,0` 残留。文件里另有两处 `#000`，均在与遮罩无关的滚动渐隐
`mask-image:linear-gradient(to right,#000 …)` 里（第 194、370 行），是遮罩渐变
的起止色标、不是黑色界面元素，故未动；测试第 2 项只断言 `rgba(0,0,0` 残留。

## 测试

新测试：`tests/test_console_auth_modal_light_822.mjs`（Node 直接跑，无依赖），共 8 项：

1. 遮罩背景为浅色雾蓝灰 `rgba(63,97,136,.18)`
2. 全文件无 `rgba(0,0,0` / `rgba(0, 0, 0` 残留
3. 遮罩仍全屏 fixed + inset:0 + flex 居中 + z-index:200
4. 弹层 HTML 结构与 v99 基线一致
5. 弹层文案与 v99 基线一致
6. 弹层本身样式规则与 v99 基线一致
7. 390px 视口下弹层无横向溢出（盒宽 `min(420px,92vw)`，390 下为 358.8px）
8. 遮罩颜色为浅色（RGB 亮度高、透明度 ≤ 0.25、非黑色系）

测试接受两个路径参数（默认测同目录的 `console.html`，对比同目录的 `console-v99.html`）。

### 总管复跑命令（在任务目录 `task-822/` 下）

```sh
# 测改后文件，应 8/8 通过
node tests/test_console_auth_modal_light_822.mjs
# 同套测 v99 基线，应 5/8 通过（第 1、2、8 项失败）
node tests/test_console_auth_modal_light_822.mjs console-v99.html console-v99.html
```

实测结果：改后 `console.html` 8/8 通过；基线 `console-v99.html` 5/8 通过，
失败的正是第 1、2、8 项（遮罩色值、黑色残留、浅色亮度）。

## 内联 JS 检查

改后 `console.html` 只有 1 个内联 `<script>` 块，抽出后 `node --check` 通过：

```sh
python3 -c "import re; s=open('console.html').read(); \
  open('console.inline.js','w').write('\n'.join(re.findall(r'<script>(.*?)</script>', s, re.S)))"
node --check console.inline.js   # 通过，无输出
```

## 交付文件

| 文件 | 字节数 | sha256 |
| --- | --- | --- |
| `console.html` | 231715 | `4631784a4519ca6515b47d596b0ae28d9d58724ce5c41249bfcebe5177338d4d` |
| `tests/test_console_auth_modal_light_822.mjs` | 4655 | `b065f2f58205ce6778bd452e7139760868267d01a36e5ca291684bda53bfc510` |

本文件 `README-822.md` 不自列 sha（自引用无意义），以中转共享区读回核对为准。

基线：`console-v99.html` 231711 字节，
sha256 `1fef72a6aa5faa757b58298338d852b556708ed48a32e5a4bb3d7e482875f5f4`。
