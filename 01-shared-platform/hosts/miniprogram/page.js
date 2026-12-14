/**
 * 小程序宿主（用 mock 的 wx 跑，不需要真 IDE 也能验证逻辑）。
 *
 * 差异点全部集中在顶部：小程序没有 window，页面数据要经过 setData 落到视图层，
 * 计算仍然交给共享内核。下面这个 Page 配置可以直接搬进真小程序工程。
 */
'use strict';

const core = require('../../core/rules.js');
const data = require('../../core/data.js');

/** 真机上是 wx.getStorageSync('coupons')；这里解耦成可注入的读取器，方便测试 */
function readCoupons(getStorage) {
  const cached = getStorage && getStorage('coupons');
  return cached || data.coupons;
}

function buildViewData(orders, coupons) {
  return orders.map((o) => {
    const r = core.settle({
      subtotalCents: o.subtotalCents,
      shippingCents: o.shippingCents,
      points: o.points,
      coupons,
    });
    return {
      key: o.key,
      subtotal: (r.subtotalCents / 100).toFixed(2),
      coupon: r.couponIds.length ? r.couponIds.join('+') : '未使用',
      payable: (r.payableCents / 100).toFixed(2),
      level: 'Lv' + r.level,
      contract: r.contract_version,
    };
  });
}

const pageConfig = {
  data: { rows: [], contract: core.CONTRACT_VERSION },
  onLoad() {
    const getStorage = (typeof wx !== 'undefined' && wx.getStorageSync)
      ? (k) => wx.getStorageSync(k)
      : null;
    const coupons = readCoupons(getStorage);
    this.setData({ rows: buildViewData(data.orders, coupons) });
  },
};

module.exports = { pageConfig, buildViewData, readCoupons };
