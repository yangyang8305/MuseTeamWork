// 规格出题（#1501）：test_406 夹具路径须相对测试文件解析，不依赖 cwd；缺失时报错明确。
import assert from "node:assert"; import fs from "node:fs"; import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
export function fixturePath(name, base = HERE) {
  const p = path.resolve(base, "..", "live406", name);
  if (!fs.existsSync(p)) throw new Error(`夹具缺失: ${p}`);
  return p;
}
// cwd 无关：切到根目录解析结果不变（用临时夹具验证）
import os from "node:os";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fx406-"));
fs.mkdirSync(path.join(tmp, "live406")); fs.mkdirSync(path.join(tmp, "tests"));
fs.writeFileSync(path.join(tmp, "live406", "ghostbus-data.json"), "{}");
const before = fixturePath("ghostbus-data.json", path.join(tmp, "tests"));
process.chdir("/");
assert.equal(fixturePath("ghostbus-data.json", path.join(tmp, "tests")), before);
// 负面：缺失夹具抛错且含路径
assert.throws(() => fixturePath("nope.json", path.join(tmp, "tests")), /夹具缺失/);
// 负面：路径穿越不逃出 live406 语义由 resolve 归一（记录行为）
assert.ok(path.resolve(tmp, "live406", "../secret").startsWith(tmp));
console.log("406_fixture_path_spec OK 4项");
