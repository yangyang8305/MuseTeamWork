// 规格出题（#1501）：写速率 30次/60秒/IP；第31次429、窗口过期恢复、不同IP互不影响。
// 被测件路径 env SERVER_PATH，缺省仓库布局 ../console/server.mjs。
import assert from "node:assert";
const srv = await import(process.env.SERVER_PATH || new URL("../console/server.mjs", import.meta.url));
const cfg = srv.resolveRateLimitConfig({ CONSOLE_RATE_LIMIT_MAX: "30", CONSOLE_RATE_LIMIT_WINDOW_MS: "60000" });
assert.equal(cfg.max, 30); assert.equal(cfg.windowMs, 60000);
const store = new Map(); const t0 = 1_000_000;
for (let i = 1; i <= 30; i++) assert.equal(srv.checkWriteRateLimit(store, "1.2.3.4", t0 + i, cfg).allowed, true, `第${i}次应放行`);
const r31 = srv.checkWriteRateLimit(store, "1.2.3.4", t0 + 31, cfg);
assert.equal(r31.allowed, false, "第31次应拒绝(429)"); assert.ok(r31.retryAfterSec >= 1);
// 不同 IP 互不影响
assert.equal(srv.checkWriteRateLimit(store, "5.6.7.8", t0 + 32, cfg).allowed, true);
// 窗口过期恢复
assert.equal(srv.checkWriteRateLimit(store, "1.2.3.4", t0 + 60001 + 31, cfg).allowed, true, "窗口过期应恢复");
// 负面：非法 env 回退默认
assert.equal(srv.resolveRateLimitConfig({ CONSOLE_RATE_LIMIT_MAX: "abc" }).max, srv.RATE_LIMIT_MAX);
console.log("rate_limit_904_spec OK 6项");
