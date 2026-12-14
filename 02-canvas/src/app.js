/**
 * Canvas 渲染层：把场景画成像素。
 *
 * 这里有 Canvas 项目几乎必踩的四个坑，全部在代码里标出来了：
 * ① DPR：画布像素尺寸 = CSS 尺寸 × devicePixelRatio，再 ctx.scale(dpr, dpr)；
 * ② 变换叠加：每次 resize 前要 resetTransform，否则缩放会累积；
 * ③ 离屏缓存：静态背景画一次到离屏 canvas，拖动时只重绘变化层；
 * ④ 导出：导出画布与显示画布分离，导出用设计尺寸（1080×1440），避免截图糊。
 */
'use strict';

var W = 1080;            // 设计尺寸：导出就是这个尺寸
var H = 1440;
var scene, geo, S, canvas, ctx, dpr, dragging = null, dirty = true, bgCache = null;

function init(SceneMod, GeometryMod) {
  S = SceneMod;
  geo = GeometryMod;
  scene = S.createScene();
  S.addText(scene, { text: '产品技能 · Canvas', x: 72, y: 150, size: 84, w: 900, h: 140, align: 'left' });
  S.addText(scene, { text: '拖动六边形徽章，看看命中测试怎么写', x: 72, y: 250, size: 34, color: '#b9b2cf', weight: 'normal' });
  var centers = geo.hexLayout({ cols: 4, rows: 2, radius: 92, x: 96, y: 380 });
  ['DPR', '命中', '缓存', '导出', '换行', '层序', '坐标', '边界'].forEach(function (label, i) {
    S.addHex(scene, { label: label, x: centers[i].cx, y: centers[i].cy, r: 92 });
  });
  S.addText(scene, { text: '· 画布像素 = CSS 尺寸 × DPR，再 scale 到设计坐标', x: 72, y: 800, size: 30, color: '#b9b2cf', w: 960, weight: 'normal' });
  S.addText(scene, { text: '· 坐标与命中测试是纯函数，可以单测；画得对不对只能看截图', x: 72, y: 870, size: 30, color: '#b9b2cf', w: 960, weight: 'normal' });
  S.addText(scene, { text: '· 导出走独立画布，跟屏幕多大完全无关', x: 72, y: 940, size: 30, color: '#b9b2cf', w: 960, weight: 'normal' });
  S.addText(scene, { text: '点「导出 PNG」得到 1080×1440 成品图', x: 72, y: 1210, size: 32, color: '#8d86a6', weight: 'normal' });

  canvas = document.getElementById('stage');
  ctx = canvas.getContext('2d');
  bindPointer();
  document.getElementById('export').addEventListener('click', function () { exportPNG(2); });
  document.getElementById('add').addEventListener('click', function () {
    var c = geo.hexLayout({ cols: 5, rows: 3, radius: 70, x: 72, y: 700 });
    var free = c.filter(function (p) { return !geo.hitTest(scene.blocks, p.cx, p.cy); })[0] || c[0];
    S.addHex(scene, { label: '新', x: free.cx, y: free.cy, r: 70 });
    dirty = true;
  });
    resize();
  loop();
}

/** ①+②：尺寸与缩放 */
function resize() {
  var rect = canvas.getBoundingClientRect();
  dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(1, 0, 0, 1, 0, 0);              // ② 先 reset，避免 scale 累积
  ctx.scale(canvas.width / W, canvas.height / H);  // 把设计坐标映射到物理像素
  bgCache = null;                                  // 尺寸变了，缓存作废
  dirty = true;
}

/** ③ 离屏缓存：背景 + 静态装饰画一次，拖动时不再重画 */
function buildBackground() {
  var off = document.createElement('canvas');
  off.width = canvas.width;
  off.height = canvas.height;
  var octx = off.getContext('2d');
  octx.scale(off.width / W, off.height / H);

  var g = octx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, scene.bg[0]);
  g.addColorStop(1, scene.bg[1]);
  octx.fillStyle = g;
  octx.fillRect(0, 0, W, H);

  var glow = octx.createRadialGradient(W * 0.82, 120, 10, W * 0.82, 120, 620);
  glow.addColorStop(0, 'rgba(240,192,64,0.30)');
  glow.addColorStop(1, 'rgba(240,192,64,0)');
  octx.fillStyle = glow;
  octx.fillRect(0, 0, W, H);

  // 网格底纹（证明缓存是真的有用：这里要循环画 60 条线）
  octx.strokeStyle = 'rgba(255,255,255,0.05)';
  octx.lineWidth = 1;
  for (var x = 0; x < W; x += 60) {
    octx.beginPath(); octx.moveTo(x, 0); octx.lineTo(x, H); octx.stroke();
  }
  for (var y = 0; y < H; y += 60) {
    octx.beginPath(); octx.moveTo(0, y); octx.lineTo(W, y); octx.stroke();
  }
  bgCache = off;
}

