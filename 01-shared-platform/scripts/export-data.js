/**
 * 单一数据源 → 多端格式。
 * data.js 是唯一真源；小程序与某些离线场景要 JSON，所以由脚本导出，
 * 而不是手工维护两份（手工维护必然漂移）。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const data = require(path.join(ROOT, 'core', 'data.js'));
const out = path.join(ROOT, 'core', 'data.json');
fs.writeFileSync(out, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log('已导出 ' + path.relative(ROOT, out) + '：' + data.coupons.length + ' 张券 / ' + data.orders.length + ' 个示例订单');
