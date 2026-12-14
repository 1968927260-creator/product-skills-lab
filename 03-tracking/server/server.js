/**
 * 极简服务端：只用 node 内置 http，不引依赖。
 *   POST /track   收批量事件，追加到 data/events.jsonl
 *   GET  /stats   返回漏斗 + 事件汇总（可选 ?days=N）
 *   GET  /        看板页面
 *
 * 生产上你会换成真正的库（ClickHouse / BigQuery / 自建表），
 * 但"落库 = 追加 JSONL、查询 = 读出来算"这条骨架是一样的。
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { funnel, summary } = require('./funnel.js');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const EVENTS_FILE = path.join(DATA_DIR, 'events.jsonl');
const PORT = Number(process.env.PORT || 8803);

const FUNNEL_STEPS = [
  { name: 'app_open', label: '打开' },
  { name: 'board_edit', label: '摆盘' },
  { name: 'recommend_click', label: '点推荐' },
  { name: 'apply_comp', label: '采纳阵容' },
  { name: 'share_card', label: '生成分享卡' },
];

function ensureStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(EVENTS_FILE)) fs.writeFileSync(EVENTS_FILE, '', 'utf8');
}

/** 追加写：一条一行，坏行跳过而不是整批失败 */
function appendEvents(body, source) {
  const lines = body.events.map((e) => JSON.stringify({
    name: e.name,
    props: e.props || {},
    ts: e.ts || Date.now(),
    session_id: body.session_id || null,
    source: body.source || source || 'web',
    received_at: Date.now(),
  }));
  fs.appendFileSync(EVENTS_FILE, lines.join('\n') + '\n', 'utf8');
  return lines.length;
}

function readEvents(days) {
  ensureStore();
  const raw = fs.readFileSync(EVENTS_FILE, 'utf8');
  const cutoff = days ? Date.now() - days * 86400000 : 0;
  const out = [];
  raw.split('\n').forEach((line) => {
    if (!line.trim()) return;
    try {
      const e = JSON.parse(line);
      if (!cutoff || (e.received_at || 0) >= cutoff) out.push(e);
    } catch (err) {
      // 坏行（比如写到一半断电）跳过：数据管道不该因为一行脏数据整体挂掉
    }
  });
  return out;
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' });
    return res.end();
  }

  if (req.method === 'POST' && url.pathname === '/track') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1024 * 512) req.destroy();          // 512KB 上限，防打爆内存
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        if (!Array.isArray(parsed.events) || !parsed.events.length) return json(res, 400, { ok: false, error: 'empty batch' });
        const n = appendEvents(parsed, 'web');
        json(res, 200, { ok: true, accepted: n });
      } catch (err) {
        json(res, 400, { ok: false, error: err.message });
      }
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/stats') {
    const days = Number(url.searchParams.get('days') || 0);
    const events = readEvents(days);
    return json(res, 200, {
      total: events.length,
      funnel: funnel(events, FUNNEL_STEPS),
      events: summary(events),
    });
  }

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    const file = path.join(ROOT, 'dashboard', 'index.html');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(file, 'utf8'));
  }

  if (req.method === 'GET' && url.pathname === '/demo') {
    // 生成一批演示数据，方便没有真实流量时也能看到漏斗
    ensureStore();
    const steps = FUNNEL_STEPS.map((s) => s.name);
    const sessions = 40;
    let rows = [];
    for (let i = 0; i < sessions; i += 1) {
      const sid = 'demo-' + i;
      const base = Date.now() - i * 60000;
      const depth = i % 7 === 0 ? 1 : (i % 3 === 0 ? 3 : 5);
      for (let k = 0; k < depth; k += 1) {
        rows.push(JSON.stringify({ name: steps[k], props: { demo: true }, ts: base + k * 8000, session_id: sid, source: 'web', received_at: base + k * 8000 }));
      }
    }
    fs.appendFileSync(EVENTS_FILE, rows.join('\n') + '\n', 'utf8');
    return json(res, 200, { ok: true, added: rows.length });
  }

  json(res, 404, { ok: false, error: 'not found' });
});

if (require.main === module) {
  ensureStore();
  server.listen(PORT, () => {
    console.log('埋点服务已启动：http://127.0.0.1:' + PORT + '/   （/track 上报，/stats 看漏斗）');
    console.log('没有真实流量时先访问 /demo 灌一批演示数据');
  });
}

module.exports = { server, appendEvents, readEvents, FUNNEL_STEPS };
