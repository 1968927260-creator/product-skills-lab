/**
 * SDK 测试：node tests/sdk.test.js
 *
 * 埋点 SDK 的测试重点不是"能发出去"，而是"出问题时不会更糟"：
 * 传输抛错不丢队列、页面隐藏能兜底、会话 ID 不重复、队列上限不 OOM。
 */
'use strict';
const assert = require('assert');
const path = require('path');

const { createTracker, MAX_QUEUE } = require(path.join(__dirname, '..', 'sdk', 'track.js'));

let checks = 0;
function ok(name, fn) {
  fn();
  checks += 1;
  console.log('  ✓ ' + name);
}

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    map: m,
  };
}

function makeTracker(extra) {
  const sent = [];
  const t = createTracker(Object.assign({
    endpoint: '/track',
    storage: memStorage(),
    transport: (body) => { sent.push(JSON.parse(body)); },
    now: (() => { let n = 1000; return () => (n += 1); })(),
  }, extra || {}));
  return { t, sent };
}

ok('满 maxBatch 条自动 flush', () => {
  const { t, sent } = makeTracker({ maxBatch: 3 });
  t.track('a'); t.track('b'); t.track('c');
  assert.strictEqual(sent.length, 1, '应触发一次上报');
  assert.strictEqual(sent[0].events.length, 3);
  assert.strictEqual(t.pending(), 0);
});

ok('每条事件带时间戳与属性', () => {
  const { t, sent } = makeTracker({ maxBatch: 1 });
  t.track('recommend_click', { units: 5, level: 7 });
  const e = sent[0].events[0];
  assert.strictEqual(e.name, 'recommend_click');
  assert.deepStrictEqual(e.props, { units: 5, level: 7 });
  assert(typeof e.ts === 'number' && e.ts > 0);
});

ok('会话 ID 在同一 storage 下稳定（刷新页面不换人）', () => {
  const store = memStorage();
  const a = createTracker({ storage: store, transport: () => {} });
  const b = createTracker({ storage: store, transport: () => {} });
  assert.strictEqual(a.sessionId(), b.sessionId());
});

ok('storage 抛异常时仍能工作（隐私模式）', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const t = createTracker({ storage: broken, transport: () => {} });
  assert(t.sessionId().length > 3);
  t.track('a');                      // 不应抛
  assert.strictEqual(t.pending(), 1);
});

ok('传输失败：批次回到队列，不丢数据', () => {
  let calls = 0;
  const t = createTracker({
    storage: memStorage(),
    transport: () => { calls += 1; throw new Error('network down'); },
    onError: () => {},
  });
  t.track('x');
  const n = t.flush();               // 同步抛错路径
  assert(calls >= 1);
  assert.strictEqual(t.pending(), 1, '失败后事件应留在队列');
  assert.strictEqual(t.stats().failed, 1);
});

ok('异步传输 reject 时计入 failed，不抛给调用方', async () => {
  const t = createTracker({
    storage: memStorage(),
    transport: () => Promise.reject(new Error('500')),
  });
  t.track('y');
  const sentCount = await t.flush();
  assert.strictEqual(sentCount, 0);
  assert.strictEqual(t.stats().failed, 1);
});

ok('队列超上限丢最老的，不会无限涨', () => {
  const t = createTracker({ storage: memStorage(), transport: () => {}, maxBatch: 999, interval: 1e9 });
  for (let i = 0; i < MAX_QUEUE + 50; i += 1) t.track('e' + i);
  assert.strictEqual(t.pending(), MAX_QUEUE);
  assert.strictEqual(t.stats().dropped, 50);
});

ok('空 flush 不发请求（不产生垃圾流量）', async () => {
  let called = 0;
  const t = createTracker({ storage: memStorage(), transport: () => { called += 1; } });
  await t.flush();
  assert.strictEqual(called, 0);
});

ok('批量上报分批取走（不会一次发 200 条）', () => {
  const sent = [];
  const t = createTracker({ storage: memStorage(), maxBatch: 2, interval: 1e9, transport: (b) => sent.push(JSON.parse(b)) });
  t.track('a'); t.track('b'); t.track('c'); t.track('d');
  assert.strictEqual(sent.length, 2);
  assert.strictEqual(sent[0].events.length, 2);
  assert.strictEqual(sent[1].events.length, 2);
});

console.log('PASS ' + checks + ' 项断言（SDK：批处理/会话/失败不丢/上限/空请求）');
