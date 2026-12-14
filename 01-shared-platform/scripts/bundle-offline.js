/**
 * 离线包构建：把 core + data + 界面塞进一个 .html。
 *
 * 这是「共享平台」最后一环——同一份源码既要能挂在 Web 上、能在小程序里跑，
 * 也要能打成零网络请求的单文件。离线包最容易被违反的规则是：
 * 引用了外部资源、或留了内联事件（平台会拦）。所以构建完必须自检。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'hosts', 'offline', 'dist');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

const rules = read('core/rules.js');
const data = read('core/data.js');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>共享内核 · 离线包</title>
<style>
  body{margin:0;padding:20px;background:#0f1117;color:#e6e8ef;font:14px/1.6 -apple-system,sans-serif}
  h1{font-size:20px;margin:0 0 4px}
  .hint{color:#8b90a3;font-size:12px;margin-bottom:16px}
  .row{display:flex;gap:8px;align-items:center;margin:10px 0}
  input{flex:1;padding:10px;border-radius:10px;border:1px solid #2a2f3d;background:#171a24;color:#e6e8ef}
  .card{background:#161a24;border:1px solid #232838;border-radius:14px;padding:14px;margin-top:14px}
  .k{color:#8b90a3}.v{font-weight:700}
  button{padding:10px 14px;border-radius:10px;border:0;background:#f0c040;color:#1a1408;font-weight:700}
</style>
</head>
<body>
<h1>共享内核 · 离线包</h1>
<div class="hint">没有任何网络请求：core、data、界面全部在这个文件里</div>
<div class="row">
  <input id="sub" type="number" value="12800" aria-label="小计（分）">
  <button id="calc" type="button">结算</button>
</div>
<div id="out" class="card">点「结算」看结果</div>
<script>${rules}</script>
<script>${data}</script>
<script>
(function () {
  var out = document.getElementById('out');
  function money(c) { return '¥' + (c / 100).toFixed(2); }
  function render(order) {
    var r = window.SharedCore.settle(order);
    out.innerHTML = '<div><span class="k">应付</span> <span class="v">' + money(r.payableCents) + '</span></div>' +
      '<div><span class="k">券</span> ' + (r.couponIds.join(' + ') || '未使用') + ' · 抵扣 ' + money(r.couponOffCents) + '</div>' +
      '<div><span class="k">会员</span> Lv' + r.level + ' · 再减 ' + money(r.memberOffCents) + '</div>' +
      '<div><span class="k">契约</span> ' + r.contract_version + '</div>';
  }
  document.getElementById('calc').addEventListener('click', function () {
    var cents = parseInt(document.getElementById('sub').value, 10) || 0;
    render({ subtotalCents: cents, shippingCents: 800, points: 600, coupons: window.SharedData.coupons });
  });
  render({ subtotalCents: 12800, shippingCents: 800, points: 600, coupons: window.SharedData.coupons });
})();
</script>
</body>
</html>
`;

fs.mkdirSync(OUT_DIR, { recursive: true });
const file = path.join(OUT_DIR, 'app.html');
fs.writeFileSync(file, html, 'utf8');

// ---- 自检：离线包必须真的离线、必须没有内联事件 ----
const problems = [];
if (/\bsrc\s*=|\bhref\s*=/.test(html)) problems.push('存在 src/href 引用（可能指向外部资源）');
if (/https?:\/\//.test(html.replace(/https?:\/\/[^\s"']*w3\.org[^\s"']*/g, ''))) problems.push('含 http(s) 链接');
if (/\son[a-z]+\s*=/i.test(html)) problems.push('含行内事件属性（onclick 等）');
if (/<script[^>]+src=/.test(html)) problems.push('含外链 script');

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
if (problems.length) {
  console.error('✗ 离线包自检失败：\n - ' + problems.join('\n - '));
  process.exit(1);
}
console.log('✓ 离线包已生成 hosts/offline/dist/app.html（' + kb + 'KB，零外链、无内联事件）');
