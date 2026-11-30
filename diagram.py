# -*- coding: utf-8 -*-
from PIL import Image, ImageDraw, ImageFont

REG = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"

def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else REG, size)

W = 1240
M = 70                      # side margin
CW = W - 2 * M              # content width
BG = (246, 247, 249)
INK = (33, 33, 33)
SUB = (95, 99, 104)

img = Image.new("RGB", (W, 1900), BG)
d = ImageDraw.Draw(img)

def wrap(text, f, maxw):
    lines, cur = [], ""
    for ch in text:
        if d.textlength(cur + ch, font=f) <= maxw:
            cur += ch
        else:
            lines.append(cur); cur = ch
    if cur:
        lines.append(cur)
    return lines

def box(y, title, body, fill, edge):
    f_t, f_b = font(46, True), font(36)
    lines = wrap(body, f_b, CW - 64)
    h = 34 + 58 + len(lines) * 50 + 26
    d.rounded_rectangle([M, y, M + CW, y + h], radius=26, fill=fill, outline=edge, width=4)
    d.text((M + 32, y + 30), title, font=f_t, fill=INK)
    yy = y + 30 + 62
    for ln in lines:
        d.text((M + 32, yy), ln, font=f_b, fill=(60, 64, 67))
        yy += 50
    return y + h

def arrow(y, label):
    x = W // 2
    d.line([x, y + 8, x, y + 62], fill=(120, 126, 132), width=7)
    d.polygon([(x - 15, y + 22), (x + 15, y + 22), (x, y + 2)], fill=(120, 126, 132))    # up head
    d.polygon([(x - 15, y + 48), (x + 15, y + 48), (x, y + 68)], fill=(120, 126, 132))   # down head
    d.text((x + 34, y + 12), label, font=font(32), fill=SUB)
    return y + 78

# Title
d.text((M, 56), "让 30 个 Muse 一起干活", font=font(64, True), fill=INK)
d.text((M, 148), "一个总管号统一指挥，其他号分工协作", font=font(38), fill=SUB)

y = 226
y = box(y, "你（主人）", "只跟总管说话：下指令、看汇总，其他事不用管。", (255, 244, 224), (232, 163, 61))
y = arrow(y + 14, "说话 / 汇报")
y = box(y, "总管 Muse", "把任务拆开、分派出去，收齐结果，再汇总给你。", (227, 242, 253), (30, 136, 229))
y = arrow(y + 14, "派任务 / 交结果")
y = box(y, "中转站（GhostBus，开源程序）", "跑在家里一台常开的设备上，负责传话、排队、存文件，是所有号碰头的地方。", (232, 245, 233), (67, 160, 71))

# connection strip
y += 22
d.rounded_rectangle([M, y, M + CW, y + 86], radius=18, fill=(236, 239, 241), outline=(144, 164, 174), width=3)
strip = "连接方式：Tailscale 加密组网，不暴露公网，免费版设备不限量"
f_s = font(34)
d.text((W // 2 - d.textlength(strip, font=f_s) // 2, y + 24), strip, font=f_s, fill=(55, 71, 79))
y += 86
y = arrow(y + 14, "接任务 / 报进度")
y = box(y, "干活的 Muse × 29", "各自分工：写代码、查资料、做图、盯事情……干完把结果交回中转站。每个号有独立的额度和记忆，等于多出 29 份算力。", (243, 229, 245), (142, 36, 170))

# steps
y += 52
d.text((M, y), "怎么开始", font=font(46, True), fill=INK)
y += 78
steps = [
    "1. 每个号由主人批准，加入同一个 Tailscale 网络；",
    "2. 给每个号粘贴一次接入说明（总管写好现成的）；",
    "3. 之后只跟总管说话，剩下的它们自己协调。",
]
f_st = font(36)
for s in steps:
    for ln in wrap(s, f_st, CW - 10):
        d.text((M + 4, y), ln, font=f_st, fill=(60, 64, 67))
        y += 50
    y += 8

y += 18
note = "小提示：各号平时静止，靠定时查看中转站被唤醒，派活后有几分钟延迟。"
for ln in wrap(note, font(32), CW - 10):
    d.text((M + 4, y), ln, font=font(32), fill=SUB)
    y += 46

img = img.crop((0, 0, W, y + 44))
img.save("/home/hatch/workspace/muse-fleet/muse-fleet-plan.png")
print("saved", img.size)
