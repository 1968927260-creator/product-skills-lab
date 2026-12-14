/**
 * Web 宿主的页面逻辑。
 * 故意写得很薄：取数 → 调 core.settle → 拼字符串。
 * 一旦这里出现任何「业务判断」（比如 if 满减 else 打折），就说明共享内核漏了东西。
 */
'use strict';

function money(cents) {
  return '¥' + (cents / 100).toFixed(2);
}

function renderRows(orders, coupons, core) {
  return orders.map((o) => {
    const r = core.settle({
      subtotalCents: o.subtotalCents,
      shippingCents: o.shippingCents,
      points: o.points,
      coupons,
    });
    return {
      key: o.key,
      subtotal: money(r.subtotalCents),
      coupon: r.couponIds.length ? r.couponIds.join(' + ') : '—',
      couponOff: money(r.couponOffCents),
      level: 'Lv' + r.level,
      memberOff: money(r.memberOffCents),
      payable: money(r.payableCents),
      contract: r.contract_version,
    };
  });
}

if (typeof window !== 'undefined' && window.document) {
  const rows = renderRows(window.SharedData.orders, window.SharedData.coupons, window.SharedCore);
  const tbody = document.getElementById('rows');
  tbody.innerHTML = rows.map((r) => (
    '<tr><td>' + r.key + '</td>' +
    '<td>' + r.subtotal + '</td>' +
    '<td>' + r.coupon + '<br><span class="tag">-' + r.couponOff + '</span></td>' +
    '<td>' + r.level + '<br><span class="tag">-' + r.memberOff + '</span></td>' +
    '<td class="pay">' + r.payable + '</td>' +
    '<td class="tag">' + r.contract + '</td></tr>'
  )).join('');
}

if (typeof module === 'object' && module.exports) {
  module.exports = { renderRows, money };
}
