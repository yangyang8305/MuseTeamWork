// test_391.mjs - 任务 #391 core 层测试（直接跑改后 core，内存 store）。
// 用法：node test_391.mjs [改后core路径，默认 ../core-listsha256.mjs]
// 每项打印 PASS/FAIL，最后汇总；任一失败 exit 1。
import crypto from 'node:crypto';

const CORE = process.argv[2] || '../core-listsha256.mjs';
const { createBus, MemoryStore } = await import(CORE);
const sha = (s) => crypto.createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${extra}`); }
};

// 种子：小文本、大 .b64、unicode、空文件
const seeds = {
  't/small.txt': 'hello task 391\nsecond line\n',
  't/large.b64': Buffer.alloc(70000, 0x41).toString('base64'),
  't/unicode.txt': '中文内容 😀 ünïcödé\n第二行\n',
  't/empty.txt': '',
};

const bus = await createBus(new MemoryStore(), {}, {});
await bus.registerAgent({ name: 'worker-02', role: 'test' });
for (const [p, text] of Object.entries(seeds)) await bus.putFile({ by: 'worker-02', path: p, text });

const files = await bus.listFiles();
const byPath = Object.fromEntries(files.map((f) => [f.path, f]));

// 1. 列表每条都含 sha256 字段（64 位小写 hex）
check('1 list entries carry sha256', files.length === 4 &&
  files.every((f) => typeof f.sha256 === 'string' && /^[0-9a-f]{64}$/.test(f.sha256)),
  JSON.stringify(files.map((f) => f.sha256)));
// 2. sha256 与文件实际逐字节一致（4 个文件全验，含 .b64 大文件与 unicode）
check('2 sha256 matches actual bytes for all 4 files (incl large .b64, unicode)',
  Object.entries(seeds).every(([p, text]) => byPath[p] && byPath[p].sha256 === sha(text)));
// 3. bytes 字段仍为 UTF-8 字节数，与旧行为一致
check('3 bytes field unchanged (utf-8 byte length)',
  Object.entries(seeds).every(([p, text]) => byPath[p].bytes === Buffer.byteLength(text)));
// 4. 旧字段原样保留（path/updatedBy/updatedAt）
check('4 old fields preserved', files.every((f) =>
  typeof f.path === 'string' && f.updatedBy === 'worker-02' && typeof f.updatedAt === 'string'));
// 5. 空文件 sha256 等于空串哈希
check('5 empty file sha256 is sha256 of empty string',
  byPath['t/empty.txt'].sha256 === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
// 6. 改写文件后列表 sha256 跟着变（不返回旧哈希）
await bus.putFile({ by: 'worker-02', path: 't/small.txt', text: 'changed\n' });
const after = (await bus.listFiles()).find((f) => f.path === 't/small.txt');
check('6 sha256 follows rewrite', after.sha256 === sha('changed\n') && after.sha256 !== byPath['t/small.txt'].sha256);
// 7. 空工作区列表为空数组
const emptyBus = await createBus(new MemoryStore(), {}, {});
check('7 empty workspace lists []', JSON.stringify(await emptyBus.listFiles()) === '[]');
// 8. getFile 不受改动影响（内容与版本数正常）
const got = await bus.getFile('t/large.b64');
check('8 getFile unaffected', got.text === seeds['t/large.b64'] && got.versions === 1);

console.log(`\ncore tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
