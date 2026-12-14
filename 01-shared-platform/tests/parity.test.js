/**
 * 对拍测试：node tests/parity.test.js
 *
 * 共享平台能不能成立，只看一件事：同一份输入，三个端算出同一个数。
 * 这里把三个宿主加载方式都跑一遍（Web 全局 / 小程序 require / 离线包内联），
 * 逐字段比较 settle() 的输出。
 */
'use strict';
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const vm = require('vm');

const { loadAsWeb, loadAsMiniProgram, ROOT } = require(path.join(__dirname, '..', 'hosts', 'adapters.js'));

let checks = 0;
function ok(name, fn) {
  fn();
  checks += 1;
  console.log('  ✓ ' + name);
}

/**
 * 跨 realm 比较：vm 里造出来的对象原型不同，deepStrictEqual 会判「结构相同但引用不等」。
 * 真实世界的等价物是「跨端 JSON 传输后比对」，所以这里也按规范化 JSON 比。
 */
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}
function same(a, b) { return canon(a) === canon(b); }

const web = loadAsWeb();
const mp = loadAsMiniProgram();

// 离线包：把 bundle 产出的 HTML 里的两个脚本抠出来，在独立上下文里执行（等价于内联）
function loadOffline() {
  const file = path.join(ROOT, 'hosts', 'offline', 'dist', 'app.html');
  assert(fs.existsSync(file), '离线包不存在，先跑 node scripts/bundle-offline.js');
  const html = fs.readFileSync(file, 'utf8');
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  blocks.slice(0, 2).forEach((code, i) => vm.runInContext(code, sandbox, { filename: 'offline-' + i + '.js' }));
  return { core: sandbox.SharedCore, data: sandbox.SharedData, host: 'offline' };
}

const offline = loadOffline();

function runAll(order) {
  return [web, mp, offline].map((h) => h.core.settle(order));
}

ok('三端都能加载到同一份内核', () => {
  [web, mp, offline].forEach((h) => {
    assert(h.core && typeof h.core.settle === 'function', h.host + ' 没加载到内核');
    assert.strictEqual(h.core.CONTRACT_VERSION, '1.0.0');
  });
});

ok('三端券池完全一致（单一数据源）', () => {
  assert(same(web.data.coupons, mp.data.coupons), 'Web 与小程序券池不一致');
  assert(same(web.data.coupons, offline.data.coupons), 'Web 与离线包券池不一致');
});

ok('三端结算结果逐字段一致', () => {
  web.data.orders.forEach((order) => {
    const results = runAll(Object.assign({}, order, { coupons: web.data.coupons }));
    assert.strictEqual(results.length, 3);
    results.slice(1).forEach((r) => assert(same(r, results[0]), order.key + ' 三端不一致：' + canon(r) + ' vs ' + canon(results[0])));
  });
});

ok('输出契约稳定（字段不能悄悄多/少）', () => {
  const r = web.core.settle({ subtotalCents: 12800, shippingCents: 800, points: 600, coupons: web.data.coupons });
  assert.deepStrictEqual(Object.keys(r).sort(), [
    'contract_version', 'couponIds', 'couponOffCents', 'level', 'memberOffCents',
    'nextGap', 'payableCents', 'shippingCents', 'subtotalCents',
  ]);
});

ok('金额只以「分」计算，没有浮点误差', () => {
  const r = web.core.settle({ subtotalCents: 3333, shippingCents: 0, points: 500, coupons: [] });
  // 3333 分，银卡 98 折：会员减免 = floor(3333×2/100) = 66 → 应付 3267
  // 注意是「先算减免再向下取整」，不是「先乘 0.98 再取整」——两者差 1 分，就是这里最容易错的地方
  assert.strictEqual(r.payableCents, 3267);
  assert(Number.isInteger(r.payableCents));
});

ok('券叠加遵守 stackGroup（同组互斥）', () => {
  const r = web.core.settle({ subtotalCents: 30100, shippingCents: 800, points: 2100, coupons: web.data.coupons });
  // C30(shop) 与 P5(member) 可叠；C10 与 C30 同组不叠；F8 免运费单独一组
  assert(r.couponIds.length <= 3, '叠加张数异常：' + r.couponIds.join(','));
  const shopIds = r.couponIds.filter((id) => ['C10', 'C30', 'NEW'].indexOf(id) >= 0);
  assert(shopIds.length <= 1, '同组 shop 叠了两张：' + shopIds.join(','));
});

ok('已用过的券组不再参与（usedGroups）', () => {
  const base = { subtotalCents: 30100, shippingCents: 800, points: 2100, coupons: web.data.coupons };
  const withShopUsed = web.core.settle(Object.assign({}, base, { usedGroups: ['shop'] }));
  assert(withShopUsed.couponIds.every((id) => ['C10', 'C30', 'NEW'].indexOf(id) < 0));
});

console.log('PASS ' + checks + ' 项断言（共享平台：三端同源、同算、同契约）');
