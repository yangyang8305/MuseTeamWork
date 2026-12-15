// server-usage-nudge-writeback.mjs — 用量自报完成回报自动写回台账（任务 #690）。
// 任务 #1172：写回链路补三处断点——(1) 成员以普通消息自报（周一自报
// 消息 1437/1441）此前不扫，现同节拍扫 data.messages 中成员本人发的
// 用量自报消息并写回（幂等键 msg:<id>）；(2) 解析容差：额外池
// 「剩余 1B tokens（0% 已用）」反序、「剩 47 亿词元」、重置只到日
// （2026-12-20 / 12月20日）；(3) 新增 isUsageStale（asof 超 24 小时、
// asof 解析不了、或已过重置且 asof 在重置前）供告警/自动停派共用，
// 过期旧值不再触发用量告警。另同分钟同值重复任务（如 #1106/#1107）
// 只落一条 history。
// 任务 #803 解析容差：parseReset 接受“重置”前缀（“时间”可选）与月名式
// 24 小时制；parseReportAsof 无标记时回落 completedAt；解析失败不记
// processed，下个节拍重试。其余逻辑不动（#717 asof 校验、stale-asof
// 跳过、history 追加）。详见 tests/test_usage_writeback_parse_tolerance.mjs。
//
// 背景：#687/#688 的用量自报完成回报只发了消息，总管须手工把数字写进
// usage.json（23:15/23:19Z 完成回报，23:52Z 台账仍是旧值 15%/13%，总管
// 手工更新后才变 35%/27%）。本模块在 4 分钟定时器节拍内扫描最近完成的、
// 由 console 建的、标题为「用量自报」的任务，解析完成回报并写回 usage.json。
//
// 与 v75 基线（仓库根 server-v75.mjs，267904 字节）的关系：
//   - 本模块是新增的独立模块，不改 v75 服务端文件本身；v75 无写回能力，
//     同套测试跑 v75 对应入口至少 4 项失败（见 tests/
//     test_console_usage_nudge_writeback.mjs 的“基线检出”与 TEST_WRITEBACK_SRC 对照）。
//   - 不改 auto-nudge 建任务逻辑（runUsageAutoNudge、USAGE_NUDGE_TITLE、
//     usageNudgeBody 均不动）；不动 usage.json 现有字段形状，只更新成员行
//     week_pct / extra / reset / asof 并追加 history 点。
//   - asof 解析复用 #581 的 parseUsageAsof 口径（自由文本 YYYY-MM-DD HH:MM
//     按 Asia/Tokyo 计，带时区 ISO 仍走 Date.parse）。
//
// 接入方法（部署时由总管把下面三行接进控制台服务端的 4 分钟节拍，
// 与 runUsageAutoNudge 同节拍；本模块自身不启定时器、不调中转、不建任务）：
//   import { runUsageNudgeWriteback, writeUsageFile } from "./server-usage-nudge-writeback.mjs";
//   const r = runUsageNudgeWriteback({ data: await readDataLive(), usage: readUsage(),
//     writeUsage: (u) => writeUsageFile(u, USAGE_FILE),
//     appendAudit: (a, t, d, actor) => appendAudit(a, t, d, actor) });
//   if (!r.ok) console.error("usage nudge writeback failed:", JSON.stringify(r.results));
// 其中 readDataLive 含 journal 合并的消息（#675 口径，bus_inbox 一路已拿掉），
// readUsage / USAGE_FILE 与 v75 同名同义。
//
// 写回规则：
//   1. 只扫 title === "用量自报" 且 status === "done" 的任务；建任务者字段
//      （createdBy/agent/creator）存在且不是 "console" 时跳过（not-console）；
//      字段缺失时按 console 建处理（中转任务对象目前不持久化建任务者，
//      同标题任务均由 console 自动催报或总管手工催报产生，回报都应写回）。
//   2. 回报文本来源：先取 task.result（完成时填的结果文本），为空再取
//      该成员发来的、引用本任务（#id / 任务 #id / taskId）或含「用量自报」
//      的最新一条消息（bus_inbox / journal 合并后的 messages）。
//   3. 解析三项（本周用量、额外池、重置时间）加 asof，任一项缺失即解析失败：
//      只记一条 console.error（经 logError 注入，默认 console.error），
//      不写台账、不建任务、不记已处理——解析失败的任务下个节拍重试
//      （任务 #803：此前解析失败也记已处理，修好解析器也救不回这类任务，
//      如 #800/#801 在 2026-12-09 23:29Z 报 cannot parse report 后被
//      记已处理，台账一直没更新）。
//   4. 只当解析出的 asof 新于 usage.json 现有 asof（parseUsageAsof 比较）
//      时才更新该成员行并追加 history 点；asof 旧于台账跳过（stale-asof）。
//   5. 幂等：已处理任务 id 持久化在 usage-nudge-writeback.json
//      （与 usage-auto-nudge.json 同目录同风格）；重复扫描不再追加 history，
//      即使台账 asof 事后被人工改旧也不重复追加。台账无此成员行时跳过
//      （no-member，不新建成员行）。
//   6. history 点形状与 usage_history.py 一致：
//      { member, week_pct, extra, asof, recorded_at }，recorded_at 为
//      Asia/Tokyo 的 ISO 8601；history 上限 500 条，超限去最旧。
//      同时刷新 usage.updated 为当日东京日期。
//   7. 任务 #717：写回前校验 asof（validateUsageAsof）：须以
//      YYYY-MM-DD HH:MM 开头、按东京解读不得晚于当前时间 1 小时以上、
//      不得早于 7 天前，否则拒绝写入并记一条日志（invalid-asof），
//      不更新成员行、不追加 history 点。
//
// 回报文本格式（两号真实格式，见测试；均为 bus 实取原文）：
//   worker-01：#687 用量自报（2026-12-09 08:15 JST 查）：本周已用 35%…；
//     额外池已用 0%，剩余 1B tokens；重置时间 Dec 13 at 11:11 PM JST
//   worker-02：用量自报（2026-12-08 23:18 UTC 查询）：
//     - 本周用量：27%（免费周限额），与上次记录持平，无订阅
//     - 额外池：0% 已用，剩余 1B tokens
//     - 重置时间：2026-12-13 15:46 UTC（2026-12-14 00:46 JST）
// 任务 #803 新增文面（#800/#801 实文，均无回报时间标记）：
//   worker-01 #800：本周已用 56%（免费周限额），额外池 0% 已用
//     （剩余 1B tokens），重置 Dec 13 23:11 JST。
//   worker-02 #801：本周 50%（免费周限额），额外池 0% 已用、
//     剩 1B tokens，重置 2026-12-13 15:46 UTC（12-14 00:46 JST）。
//   重置前缀可省“时间”（“重置 Dec 13 …”/“重置 2026-12-13 …”）；
//   月名式可省 at、用 24 小时制（Dec 13 23:11 JST）。
// asof 取回报时间：worker-01 从 "YYYY-MM-DD HH:MM JST 查" 按东京取；
// worker-02 从 "YYYY-MM-DD HH:MM UTC 查询" 直接按 UTC 取文中日期，
// 文中只有 "HH:MM UTC 查询"（缺日期）时才配任务完成日期。
// asof 不认裸日期：重置时间本身就是日期，裸 "YYYY-MM-DD HH:MM" 若无
// 查/查询标记、不带时区 ISO，一律不认，避免把重置时间误认成 asof。
// 文中无查/查询/ISO 标记时，asof 回落到任务完成时间 completedAt
// （任务 #803，#800/#801 实文即无标记；不用裸日期，仍不取重置时间）。
// 台账 asof 文本统一写东京墙钟时间：
//   "YYYY-MM-DD HH:MM 任务 <id> 回报"（与台账现有 "2026-12-01 05:52 任务 236 回报" 同形）。
// reset 归一化进台账现有形状：月名式 "Dec 13 at 11:11 PM JST" 写成
// "2026-12-13 23:11 JST"（年取 asof 所在东京年，重置月小于 asof 月时进一年）；
// 数字式 "2026-12-13 15:46 UTC" 原样保留。extra 写成 "0% 已用，剩 1B"
// （与台账现有 "0% 已用，剩 1B" 同形）。
import crypto from "node:crypto"; // 任务 #1197 F-09 原子写临时名随机后缀
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const USAGE_NUDGE_TITLE = "用量自报";
const CONSOLE_AGENT = "console";
const WRITEBACK_STATE_FILE = path.join(DIR, "usage-nudge-writeback.json");
const MAX_HISTORY = 500; // 与 usage_history.py 的上限一致

