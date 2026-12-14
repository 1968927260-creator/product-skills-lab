/**
 * 共享内核：会员等级 + 券最优组合。
 *
 * 这个文件是「共享平台」这个技能的全部要点所在：
 * - 只写一份逻辑，三个端（Web / 小程序 / 离线包）都跑它；
 * - 不依赖任何运行时（不用 window、不用 wx、不用 fs），所以能在浏览器、
 *   小程序 mock、node 测试里同时加载；
 * - 输出带 contract_version，谁升级都能被下游发现。
 *
 * 典型踩坑：把「取整」「四舍五入」写成 Math.round 放在各端各自实现，
 * 结果同一个订单在 Web 显示 88.8 元、在小程序显示 88.9 元。所以这里
 * 所有金额一律以「分」为单位存整数，只在展示层除以 100。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();          // node / 小程序（require）
  } else {
    root.SharedCore = factory();         // 浏览器（script 标签）
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CONTRACT_VERSION = '1.0.0';

  // ---------- 等级 ----------
  function levelFor(points) {
    var lv = 0;
    for (var i = 0; i < LEVELS.length; i += 1) {
      if (points >= LEVELS[i].min) lv = LEVELS[i].level;
    }
    return lv;
  }

  function nextLevelGap(points) {
    for (var i = 0; i < LEVELS.length; i += 1) {
      if (points < LEVELS[i].min) {
        return { next: LEVELS[i].level, need: LEVELS[i].min - points, rate: LEVELS[i].rate };
      }
    }
    return null;                                  // 已到顶
  }

  // ---------- 券 ----------
  /** 返回这张券对当前小计的实际抵扣（分），不适用返回 0 */
  function couponValue(coupon, subtotalCents, ctx) {
    if (coupon.type === 'threshold') {
      return subtotalCents >= coupon.threshold ? coupon.off : 0;
    }
    if (coupon.type === 'percent') {
      if (subtotalCents < (coupon.threshold || 0)) return 0;
      var off = Math.floor(subtotalCents * coupon.rate / 100);
      return coupon.cap ? Math.min(off, coupon.cap) : off;
    }
    if (coupon.type === 'shipping') {
      return ctx && ctx.shippingCents ? Math.min(ctx.shippingCents, coupon.off) : 0;
    }
    return 0;
  }

  /** 贪心不可行（券有叠加规则），这里用「逐张枚举两两组合」求最优，规模<=8 时足够 */
  function bestCoupon(subtotalCents, coupons, ctx) {
    var pool = coupons.filter(function (c) {
      return couponValue(c, subtotalCents, ctx) > 0 && (!c.stackGroup || !(ctx && ctx.usedGroups && ctx.usedGroups.indexOf(c.stackGroup) >= 0));
    });
    var best = { ids: [], offCents: 0 };
    function better(candidate) {
      if (candidate.offCents > best.offCents) return true;
      if (candidate.offCents === best.offCents && candidate.ids.length < best.ids.length) return true;  // 同等优惠用更少的券
      return false;
    }
    // 单张
    pool.forEach(function (c) {
      var v = couponValue(c, subtotalCents, ctx);
      if (better({ ids: [c.id], offCents: v })) best = { ids: [c.id], offCents: v };
    });
    // 两张（不同 stackGroup 才能叠；未声明 stackGroup 视为同组 "default"）
    for (var i = 0; i < pool.length; i += 1) {
      for (var j = i + 1; j < pool.length; j += 1) {
        var gi = pool[i].stackGroup || 'default';
        var gj = pool[j].stackGroup || 'default';
        if (gi === gj) continue;
        var vi = couponValue(pool[i], subtotalCents, ctx);
        var vj = couponValue(pool[j], subtotalCents, ctx);
        if (better({ ids: [pool[i].id, pool[j].id], offCents: vi + vj })) {
          best = { ids: [pool[i].id, pool[j].id], offCents: vi + vj };
        }
      }
    }
    return best;
  }

  // ---------- 结算 ----------
  /**
   * 唯一的对外入口。所有端都只调它，不许自己算。
   * @param {{subtotalCents:number, shippingCents?:number, points?:number,
   *         coupons?:array, usedGroups?:string[]}} order
   */
  function settle(order) {
    var subtotal = Math.max(0, Math.round(order.subtotalCents || 0));
    var shipping = Math.max(0, Math.round(order.shippingCents || 0));
    var points = order.points || 0;
    var level = levelFor(points);

    var best = bestCoupon(subtotal, order.coupons || [], {
      shippingCents: shipping,
      usedGroups: order.usedGroups || [],
    });
    var discount = Math.min(best.offCents, subtotal + shipping);
    var payable = subtotal + shipping - discount;

    // 会员折扣只作用于商品，不作用于运费
    var rate = LEVELS.filter(function (l) { return l.level === level; })[0].rate;
    var memberOff = Math.floor(subtotal * (100 - rate) / 100);
    payable = Math.max(0, payable - memberOff);

    return {
      contract_version: CONTRACT_VERSION,
      level: level,
      subtotalCents: subtotal,
      shippingCents: shipping,
      couponIds: best.ids,
      couponOffCents: discount,
      memberOffCents: memberOff,
      payableCents: payable,
      nextGap: nextLevelGap(points),
    };
  }

  var LEVELS = [
    { level: 0, min: 0,    rate: 100, name: '游客' },
    { level: 1, min: 500,  rate: 98,  name: '银卡' },
    { level: 2, min: 2000, rate: 95,  name: '金卡' },
    { level: 3, min: 8000, rate: 90,  name: '黑卡' },
  ];

  return {
    CONTRACT_VERSION: CONTRACT_VERSION,
    LEVELS: LEVELS,
    levelFor: levelFor,
    nextLevelGap: nextLevelGap,
    couponValue: couponValue,
    bestCoupon: bestCoupon,
    settle: settle,
  };
}));
