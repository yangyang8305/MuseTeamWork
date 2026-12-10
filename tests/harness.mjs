// 测试桩：把 console.html 的 <script> 在 Node vm 沙箱里跑起来。
// 用最小 DOM 桩 + 指向桩服务端的 fetch，让真实业务函数（decide / releaseGate /
// submitReassign / uploadWsFile）与真实鉴权代码（apiFetch / 密码输入框 / 锁定按钮）
// 在 Node 里可执行、可断言。不依赖任何外部包。
// 注意：只去掉脚本末尾的页面初始化调用（refresh(); setInterval(...) 与随后的
// loadProjects/loadOutputs/...），函数定义与顶层绑定原样保留。
import fs from 'node:fs';
import vm from 'node:vm';

function makeClassList() {
  return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
}

export function createPage(htmlPath, serverBase, opts = {}) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('no <script> in ' + htmlPath);
  let src = m[1];
  const anchor = 'refresh(); setInterval(refresh, 10000);';
  const idx = src.indexOf(anchor);
  if (idx === -1) throw new Error('init tail anchor not found in ' + htmlPath);
  src = src.slice(0, idx);

  const alerts = [];
  const confirms = [];
  const requests = []; // 经 harness fetch 发出的请求记录
  const elements = new Map();
  const created = [];
  const promptQueue = opts.promptQueue ? [...opts.promptQueue] : [];
  const confirmAnswer = opts.confirmAnswer !== undefined ? opts.confirmAnswer : true;
  const page = {
    alerts, confirms, requests, created,
    promptCount: 0,
    promptTimes: [],
  };

  function answerPrompt() {
    const input = getEl('auth-token-input');
    const okBtn = getEl('auth-token-ok');
    const cancelBtn = getEl('auth-token-cancel');
    const ans = promptQueue.length ? promptQueue.shift() : null;
    if (ans == null) { if (cancelBtn && cancelBtn.onclick) cancelBtn.onclick(); }
    else { input.value = ans; if (okBtn && okBtn.onclick) okBtn.onclick(); }
  }

  function makeElement(id) {
    const el = {
      id: id || '', value: '', textContent: '', innerHTML: '', disabled: false,
      files: [], dataset: {}, style: {}, classList: makeClassList(),
      children: [], parentNode: null, tagName: 'DIV', type: '', name: '',
      checked: false, selectedIndex: 0, options: [], scrollWidth: 0, clientWidth: 0,
      scrollLeft: 0, scrollHeight: 0, clientHeight: 0, href: '',
      addEventListener() {}, removeEventListener() {}, appendChild() {}, removeChild() {},
      insertBefore() {}, remove() {}, focus() {}, blur() {}, click() {},
      setAttribute() {}, getAttribute() { return null; }, hasAttribute() { return false; },
      querySelector() { return null; }, querySelectorAll() { return []; },
      getContext() { return null; }, scrollIntoView() {},
      getBoundingClientRect() { return { width: 0, height: 0, left: 0, top: 0 }; },
      closest() { return null; },
      onclick: null, onchange: null, onkeydown: null,
    };
    if (id === 'auth-modal') {
      // modal 一显示就按队列自动应答（模拟用户输入令牌点确定 / 点取消）
      const styleTarget = {};
      el.style = new Proxy(styleTarget, {
        set(t, p, v) {
          t[p] = v;
          if (p === 'display' && v && v !== 'none') {
            page.promptCount++;
            page.promptTimes.push(Date.now());
            queueMicrotask(answerPrompt);
          }
          return true;
        },
        get(t, p) { return t[p]; },
      });
    }
    return el;
  }

  function getEl(id) {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  }

  async function harnessFetch(url, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const headers = {};
    if (options.headers) {
      if (typeof options.headers.forEach === 'function') options.headers.forEach((v, k) => { headers[String(k).toLowerCase()] = v; });
      else for (const [k, v] of Object.entries(options.headers)) headers[String(k).toLowerCase()] = v;
    }
    requests.push({ url: String(url), method, headers, at: Date.now() });
    return fetch(serverBase + url, options);
  }

  class FakeFileReader {
    constructor() { this.result = null; this.onload = null; this.onerror = null; }
    readAsDataURL(file) {
      const b64 = file.__b64 || Buffer.from(file.__text || '', 'utf8').toString('base64');
      this.result = 'data:application/octet-stream;base64,' + b64;
      queueMicrotask(() => { if (this.onload) this.onload(); });
    }
  }
  class FakeMutationObserver { constructor() {} observe() {} disconnect() {} }

  const storageStub = {
    _m: new Map(),
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); },
  };

  const documentStub = {
    getElementById: (id) => getEl(id),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag) => {
      const el = makeElement('');
      el.tagName = String(tag || 'div').toUpperCase();
      created.push(el);
      return el;
    },
    addEventListener() {}, removeEventListener() {},
    body: null, documentElement: null,
  };
  documentStub.body = makeElement('body');
  documentStub.documentElement = makeElement('html');

  const windowStub = {
    addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1,
  };

  const ctx = {
    console,
    fetch: harnessFetch, Response, Headers, Request, URL, URLSearchParams,
    btoa, atob, queueMicrotask, setTimeout, clearTimeout, setInterval, clearInterval,
    document: documentStub, window: windowStub, localStorage: storageStub,
    alert: (msg) => { alerts.push(String(msg)); },
    confirm: (msg) => { confirms.push(String(msg)); return confirmAnswer; },
    prompt: () => null,
    FileReader: FakeFileReader, MutationObserver: FakeMutationObserver,
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: htmlPath });
  page.ctx = ctx;

  // 沙箱内求值（可 await 异步函数；返回 JSON 安全值便于断言）
  page.evalAsync = (code) => vm.runInContext(code, ctx);
  page.el = (id) => getEl(id);
  page.setValue = (id, v) => { getEl(id).value = v; };
  page.setFiles = (id, files) => { getEl(id).files = files; };
  page.setState = (state) => vm.runInContext(`state = ${JSON.stringify(state)};`, ctx);
  page.pushPromptAnswer = (a) => promptQueue.push(a);
  // 成功后的界面刷新（refresh / loadReview / loadGate / loadWs）与鉴权无关，
  // 替换为计数桩，避免整页渲染风暴干扰断言；调用次数可查，证明业务函数走完了成功路径。
  page.overrideRefreshers = () => {
    vm.runInContext(`
      __refreshCalls = 0; __loadReviewCalls = 0; __loadGateCalls = 0; __loadWsCalls = 0;
      refresh = async () => { __refreshCalls++; };
      loadReview = async () => { __loadReviewCalls++; };
      loadGate = async () => { __loadGateCalls++; };
      loadWs = async () => { __loadWsCalls++; };
    `, ctx);
  };
  page.counters = () => vm.runInContext(
    '({ refresh: __refreshCalls, loadReview: __loadReviewCalls, loadGate: __loadGateCalls, loadWs: __loadWsCalls })', ctx);
  return page;
}