const pad2 = (n) => String(n).padStart(2, "0");

// —— 东京墙钟换算（Asia/Tokyo = UTC+9，无夏令时；与 #581 同法）——
function tokyoParts(ms) {
  const t = new Date(ms + 9 * 60 * 60 * 1000);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, da: t.getUTCDate(),
    h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds() };
}
function tokyoDateTime(ms) {
  const p = tokyoParts(ms);
  return `${p.y}-${pad2(p.mo)}-${pad2(p.da)} ${pad2(p.h)}:${pad2(p.mi)}`;
}
function tokyoDate(ms) {
  const p = tokyoParts(ms);
  return `${p.y}-${pad2(p.mo)}-${pad2(p.da)}`;
}
function tokyoISO(ms) {
  const p = tokyoParts(ms);
  return `${p.y}-${pad2(p.mo)}-${pad2(p.da)}T${pad2(p.h)}:${pad2(p.mi)}:${pad2(p.s)}+09:00`;
}

// 任务 #581：解析用量台账 asof。自由文本取开头的 YYYY-MM-DD HH:MM
// （可带秒），按 Asia/Tokyo（UTC+9，无夏令时）计；带 Z 或 ±HH:MM 时区
// 标记的 ISO 时间仍走 Date.parse；其余解析不到返回 NaN。
// （本模块复用 #581 口径原文；v75 内同一函数未导出，部署接入时以 v75 为准。）
function parseUsageAsof(value) {
  if (typeof value !== "string" || !value) return NaN;
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(v)) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : NaN;
  }
  const m = v.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return NaN;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const h = Number(m[4]), mi = Number(m[5]), sec = Number(m[6] || 0);
  const utcMs = Date.UTC(y, mo - 1, d, h, mi, sec);
  const c = new Date(utcMs);
  if (c.getUTCFullYear() !== y || c.getUTCMonth() !== mo - 1 || c.getUTCDate() !== d
    || c.getUTCHours() !== h || c.getUTCMinutes() !== mi || c.getUTCSeconds() !== sec)
    return NaN;
  return utcMs - 9 * 60 * 60 * 1000; // Asia/Tokyo = UTC+9
}

