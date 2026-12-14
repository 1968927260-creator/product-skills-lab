/**
 * Canvas 的纯几何层：不碰 DOM、不碰 ctx，所以能在 node 里直接测。
 *
 * 这是 Canvas 项目最重要的一条工程习惯：
 * 「算坐标」和「画像素」分开。坐标错了是逻辑 bug（可单测），
 * 画糊了是渲染 bug（看截图）。混在一起就只能靠肉眼。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Geometry = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 尖顶六边形的 6 个顶点（角度 -30° 起步，所以顶在上、底在下） */
  function hexPoints(cx, cy, r) {
    var pts = [];
    for (var i = 0; i < 6; i += 1) {
      var a = Math.PI / 180 * (60 * i - 30);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return pts;
  }

  /** 六边形网格中心点：行错位半格 */
  function hexLayout(o) {
    var cols = o.cols, rows = o.rows, r = o.radius;
    var dx = r * 1.5;
    var dy = r * Math.sqrt(3);
    var centers = [];
    for (var row = 0; row < rows; row += 1) {
      for (var col = 0; col < cols; col += 1) {
        centers.push({
          row: row,
          col: col,
          cx: o.x + r + col * dx + (row % 2 ? dx / 2 : 0),
          cy: o.y + r + row * (dy * (o.rowGap || 0.866)),
        });
      }
    }
    return centers;
  }

  /**
   * 点是否在「尖顶」六边形内。
   *
   * 别用逐边叉积（六个方向容易搞反），也别照抄「平顶」六边形的判定——
   * 平顶的约束是 dx<=r、dy<=r*√3/2；尖顶正好反过来，写错的表现是
   * 「左右两边点不中、上下却点得中」。
   *
   * 尖顶六边形：|x| ≤ r·√3/2，|y| ≤ r，且 |x|/√3 + |y| ≤ r。
   */
  function pointInHex(px, py, cx, cy, r) {
    var ax = Math.abs(px - cx);
    var ay = Math.abs(py - cy);
    if (ax > r * Math.sqrt(3) / 2 || ay > r) return false;
    return ax / Math.sqrt(3) + ay <= r;
  }

  /**
   * 命中测试：从后往前（后画的在上面）。
   * 支持矩形与六边形两种块，返回最上层命中的块 id。
   */
  function hitTest(blocks, px, py) {
    for (var i = blocks.length - 1; i >= 0; i -= 1) {
      var b = blocks[i];
      if (b.hit === 'hex') {
        if (pointInHex(px, py, b.x, b.y, b.r)) return b.id;
      } else {
        var halfW = b.w / 2;
        var halfH = b.h / 2;
        if (px >= b.x - halfW && px <= b.x + halfW && py >= b.y - halfH && py <= b.y + halfH) return b.id;
      }
    }
    return null;
  }

  /**
   * 中文换行：Canvas 没有自动换行，必须按 measureText 逐字折。
   * measure 由调用方注入（浏览器传 ctx.measureText，测试里传一个字宽估算），
   * 这样这段逻辑也能在 node 里测。
   */
  function wrapText(text, maxWidth, measure) {
    var lines = [];
    var line = '';
    for (var i = 0; i < text.length; i += 1) {
      var ch = text.charAt(i);
      if (ch === '\n') { lines.push(line); line = ''; continue; }
      var next = line + ch;
      if (measure(next) > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  /** 视图坐标 → 海报逻辑坐标（考虑 CSS 缩放与 DPR） */
  function toLogical(clientX, clientY, rect, designW, designH) {
    return {
      x: (clientX - rect.left) / rect.width * designW,
      y: (clientY - rect.top) / rect.height * designH,
    };
  }

  return { hexPoints, hexLayout, pointInHex, hitTest, wrapText, toLogical };
}));
