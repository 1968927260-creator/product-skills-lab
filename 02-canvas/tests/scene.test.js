/**
 * 场景模型测试：node tests/scene.test.js
 * 重点测「用户点了但界面上没变化」这类不可逆状态：块被拖出画布、层序没更新、删不掉。
 */
'use strict';
const assert = require('assert');
const path = require('path');

const S = require(path.join(__dirname, '..', 'src', 'scene.js'));

let checks = 0;
function ok(name, fn) {
  fn();
  checks += 1;
  console.log('  ✓ ' + name);
}

ok('新建场景是 3:4 且空', () => {
  const s = S.createScene();
  assert.strictEqual(s.w / s.h, 0.75);
  assert.strictEqual(s.blocks.length, 0);
});

ok('拖出画布会被夹在边界内（不会丢块）', () => {
  const s = S.createScene();
  const b = S.addHex(s, { x: 100, y: 100, r: 50, label: 'A' });
  S.moveBy(s, b.id, -500, -500);
  assert.strictEqual(b.x, 50, '左边界夹取失败');
  assert.strictEqual(b.y, 50, '上边界夹取失败');
  S.moveBy(s, b.id, 2000, 2000);
  assert.strictEqual(b.x, s.w - 50);
  assert.strictEqual(b.y, s.h - 50);
});

ok('置顶会改变绘制顺序（命中优先级跟着变）', () => {
  const s = S.createScene();
  const a = S.addText(s, { text: 'A', x: 0, y: 0 });
  const b = S.addText(s, { text: 'B', x: 0, y: 0 });
  assert.strictEqual(s.blocks[s.blocks.length - 1].id, b.id);
  S.bringToFront(s, a.id);
  assert.strictEqual(s.blocks[s.blocks.length - 1].id, a.id);
});

ok('重复置顶不会打乱顺序（幂等）', () => {
  const s = S.createScene();
  const a = S.addText(s, { text: 'A' });
  const b = S.addText(s, { text: 'B' });
  S.bringToFront(s, b.id);
  const order1 = s.blocks.map((x) => x.id).join(',');
  S.bringToFront(s, b.id);
  assert.strictEqual(s.blocks.map((x) => x.id).join(','), order1);
});

ok('删除只删目标块', () => {
  const s = S.createScene();
  const a = S.addText(s, { text: 'A' });
  const b = S.addHex(s, { label: 'B' });
  S.remove(s, a.id);
  assert.strictEqual(s.blocks.length, 1);
  assert.strictEqual(s.blocks[0].id, b.id);
});

ok('序列化稳定：同一场景两次导出字节一致', () => {
  const s1 = S.createScene();
  S.addText(s1, { text: 'A', x: 1, y: 2 });
  S.addHex(s1, { label: 'H', x: 3, y: 4 });
  const s2 = S.createScene();
  S.addText(s2, { text: 'A', x: 1, y: 2 });
  S.addHex(s2, { label: 'H', x: 3, y: 4 });
  // id 是自增的，比较时去掉，只比几何与文本
  const strip = (j) => JSON.parse(j).blocks.map((b) => JSON.stringify(Object.assign({}, b, { id: null })));
  assert.deepStrictEqual(strip(S.toJSON(s1)), strip(S.toJSON(s2)));
});

console.log('PASS ' + checks + ' 项断言（场景模型：边界/层序/幂等/稳定序列化）');