// 任务 #717：校验用量台账 asof。asof 须以 YYYY-MM-DD HH:MM 开头（其后可带
// 自由文本后缀，如 " 任务 690 回报"，校验只看开头、后缀原样保留），按
// Asia/Tokyo（UTC+9，无夏令时）解读：不得晚于当前时间 1 小时以上，不得
// 早于 7 天前；否则拒绝写入并记日志。格式与范围口径与 parseUsageAsof
// 一致（自由文本开头 YYYY-MM-DD HH:MM 按东京计）。nowMs 可选，默认 Date.now()。
// 返回 { ok: true, asofMs } 或 { ok: false, reason }，reason 为
// empty-asof / bad-format / bad-date / future-asof / too-old-asof。
function validateUsageAsof(value, nowMs) {
  if (typeof value !== "string" || !value) return { ok: false, reason: "empty-asof" };
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
  if (!m) return { ok: false, reason: "bad-format" };
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const h = Number(m[4]), mi = Number(m[5]);
  const utcMs = Date.UTC(y, mo - 1, d, h, mi);
  const c = new Date(utcMs);
  if (c.getUTCFullYear() !== y || c.getUTCMonth() !== mo - 1 || c.getUTCDate() !== d
    || c.getUTCHours() !== h || c.getUTCMinutes() !== mi)
    return { ok: false, reason: "bad-date" };
  const asofMs = utcMs - 9 * 60 * 60 * 1000; // Asia/Tokyo = UTC+9
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (asofMs > now + 60 * 60 * 1000) return { ok: false, reason: "future-asof" };
  if (asofMs < now - 7 * 24 * 60 * 60 * 1000) return { ok: false, reason: "too-old-asof" };
  return { ok: true, asofMs };
}

// —— 回报文本解析 ——
function parseWeekPct(text) {
  let m = text.match(/本周已用\s*(\d+(?:\.\d+)?)\s*%/);
  if (!m) m = text.match(/本周[^\d%]{0,8}(\d+(?:\.\d+)?)\s*%/);
  if (!m) m = text.match(/周用量[^\d%]{0,8}(\d+(?:\.\d+)?)\s*%/);
  if (!m) return null;
  const v = Number(m[1]);
  return v >= 0 && v <= 100 ? v : null;
}