function drawHex(c, b, active) {
  var pts = geo.hexPoints(b.x, b.y, b.r);
  c.beginPath();
  pts.forEach(function (p, i) { i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); });
  c.closePath();
  c.fillStyle = active ? 'rgba(240,192,64,0.30)' : 'rgba(240,192,64,0.14)';
  c.fill();
  c.strokeStyle = active ? '#f0c040' : 'rgba(240,192,64,0.55)';
  c.lineWidth = active ? 6 : 3;
  c.stroke();

  c.fillStyle = '#f2e6c8';
  c.font = 'bold ' + Math.round(b.r * 0.46) + 'px -apple-system, "PingFang SC", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(b.label, b.x, b.y);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

function drawText(c, b) {
  c.fillStyle = b.color;
  c.font = b.weight + ' ' + b.size + 'px -apple-system, "PingFang SC", sans-serif';
  var lines = geo.wrapText(b.text, b.w, function (s) { return c.measureText(s).width; });
  lines.forEach(function (line, i) {
    c.fillText(line, b.x, b.y + i * (b.size * 1.35));
  });
}

function render() {
  if (!bgCache) buildBackground();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bgCache, 0, 0);
  ctx.scale(canvas.width / W, canvas.height / H);

  scene.blocks.forEach(function (b) {
    if (b.kind === 'hex') drawHex(ctx, b, dragging && dragging.id === b.id);
    else if (b.kind === 'text') drawText(ctx, b);
  });
  dirty = false;
}

function loop() {
  if (dirty) render();                 // 只在脏的时候画
  requestAnimationFrame(loop);
}

function bindPointer() {
  canvas.addEventListener('pointerdown', function (e) {
    var p = geo.toLogical(e.clientX, e.clientY, canvas.getBoundingClientRect(), W, H);
    var id = geo.hitTest(scene.blocks, p.x, p.y);
    if (!id) return;
    S.bringToFront(scene, id);
    var b = S.find(scene, id);
    dragging = { id: id, dx: b.x - p.x, dy: b.y - p.y };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var p = geo.toLogical(e.clientX, e.clientY, canvas.getBoundingClientRect(), W, H);
    var b = S.find(scene, dragging.id);
    if (!b) return;
    b.x = p.x + dragging.dx;
    b.y = p.y + dragging.dy;
    S.moveBy(scene, b.id, 0, 0);        // 借边界夹取（dx=dy=0 只做 clamp）
    dirty = true;
  });

  canvas.addEventListener('pointerup', function () { dragging = null; dirty = true; });
  canvas.addEventListener('pointercancel', function () { dragging = null; dirty = true; });
  window.addEventListener('resize', resize);
}

/**
 * ④ 导出：独立画布 + 设计尺寸 + 倍数，和屏幕上多大无关。
 * 拆成 renderToCanvas（纯产出画布）/ exportPNG（附带下载），
 * 这样无头测试可以直接拿到画布断言尺寸，不会触发浏览器下载。
 */
function renderToCanvas(scale) {
  var out = document.createElement('canvas');
  out.width = W * scale;
  out.height = H * scale;
  var octx = out.getContext('2d');
  octx.scale(scale, scale);

  var g = octx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, scene.bg[0]);
  g.addColorStop(1, scene.bg[1]);
  octx.fillStyle = g;
  octx.fillRect(0, 0, W, H);

  scene.blocks.forEach(function (b) {
    if (b.kind === 'hex') drawHex(octx, b, false);
    else if (b.kind === 'text') drawText(octx, b);
  });

  return out;
}

function exportPNG(scale) {
  var out = renderToCanvas(scale);
  var a = document.createElement('a');
  a.href = out.toDataURL('image/png');
  a.download = 'poster-' + out.width + 'x' + out.height + '.png';
  a.click();
  return out;
}

window.CanvasLab = {
  init: init,
  exportPNG: exportPNG,
  renderToCanvas: renderToCanvas,
  scene: function () { return scene; },
  render: render,
  resize: resize,
  DESIGN: { w: W, h: H },
};
