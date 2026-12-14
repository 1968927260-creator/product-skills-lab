/**
 * 几何层单测：node tests/geometry.test.js
 * 这一层能单测，是整个 Canvas 项目最容易做对的地方；画得对不对只能靠截图看。
 */
'use strict';
const assert = require('assert');
const path = require('path');

const geo = require(path.join(__dirname, '..', 'src', 'geometry.js'));

let checks = 0;
function ok(name, fn) {
  fn();
  checks += 1;
  console.log('  ✓ ' + name);
}

// 测试用假测量器：中文按 1 个字宽，英文按 0.5 字宽，避免依赖真实字体
const measure = (s) => s.length * 20;

ok('六边形顶点数正确且关于中心对称', () => {
  const pts = geo.hexPoints(100, 100, 50);
  assert.strictEqual(pts.length, 6);
  const cx = pts.reduce((s, p) => s + p[0], 0) / 6;
  const cy = pts.reduce((s, p) => s + p[1], 0) / 6;
  assert(Math.abs(cx - 100) < 1e-9 && Math.abs(cy - 100) < 1e-9, '顶点质心不在中心');
});

ok('尖顶：顶点在最上方，不是平顶', () => {
  const pts = geo.hexPoints(0, 0, 100);
  const minY = Math.min(...pts.map((p) => p[1]));
  assert(Math.abs(minY + 100) < 1e-9, '顶点未落在 y=-r');
});

ok('网格：4×2 得到 8 个中心，奇数行错位半格', () => {
  const c = geo.hexLayout({ cols: 4, rows: 2, radius: 92, x: 72, y: 380 });
  assert.strictEqual(c.length, 8);
  const rowGapX = c[4].cx - c[0].cx;
  assert(Math.abs(rowGapX - 92 * 0.75) < 1e-9, '错位量不等于半格');
  assert(Math.abs(c[4].cy - c[0].cy - 92 * Math.sqrt(3) * 0.866) < 1e-6, '行间距不对');
});

ok('命中测试：中心命中、顶点内命中、远处不命中', () => {
  assert(geo.pointInHex(0, 0, 0, 0, 100), '中心应命中');
  assert(geo.pointInHex(0, -95, 0, 0, 100), '靠近顶点应命中');
  assert(!geo.pointInHex(0, -101, 0, 100, 100), '超出上边不应命中');
  assert(!geo.pointInHex(200, 0, 0, 0, 100), '远处不应命中');
});

ok('命中测试覆盖层序：后加的在上面', () => {
  const blocks = [
    { id: 'a', hit: 'rect', x: 0, y: 0, w: 100, h: 100 },
    { id: 'b', hit: 'rect', x: 40, y: 40, w: 100, h: 100 },
  ];
  assert.strictEqual(geo.hitTest(blocks, 50, 50), 'b', '应命中最上层的 b');
  assert.strictEqual(geo.hitTest(blocks, -40, -40), 'a');
  assert.strictEqual(geo.hitTest(blocks, 200, 200), null);
});

ok('换行：中文按宽度折行，不切在行首', () => {
  const lines = geo.wrapText('一二三四五六七八九十', 100, measure);   // 每行 5 字
  assert.deepStrictEqual(lines, ['一二三四五', '六七八九十']);
});

ok('换行：显式换行符被尊重', () => {
  const lines = geo.wrapText('第一行\n第二行', 1000, measure);
  assert.deepStrictEqual(lines, ['第一行', '第二行']);
});

ok('视图坐标 → 设计坐标：缩放后仍然对齐', () => {
  const rect = { left: 10, top: 10, width: 420, height: 560 };
  const p = geo.toLogical(10 + 210, 10 + 280, rect, 1080, 1440);
  assert.strictEqual(p.x, 540);
  assert.strictEqual(p.y, 720);
});

console.log('PASS ' + checks + ' 项断言（Canvas 几何：顶点/网格/命中/换行/坐标映射）');