function parseExtra(text) {
  // 任务 #1172 容差：额外池百分比认「额外池 0% 已用 / 0% used」、
  // 「额外池已用 5%」、「额外池剩余 1B tokens（0% 已用）」反序；
  // 不许把剩余量 1B 的 1 误认成百分比（旧正则即此误认）。
  let pct = null;
  const pctRes = [
    /额外池\s*(?:已用|used)?\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%/i,
    /额外池[^。；;\n]{0,40}?[（(]\s*(\d+(?:\.\d+)?)\s*%\s*(?:已用|used)\s*[）)]/i,
    /额外池[^。；;\n]{0,24}?(?:已用|used)\s*(\d+(?:\.\d+)?)\s*%/i,
    /额外池[^。；;\n]{0,24}?(\d+(?:\.\d+)?)\s*%\s*(?:已用|used)/i,
  ];
  for (const re of pctRes) {
    const m = text.match(re);
    if (m) { pct = Number(m[1]); break; }
  }
  if (pct === null || !(pct >= 0 && pct <= 100)) return null;
  // 剩余量认「剩余/剩 N B/M/K（tokens 可省）」与「剩 N 亿词元」
  // （47 亿词元 = 4.7B，与台账 B 口径统一）。
  let remaining = null;
  let remM = text.match(/剩余?\s*(\d+(?:\.\d+)?)\s*亿\s*(?:词元|tokens?)?/i);
  if (remM) {
    const b = Number(remM[1]) / 10;
    remaining = `${Number.isInteger(b) ? b : b.toFixed(1)}B`;
  } else {
    remM = text.match(/剩余\s*(\d+(?:\.\d+)?)\s*([BMK])\b/i)
      || text.match(/剩\s*(\d+(?:\.\d+)?)\s*([BMK])\b/i);
    if (remM) remaining = `${remM[1]}${remM[2].toUpperCase()}`;
  }
  if (!remaining) return null;
  return { extra_pct: pct, extra_remaining: remaining,
    extra: `${String(pct)}% 已用，剩 ${remaining}` };
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function parseReset(text, asofMs) {
  // 月名式：重置时间 Dec 13 at 11:11 PM JST（"重置时间" 后可带全角/半角冒号）。
  // 任务 #803 容差：前缀可省“时间”（"重置 Dec 13 …"）；at 可省；
  // 无 AM/PM 时按 24 小时制读（如 Dec 13 23:11 JST，#800 实文）。
  const m1 = text.match(/重置(?:时间)?\s*[:：]?\s*([A-Za-z]{3,9})\s+(\d{1,2})\s+(?:at\s+)?(\d{1,2}):(\d{2})(?:\s*([AP])\.?M\.?)?\s*(JST|UTC)/i);
  if (m1) {
    const mo = MONTHS[m1[1].toLowerCase().slice(0, 3)];
    if (!mo) return null;
    const day = Number(m1[2]);
    const mi = Number(m1[4]);
    let h;
    if (m1[5]) { // 带 AM/PM：12 小时制
      h = Number(m1[3]) % 12;
      if (/p/i.test(m1[5])) h += 12;
    } else { // 无 AM/PM：24 小时制（如 23:11）
      h = Number(m1[3]);
    }
    const asofTokyo = tokyoParts(asofMs);
    let y = asofTokyo.y;
    if (mo < asofTokyo.mo) y += 1; // 跨年进位：asof 在 12 月、重置在 1 月
    const t = Date.UTC(y, mo - 1, day, h, mi);
    const c = new Date(t);
    if (c.getUTCFullYear() !== y || c.getUTCMonth() !== mo - 1 || c.getUTCDate() !== day
      || c.getUTCHours() !== h || c.getUTCMinutes() !== mi) return null;
    return `${y}-${pad2(mo)}-${pad2(day)} ${pad2(h)}:${pad2(mi)} ${m1[6].toUpperCase()}`;
  }
  // 数字式：重置时间 2026-12-13 15:46 UTC（时区标记可缺，缺时不补）。
  // 任务 #803 容差：前缀可省“时间”（"重置 2026-12-13 …"，#801 实文）。
  const m2 = text.match(/重置(?:时间)?\s*[:：]?\s*(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*(UTC|JST)?/);
  if (m2) {
    const y = Number(m2[1]), mo = Number(m2[2]), d = Number(m2[3]);
    const h = Number(m2[4]), mi = Number(m2[5]), sec = Number(m2[6] || 0);
    const t = Date.UTC(y, mo - 1, d, h, mi, sec);
    const c = new Date(t);
    if (c.getUTCFullYear() !== y || c.getUTCMonth() !== mo - 1 || c.getUTCDate() !== d
      || c.getUTCHours() !== h || c.getUTCMinutes() !== mi || c.getUTCSeconds() !== sec)
      return null;
    return `${m2[1]}-${m2[2]}-${m2[3]} ${m2[4]}:${m2[5]}${m2[7] ? " " + m2[7] : ""}`;
  }
  // 任务 #1172：重置只到日——数字式「重置 2026-12-20」与中文
  // 「周重置 12月20日」（年取 asof 东京年，跨年进位同月名式）。
  const m3 = text.match(/重置(?:时间)?\s*[:：]?\s*(\d{4})-(\d{2})-(\d{2})(?![\d T])/);
  if (m3) {
    const t = Date.UTC(Number(m3[1]), Number(m3[2]) - 1, Number(m3[3]));
    const c = new Date(t);
    if (c.getUTCFullYear() !== Number(m3[1]) || c.getUTCMonth() !== Number(m3[2]) - 1
      || c.getUTCDate() !== Number(m3[3])) return null;
    return `${m3[1]}-${m3[2]}-${m3[3]}`;
  }
  const m4 = text.match(/重置(?:时间)?\s*[:：]?\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (m4) {
    const mo = Number(m4[1]), day = Number(m4[2]);
    const asofTokyo = tokyoParts(asofMs);
    let y = asofTokyo.y;
    if (mo < asofTokyo.mo) y += 1;
    const t = Date.UTC(y, mo - 1, day);
    const c = new Date(t);
    if (c.getUTCFullYear() !== y || c.getUTCMonth() !== mo - 1 || c.getUTCDate() !== day)
      return null;
    return `${y}-${pad2(mo)}-${pad2(day)}`;
  }
  return null;
}

// 任务 #1172：解析台账 reset 文本为毫秒。认
// 「YYYY-MM-DD HH:MM JST/UTC」、「YYYY-MM-DD」（按东京当日 00:00，
// 只到日的重置从当日零时起旧值失效，宁早不晚）、带时区 ISO；
// 解析不了返回 NaN（调用方按无法证明新鲜处理）。
function parseUsageResetMs(value) {
  if (typeof value !== "string" || !value.trim()) return NaN;
  const v = value.trim();
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*(UTC|JST)?/);
  if (m) {
    const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]),
      Number(m[4]), Number(m[5]), Number(m[6] || 0));
    const c = new Date(t);
    if (c.getUTCFullYear() !== Number(m[1]) || c.getUTCMonth() !== Number(m[2]) - 1
      || c.getUTCDate() !== Number(m[3]) || c.getUTCHours() !== Number(m[4])
      || c.getUTCMinutes() !== Number(m[5])) return NaN;
    return m[7] === "UTC" ? t : t - 9 * 60 * 60 * 1000; // 缺标记按东京
  }
  m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const c = new Date(t);
    if (c.getUTCFullYear() !== Number(m[1]) || c.getUTCMonth() !== Number(m[2]) - 1
      || c.getUTCDate() !== Number(m[3])) return NaN;
    return t - 9 * 60 * 60 * 1000;
  }
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : NaN;
}

