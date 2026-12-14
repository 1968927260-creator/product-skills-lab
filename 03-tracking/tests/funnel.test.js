/**
 * 漏斗算法测试：node tests/funnel.test.js
 * 埋点报表最常被质疑的是"这个百分比怎么来的"，所以口径全部写成断言。
 */
'use strict';
const assert = require('assert');
const path = require('path');

const { funnel, summary } = require(path.join(__dirname, '..', 'server', 'funnel.js'));

let checks = 0;
function ok(name, fn) {
  fn();
  checks += 1;
  console.log('  ✓ ' + name);
}

const STEPS = [
  { name: 'open', label: '打开' },
  { name: 'edit', label: '编辑' },
  { name: 'rec', label: '推荐' },
];

/** 造会话：给定事件序列与起始时间 */
function session(sid, names, start) {
  return names.map((name, i) => ({ name, session_id: sid, ts: (start || 0) + i * 1000, source: 'web' }));
}

ok('完全转化：3 个会话各走完 3 步', () => {
  const events = [].concat(
    session('s1', ['open', 'edit', 'rec']),
    session('s2', ['open', 'edit', 'rec']),
    session('s3', ['open', 'edit', 'rec'])
  );
  const f = funnel(events, STEPS);
  assert.strictEqual(f.sessions, 3);
  assert.deepStrictEqual(f.steps.map((s) => s.sessions), [3, 3, 3]);
  assert.strictEqual(f.steps[2].fromStart, 1);
});

ok('流失：3 个会话只有 1 个走到最后', () => {
  const events = [].concat(
    session('s1', ['open', 'edit', 'rec']),
    session('s2', ['open', 'edit']),
    session('s3', ['open'])
  );
  const f = funnel(events, STEPS);
  assert.deepStrictEqual(f.steps.map((s) => s.sessions), [3, 2, 1]);
  assert(Math.abs(f.steps[2].fromPrev - 0.5) < 1e-9, '第三步相对第二步应是 50%');
});

ok('重复点击不重复计数（以会话为单位，不以事件条数为单位）', () => {
  const events = [].concat(
    session('s1', ['open', 'rec', 'rec', 'rec'])
  );
  const f = funnel(events, [STEPS[0], STEPS[2]]);
  assert.strictEqual(f.sessions, 1);
  assert.deepStrictEqual(f.steps.map((s) => s.sessions), [1, 1], '连点 3 次推荐仍只算 1 个会话');
});

ok('顺序必须对：先推荐后打开不算到达推荐', () => {
  const events = [].concat(session('s1', ['rec', 'open']));
  const f = funnel(events, [STEPS[0], STEPS[2]]);
  assert.deepStrictEqual(f.steps.map((s) => s.sessions), [1, 0], '逆序事件不应算作完成链路');
});

ok('乱序上报按时间戳重排（网络抖动不影响漏斗）', () => {
  const events = [
    { name: 'rec', session_id: 's1', ts: 3000, source: 'web' },
    { name: 'open', session_id: 's1', ts: 1000, source: 'web' },
    { name: 'edit', session_id: 's1', ts: 2000, source: 'web' },
  ];
  const f = funnel(events, STEPS);
  assert.deepStrictEqual(f.steps.map((s) => s.sessions), [1, 1, 1]);
});

ok('服务端事件不混进客户端漏斗（否则会虚高）', () => {
  const events = [].concat(
    session('s1', ['open', 'edit', 'rec']),
    [{ name: 'rec', session_id: null, ts: 5000, source: 'server' }]
  );
  const f = funnel(events, STEPS);
  assert.strictEqual(f.sessions, 1, '服务端会话不应计入客户端总会话');
  assert.strictEqual(f.steps[2].sessions, 1);
});

ok('空数据不除零：转化率给 0 而不是 NaN', () => {
  const f = funnel([], STEPS);
  assert.strictEqual(f.sessions, 0);
  f.steps.forEach((s) => {
    assert(!Number.isNaN(s.fromStart), s.name + ' fromStart 是 NaN');
    assert.strictEqual(s.fromStart, 0);
  });
});

ok('事件汇总按事件名给次数与独立会话', () => {
  const events = [].concat(
    session('s1', ['open', 'rec']),
    session('s2', ['open'])
  );
  const s = summary(events);
  const open = s.filter((x) => x.name === 'open')[0];
  assert.strictEqual(open.count, 2);
  assert.strictEqual(open.sessions, 2);
  const rec = s.filter((x) => x.name === 'rec')[0];
  assert.strictEqual(rec.count, 1);
  assert.strictEqual(rec.sessions, 1);
});

console.log('PASS ' + checks + ' 项断言（漏斗：会话口径/流失/去重/顺序/服务端隔离）');
