/**
 * 漏斗计算：纯函数，输入事件数组，输出每一步的会话数与转化率。
 *
 * 为什么单独抽出来：埋点最容易被质疑的就是"你这个数怎么算的"。
 * 把算法写成纯函数 + 单测，任何口径争议都能用测试当场回答。
 *
 * 口径约定（写死在这里，别在报表里各说各话）：
 * - 以 **session_id** 为单位，不以事件条数为单位（避免一个人点 10 次算 10 个人）；
 * - 某会话"到达第 N 步"= 它在这条链路里出现过第 N 步的事件，且此步发生在到达第 N-1 步之后；
 * - 没有 session_id 的事件（比如服务端埋点）用 `server:<seq>` 单独成会话，不参与客户端漏斗。
 */
'use strict';

function funnel(events, steps) {
  var bySession = {};
  events.forEach(function (e, i) {
    var sid = e.session_id || ('server:' + i);
    if (!bySession[sid]) bySession[sid] = [];
    bySession[sid].push({ name: e.name, ts: e.ts || 0, order: i, source: e.source || 'web' });
  });

  var stepNames = steps.map(function (s) { return typeof s === 'string' ? s : s.name; });
  var reachedStep = new Array(stepNames.length).fill(0);
  var total = 0;

  Object.keys(bySession).forEach(function (sid) {
    var list = bySession[sid].slice().sort(function (a, b) { return (a.ts - b.ts) || (a.order - b.order); });
    // 服务端事件不参与客户端漏斗（来源不同，混在一起会虚高）
    if (list.every(function (x) { return x.source === 'server'; })) return;
    total += 1;

    var cursor = 0;                       // 当前已经到达的步数
    for (var i = 0; i < list.length && cursor < stepNames.length; i += 1) {
      if (list[i].name === stepNames[cursor]) reachedStep[cursor] += 1, cursor += 1;
    }
  });

  var rows = stepNames.map(function (name, i) {
    var count = reachedStep[i];
    var prev = i === 0 ? total : reachedStep[i - 1];
    return {
      step: i + 1,
      name: name,
      label: typeof steps[i] === 'string' ? name : (steps[i].label || name),
      sessions: count,
      fromPrev: prev ? count / prev : 0,
      fromStart: total ? count / total : 0,
      dropFromPrev: prev ? (prev - count) / prev : 0,
    };
  });

  return { sessions: total, events: events.length, steps: rows };
}

/** 按事件名计数 + 独立会话数（最基础的一层看板） */
function summary(events) {
  var map = {};
  events.forEach(function (e) {
    var k = e.name;
    if (!map[k]) map[k] = { name: k, count: 0, sessions: {} };
    map[k].count += 1;
    if (e.session_id) map[k].sessions[e.session_id] = 1;
  });
  return Object.keys(map).sort().map(function (k) {
    return { name: k, count: map[k].count, sessions: Object.keys(map[k].sessions).length };
  });
}

module.exports = { funnel: funnel, summary: summary };
