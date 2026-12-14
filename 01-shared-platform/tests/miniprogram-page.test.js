/**
 * 小程序页面逻辑测试：node tests/miniprogram-page.test.js
 *
 * 目的是证明「页面层没有偷偷算业务」：把 Page 的 onLoad 跑一遍，
 * 得到的视图数据必须和共享内核直接算出来的完全一致。
 */
'use strict';
const assert = require('assert');
const path = require('path');

let checks = 0;
function ok(name, fn) {
  fn();
  checks += 1;
  console.log('  ✓ ' + name);
}

const store = {
  coupons: JSON.parse(require('fs').readFileSync(path.join(__dirname, '..', 'core', 'data.json'), 'utf8')).coupons,
};
global.wx = {
  getStorageSync(key) { return store[key]; },
  setStorageSync(key, v) { store[key] = v; },
  showToast() {},
};

const { pageConfig, buildViewData } = require(path.join(__dirname, '..', 'hosts', 'miniprogram', 'page.js'));
const core = require(path.join(__dirname, '..', 'core', 'rules.js'));
const data = require(path.join(__dirname, '..', 'core', 'data.js'));

function mountPage() {
  const page = Object.assign({}, pageConfig);
  page.data = JSON.parse(JSON.stringify(pageConfig.data));
  page.setData = function (patch) { Object.assign(this.data, patch); };
  return page;
}

ok('页面能挂载并产出视图数据', () => {
  const page = mountPage();
  page.onLoad();
  assert(page.data.rows.length === data.orders.length, '行数与订单数不符');
  assert.strictEqual(page.data.contract, core.CONTRACT_VERSION);
});

ok('页面金额与内核直接计算一致', () => {
  const rows = buildViewData(data.orders, data.coupons);
  data.orders.forEach((o, i) => {
    const r = core.settle({ subtotalCents: o.subtotalCents, shippingCents: o.shippingCents, points: o.points, coupons: data.coupons });
    assert.strictEqual(rows[i].payable, (r.payableCents / 100).toFixed(2), o.key + ' 应付对不上');
    assert.strictEqual(rows[i].coupon, r.couponIds.length ? r.couponIds.join('+') : '未使用');
  });
});

ok('缓存里的券优先于代码里的默认券（可远程更新）', () => {
  const custom = [{ id: 'ONLY', name: '测试券', type: 'threshold', threshold: 0, off: 100, stackGroup: 'shop' }];
  store.coupons = custom;
  const page = mountPage();
  page.onLoad();
  assert.strictEqual(page.data.rows[0].coupon, 'ONLY');
  store.coupons = data.coupons;
});

ok('没有 wx 环境时回落到内置数据（同构）', () => {
  const saved = global.wx;
  delete global.wx;
  const { readCoupons } = require(path.join(__dirname, '..', 'hosts', 'miniprogram', 'page.js'));
  assert.strictEqual(readCoupons(null).length, data.coupons.length);
  global.wx = saved;
});

console.log('PASS ' + checks + ' 项断言（小程序宿主：页面薄、逻辑同源）');