const USAGE_STALE_MS = 60 * 60 * 1000; // 主人2026-12-15令：超1小时算过期
// 任务 #1172：台账行是否过期——asof 解析不了、asof 距今超 24 小时、
// 或已过重置时间且 asof 在重置之前（重置后旧周值失效），任一成立
// 即过期。过期行不触发用量告警、不自动停派（服务端共用本判定）。
function isUsageStale(member, nowMs) {
  if (!member || typeof member !== "object") return true;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const asofMs = parseUsageAsof(member.asof);
  if (!Number.isFinite(asofMs)) return true;
  if (now - asofMs > USAGE_STALE_MS) return true;
  const resetMs = parseUsageResetMs(member.reset);
  if (Number.isFinite(resetMs) && resetMs <= now && asofMs <= resetMs) return true; // asof 恰等于重置时刻亦为重置前旧值（如 #1106 行 asof 被写成重置时刻）
  return false;
}

// asof 取回报时间：
//   (1) "YYYY-MM-DD HH:MM JST 查"（worker-01）按东京取；
//   (1b) "YYYY-MM-DD HH:MM UTC 查询"（worker-02 实文）直接按 UTC 取文中日期；
//   (2) "HH:MM UTC 查询"（缺日期时）配任务完成日期（updatedAt 的 UTC 日期）取；
//   (3) 文中带时区标记的 ISO 时间；
//   (4) 任务 #803：以上皆无时回落到任务完成时间 completedAt
//       （#800/#801 实文均无回报时间标记；回落只取完成时间本身，
//       不解析文中裸日期，仍不把重置时间误认成 asof）。
// 不认裸日期，避免把重置时间误认成 asof。
function parseReportAsof(text, completedAt) {
  let m = text.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*(?:JST)?\s*查/);
  if (m) {
    const ms = parseUsageAsof(`${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}${m[6] ? ":" + m[6] : ""}`);
    if (Number.isFinite(ms)) return ms;
  }
  m = text.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*UTC\s*查询/);
  if (m) {
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]),
      Number(m[4]), Number(m[5]), Number(m[6] || 0));
  }
  m = text.match(/(\d{1,2}):(\d{2})\s*UTC\s*查询/);
  if (m && completedAt) {
    const c = new Date(completedAt);
    if (Number.isFinite(c.getTime()))
      return Date.UTC(c.getUTCFullYear(), c.getUTCMonth(), c.getUTCDate(),
        Number(m[1]), Number(m[2]));
  }
  m = text.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})/);
  if (m) {
    const ms = parseUsageAsof(m[0]);
    if (Number.isFinite(ms)) return ms;
  }
  // (4) 无标记时回落到任务完成时间（任务 #803；completedAt 缺失或
  // 非法时仍返回 NaN，不取文中裸日期、不取重置时间）。
  if (completedAt) {
    const c = new Date(completedAt);
    if (Number.isFinite(c.getTime())) return c.getTime();
  }
  return NaN;
}

// 解析一条完成回报文本。成功返回
//   { week_pct, extra_pct, extra_remaining, extra, reset, asofMs, asof }，
// 任一项缺失返回 null。opts: { taskId, completedAt }。
function parseUsageReport(text, opts = {}) {
  if (typeof text !== "string" || !text) return null;
  const weekPct = parseWeekPct(text);
  if (weekPct === null) return null;
  const extra = parseExtra(text);
  if (!extra) return null;
  const asofMs = parseReportAsof(text, opts.completedAt);
  if (!Number.isFinite(asofMs)) return null;
  const reset = parseReset(text, asofMs);
  if (!reset) return null;
  const taskId = opts.taskId ?? null;
  // 任务 #1172：消息自报传 sourceLabel（如「消息 1441 自报」），
  // asof 形状与任务回报一致（东京墙钟 + 来源后缀）。
  const asof = opts.sourceLabel
    ? `${tokyoDateTime(asofMs)} ${opts.sourceLabel}`
    : taskId === null || taskId === undefined
      ? tokyoDateTime(asofMs)
      : `${tokyoDateTime(asofMs)} 任务 ${taskId} 回报`;
  return { week_pct: weekPct, extra_pct: extra.extra_pct,
    extra_remaining: extra.extra_remaining, extra: extra.extra,
    reset, asofMs, asof };
}

