/**
 * 共享数据：券池。
 * 和 rules.js 一样是 UMD，三端共用同一份文件——不是各自维护一份 JSON，
 * 否则「Web 上能用的券在小程序里失效」这类问题会永久存在。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SharedData = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  return {
    coupons: [
      { id: 'C10', name: '满 100 减 10', type: 'threshold', threshold: 10000, off: 1000, stackGroup: 'shop' },
      { id: 'C30', name: '满 300 减 30', type: 'threshold', threshold: 30000, off: 3000, stackGroup: 'shop' },
      { id: 'P5',  name: '全场 95 折（上限 20）', type: 'percent', threshold: 0, rate: 5, cap: 2000, stackGroup: 'member' },
      { id: 'F8',  name: '免运费', type: 'shipping', off: 800, stackGroup: 'logistics' },
      { id: 'NEW', name: '新人 50 减 5', type: 'threshold', threshold: 5000, off: 500, stackGroup: 'shop' },
    ],
    orders: [
      { key: 'A', subtotalCents: 12800, shippingCents: 800, points: 600 },
      { key: 'B', subtotalCents: 99900, shippingCents: 0, points: 9000 },
      { key: 'C', subtotalCents: 4200, shippingCents: 800, points: 0 },
      { key: 'D', subtotalCents: 30100, shippingCents: 800, points: 2100 },
    ],
  };
}));