// 回报文本来源：先取 task.result，为空再取该成员发来的、引用本任务或含
// 「用量自报」的最新一条消息（bus_inbox / journal 合并后的 messages）。
// 消息须不早于任务创建（有 createdAt 可比时），避免取到旧回报。
function findReportText(task, messages) {
  if (typeof task.result === "string" && task.result.trim()) return task.result;
  const id = task.id;
  const createdMs = Number.isFinite(Date.parse(task.createdAt || ""))
    ? Date.parse(task.createdAt) : null;
  const refRes = [];
  if (id !== undefined && id !== null) {
    refRes.push(new RegExp(`#\\s*${id}\\b`), new RegExp(`任务\\s*#?\\s*${id}\\b`));
  }
  const cands = [];
  for (const m of messages || []) {
    const body = typeof m.body === "string" ? m.body
      : (typeof m.text === "string" ? m.text : "");
    if (!body || !body.trim()) continue;
    if (m.from !== task.assignee) continue;
    if (createdMs !== null && Number.isFinite(Date.parse(m.createdAt || ""))
      && Date.parse(m.createdAt) < createdMs) continue;
    const taskIdMatch = id !== undefined && id !== null
      && m.taskId !== undefined && String(m.taskId) === String(id);
    const refMatch = refRes.some((re) => re.test(body));
    if (!taskIdMatch && !refMatch && !/用量自报/.test(body)) continue;
    const at = Number.isFinite(Date.parse(m.createdAt || "")) ? Date.parse(m.createdAt) : 0;
    cands.push({ body, at, idx: cands.length });
  }
  if (!cands.length) return null;
  cands.sort((a, b) => (b.at - a.at) || (b.idx - a.idx));
  return cands[0].body;
}

// —— 已处理任务状态（usage-nudge-writeback.json）——
function readWritebackState(stateFile) {
  const file = stateFile || WRITEBACK_STATE_FILE;
  try {
    const v = JSON.parse(fs.readFileSync(file, "utf8"));
    if (v && typeof v === "object" && v.processed
      && typeof v.processed === "object" && !Array.isArray(v.processed))
      return { processed: v.processed };
  } catch {}
  return { processed: {} };
}
// 任务 #1197 F-09：状态 JSON 原子写（临时文件带 pid+随机后缀再
// rename），断电/并发不留截断半成品；形状与旧裸写一致。
function writeJsonAtomic(filePath, obj) {
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* 清理失败不掩盖原错 */ }
    throw e;
  }
}
function writeWritebackState(stateFile, state) {
  writeJsonAtomic(stateFile || WRITEBACK_STATE_FILE, state);
}

// 写 usage.json（2 空格缩进，与台账现有文件同形）。部署接入时传 USAGE_FILE。
function writeUsageFile(usage, usageFile) {
  writeJsonAtomic(usageFile, usage);
}

// 定时器节拍内跑一次写回扫描。deps:
//   data: 中转数据 { tasks, messages }（readDataLive 的结果，messages 已含 journal 合并）
//   usage: 已解析的 usage.json 对象（原地更新；有改动时经 writeUsage 写回）
//   nowMs: 可选，默认 Date.now()
//   writeUsage(usage): 必填，持久化 usage 对象
//   stateFile: 可选，已处理状态文件路径，默认与本模块同目录的 usage-nudge-writeback.json
//   logError(...): 可选，默认 console.error；解析失败只记一条
//   appendAudit(action, target, detail, actor): 可选，成功写回时记审计
// 返回 { ok, updated, results }；results 每项含 taskId/member/status，
// status 为 updated / skipped（skipped 标明原因）/ parse-failed。
function runUsageNudgeWriteback(deps) {
  // 主人 2026-12-15 19:46 令：用量上报取消，回报写回解析停用。
  // 台账只由总管自查写入，不再解析成员回报。
  return { ok: true, updated: 0, results: [], skipped: "disabled" };
  const { data = {}, usage = { members: [] }, nowMs, writeUsage,
    stateFile, logError, appendAudit } = deps || {};
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const log = typeof logError === "function" ? logError : (...a) => console.error(...a);
  const state = readWritebackState(stateFile);
  const results = [];
  // 任务 #1199 F-14：审计先暂存，writeUsage 成功落盘后才记，
  // 落盘抛错不留假审计。
  const pendingAudits = [];
  const queueAudit = (...args) => {
    if (typeof appendAudit === "function") pendingAudits.push(args);
  };
  let updated = 0;
  let changed = false;
  let stateDirty = false;
  const members = Array.isArray(usage.members) ? usage.members : [];
  for (const task of data.tasks || []) {
    if (!task || task.status !== "done") continue;
    // 主人2026-12-15令：每完成一个任务回报一次用量。非催报任务只要
    // 回报文本含「用量自报」标记同样写回台账，不再只认催报标题。
    const isNudge = task.title === USAGE_NUDGE_TITLE;
    if (!isNudge) {
      const rt = typeof task.result === "string" ? task.result : "";
      if (!rt.includes("用量自报")) continue;
    }
    const member = task.assignee;
    const base = { taskId: task.id ?? null, member: member ?? null };
    const creator = task.createdBy ?? task.agent ?? task.creator ?? null;
    if (isNudge && creator !== null && creator !== CONSOLE_AGENT) {
      results.push({ ...base, status: "skipped", skipped: "not-console", creator });
      continue;
    }
    if (task.id !== undefined && task.id !== null
      && state.processed[String(task.id)] !== undefined) {
      results.push({ ...base, status: "skipped", skipped: "already-processed" });
      continue;
    }
    const m = members.find((x) => x && x.name === member);
    if (!m) {
      results.push({ ...base, status: "skipped", skipped: "no-member" });
      continue;
    }
    const markProcessed = () => {
      if (task.id === undefined || task.id === null) return;
      state.processed[String(task.id)] = new Date(now).toISOString();
      stateDirty = true;
    };
    const text = findReportText(task, data.messages || []);
    if (!text) {
      log("usage nudge writeback: no report text for task", task.id, member);
      results.push({ ...base, status: "parse-failed", reason: "no-report-text" });
      // 任务 #803：解析失败不记已处理，下个节拍重试（此前记已处理，
      // 修好解析器也救不回这类任务）。
      continue;
    }
    const parsed = parseUsageReport(text,
      { taskId: task.id, completedAt: task.updatedAt || task.completedAt });
    if (!parsed) {
      log("usage nudge writeback: cannot parse report for task", task.id, member);
      results.push({ ...base, status: "parse-failed" });
      // 任务 #803：解析失败不记已处理，下个节拍重试。
      continue;
    }
    // 任务 #717：写回前校验 asof（格式 / 未来 1 小时 / 7 天前），不合规
    // 拒绝写入并记日志，不更新成员行、不追加 history 点。
    const check = validateUsageAsof(parsed.asof, now);
    if (!check.ok) {
      log("usage nudge writeback: invalid asof for task", task.id, member,
        parsed.asof, check.reason);
      results.push({ ...base, status: "skipped", skipped: "invalid-asof",
        asof: parsed.asof, reason: check.reason });
      markProcessed();
      continue;
    }
    // 任务 #1172：同成员同值同 asof 分钟的重复回报（如 #1106/#1107
    // 双任务同报 90%）只落一条 history，后到者记 duplicate 跳过。
    const hist = Array.isArray(usage.history) ? usage.history : [];
    const lastPoint = [...hist].reverse().find((h) => h && h.member === member);
    if (lastPoint && lastPoint.week_pct === parsed.week_pct
      && lastPoint.extra === parsed.extra
      && typeof lastPoint.asof === "string"
      && lastPoint.asof.slice(0, 16) === parsed.asof.slice(0, 16)) {
      results.push({ ...base, status: "skipped", skipped: "duplicate",
        asof: parsed.asof });
      markProcessed();
      continue;
    }
    const curAsof = parseUsageAsof(m.asof);
    if (Number.isFinite(curAsof) && parsed.asofMs <= curAsof) {
      results.push({ ...base, status: "skipped", skipped: "stale-asof",
        asof: parsed.asof, currentAsof: m.asof });
      markProcessed();
      continue;
    }
    m.week_pct = parsed.week_pct;
    m.extra = parsed.extra;
    m.reset = parsed.reset;
    m.asof = parsed.asof;
    if (!Array.isArray(usage.history)) usage.history = [];
    usage.history.push({ member, week_pct: parsed.week_pct, extra: parsed.extra,
      asof: parsed.asof, recorded_at: tokyoISO(now) });
    if (usage.history.length > MAX_HISTORY)
      usage.history.splice(0, usage.history.length - MAX_HISTORY);
    usage.updated = tokyoDate(now);
    markProcessed();
    changed = true;
    updated += 1;
    queueAudit("usage.nudge-writeback", `member:${member}`,
      `用量自报任务 #${task.id} 写回台账：本周 ${parsed.week_pct}%，额外池 ${parsed.extra}，asof ${parsed.asof}`,
      "系统");
    results.push({ ...base, status: "updated", week_pct: parsed.week_pct,
      extra: parsed.extra, reset: parsed.reset, asof: parsed.asof });
  }
  // 任务 #1172：成员普通消息自报写回。周一自报与重置后新一周自报
  // 多以 bus_send 消息发给总管（如消息 1437 worker-02 本周 2%、
  // 1441 worker-01 本周 4%），此前只扫「用量自报」任务，这类自报
  // 永不落台账。现同节拍扫 data.messages：只认台账成员本人发的、
  // 含「用量自报」或同时含本周/额外池/重置三项的消息；asof 取消息
  // 时间（东京墙钟 +「消息 <id> 自报」）；幂等键 msg:<id> 持久化在
  // 同一 state 文件；解析失败不记已处理、下节拍重试；asof 不新于
  // 台账行跳过（旧消息重扫不回滚、不重复追加 history）。
  const msgs = [...(data.messages || [])].sort((a, b) => {
    const ta = Date.parse(a?.at || a?.createdAt || 0) || 0;
    const tb = Date.parse(b?.at || b?.createdAt || 0) || 0;
    return ta - tb;
  });
  for (const msg of msgs) {
    if (!msg || typeof msg.from !== "string") continue;
    const member = msg.from;
    const m = members.find((x) => x && x.name === member);
    if (!m) continue; // 非台账成员（含 console 转发）不写回
    const body = typeof msg.body === "string" ? msg.body
      : (typeof msg.text === "string" ? msg.text : "");
    if (!body || !body.trim()) continue;
    const looksReport = /用量自报/.test(body)
      || (/本周/.test(body) && /额外池/.test(body) && /重置/.test(body));
    if (!looksReport) continue;
    const msgAt = msg.at || msg.createdAt || null;
    const msgMs = msgAt ? Date.parse(msgAt) : NaN;
    if (!Number.isFinite(msgMs)) continue;
    const key = msg.id !== undefined && msg.id !== null
      ? `msg:${msg.id}` : `msg:${member}:${msgAt}`;
    if (state.processed[key] !== undefined) continue;
    const base = { taskId: null, messageId: msg.id ?? null, member };
    const markMsg = () => {
      state.processed[key] = new Date(now).toISOString();
      stateDirty = true;
    };
    const parsed = parseUsageReport(body, {
      completedAt: msgAt,
      sourceLabel: msg.id !== undefined && msg.id !== null
        ? `消息 ${msg.id} 自报` : "消息自报",
    });
    if (!parsed) {
      log("usage message writeback: cannot parse report for message",
        msg.id, member);
      results.push({ ...base, status: "parse-failed", reason: "message" });
      continue; // 不记已处理，修好解析器后下节拍可救回
    }
    const check = validateUsageAsof(parsed.asof, now);
    if (!check.ok) {
      log("usage message writeback: invalid asof for message", msg.id,
        member, parsed.asof, check.reason);
      results.push({ ...base, status: "skipped", skipped: "invalid-asof",
        asof: parsed.asof, reason: check.reason });
      markMsg();
      continue;
    }
    // 任务 #1199 F-14：与任务分支同口径去重——同成员同值同 asof
    // 分钟已有 history 点（如先任务回报、同一分钟又发自报消息）
    // 只落一条，后到者记 duplicate 跳过。
    const hist = Array.isArray(usage.history) ? usage.history : [];
    const lastPoint = [...hist].reverse().find((h) => h && h.member === member);
    if (lastPoint && lastPoint.week_pct === parsed.week_pct
      && lastPoint.extra === parsed.extra
      && typeof lastPoint.asof === "string"
      && lastPoint.asof.slice(0, 16) === parsed.asof.slice(0, 16)) {
      results.push({ ...base, status: "skipped", skipped: "duplicate",
        asof: parsed.asof });
      markMsg();
      continue;
    }
    const curAsof = parseUsageAsof(m.asof);
    if (Number.isFinite(curAsof) && parsed.asofMs <= curAsof) {
      results.push({ ...base, status: "skipped", skipped: "stale-asof",
        asof: parsed.asof, currentAsof: m.asof });
      markMsg();
      continue;
    }
    m.week_pct = parsed.week_pct;
    m.extra = parsed.extra;
    m.reset = parsed.reset;
    m.asof = parsed.asof;
    if (!Array.isArray(usage.history)) usage.history = [];
    usage.history.push({ member, week_pct: parsed.week_pct, extra: parsed.extra,
      asof: parsed.asof, recorded_at: tokyoISO(now) });
    if (usage.history.length > MAX_HISTORY)
      usage.history.splice(0, usage.history.length - MAX_HISTORY);
    usage.updated = tokyoDate(now);
    markMsg();
    changed = true;
    updated += 1;
    queueAudit("usage.message-writeback", `member:${member}`,
      `用量自报消息 #${msg.id} 写回台账：本周 ${parsed.week_pct}%，额外池 ${parsed.extra}，asof ${parsed.asof}`,
      "系统");
    results.push({ ...base, status: "updated", week_pct: parsed.week_pct,
      extra: parsed.extra, reset: parsed.reset, asof: parsed.asof });
  }
  if (changed && typeof writeUsage === "function") writeUsage(usage);
  // 落盘成功（或无落盘函数）后才统一记审计（#1199 F-14）。
  for (const args of pendingAudits) {
    try { appendAudit(...args); } catch {}
  }
  if (stateDirty) {
    try { writeWritebackState(stateFile, state); } catch (e) { log("usage nudge writeback: cannot save state:", e.message); }
  }
  return { ok: true, updated, results };
}

export { USAGE_NUDGE_TITLE, CONSOLE_AGENT, MAX_HISTORY, USAGE_STALE_MS,
  parseUsageAsof, validateUsageAsof, parseUsageReport, findReportText,
  parseUsageResetMs, isUsageStale,
  readWritebackState, writeWritebackState, writeUsageFile,
  runUsageNudgeWriteback };
