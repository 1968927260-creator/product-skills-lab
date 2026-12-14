/**
 * 场景模型：块（文字 / 六边形徽章 / 图片占位）+ 操作。
 * 纯数据 + 纯函数，不碰 canvas —— 方便单测，也方便以后换成 SVG/WebGL 渲染。
 */
'use strict';
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Scene = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var seq = 0;

  function nextId(prefix) {
    seq += 1;
    return prefix + '-' + seq;
  }

  function createScene() {
    return {
      w: 1080,
      h: 1440,
      bg: ['#1b1033', '#0d0a17'],
      blocks: [],
    };
  }

  function addText(scene, opts) {
    var b = {
      id: nextId('t'),
      kind: 'text',
      hit: 'rect',
      text: opts.text || '',
      x: opts.x || 540, y: opts.y || 200,
      w: opts.w || 900, h: opts.h || 120,
      size: opts.size || 64,
      weight: opts.weight || 'bold',
      color: opts.color || '#ffffff',
      align: opts.align || 'left',
    };
    scene.blocks.push(b);
    return b;
  }

  function addHex(scene, opts) {
    var b = {
      id: nextId('h'),
      kind: 'hex',
      hit: 'hex',
      label: opts.label || '',
      x: opts.x || 300, y: opts.y || 600,
      r: opts.r || 80,
      color: opts.color || '#f0c040',
    };
    scene.blocks.push(b);
    return b;
  }

  function addImage(scene, opts) {
    var b = {
      id: nextId('i'),
      kind: 'image',
      hit: 'rect',
      src: opts.src || '',
      label: opts.label || '',
      x: opts.x || 540, y: opts.y || 1000,
      w: opts.w || 240, h: opts.h || 240,
    };
    scene.blocks.push(b);
    return b;
  }

  function find(scene, id) {
    for (var i = 0; i < scene.blocks.length; i += 1) {
      if (scene.blocks[i].id === id) return scene.blocks[i];
    }
    return null;
  }

  function moveBy(scene, id, dx, dy) {
    var b = find(scene, id);
    if (!b) return null;
    b.x += dx;
    b.y += dy;
    // 拖出画布就夹在边界内，避免"块丢了"这种用户无法恢复的状态
    var pad = b.hit === 'hex' ? b.r : 0;
    b.x = Math.max(pad, Math.min(scene.w - pad, b.x));
    b.y = Math.max(pad, Math.min(scene.h - pad, b.y));
    return b;
  }

  function bringToFront(scene, id) {
    var i = -1;
    for (var k = 0; k < scene.blocks.length; k += 1) {
      if (scene.blocks[k].id === id) { i = k; break; }
    }
    if (i < 0 || i === scene.blocks.length - 1) return scene;
    var b = scene.blocks.splice(i, 1)[0];
    scene.blocks.push(b);
    return scene;
  }

  function remove(scene, id) {
    scene.blocks = scene.blocks.filter(function (b) { return b.id !== id; });
    return scene;
  }

  /** 序列化：分享/存档用，键排序保证同一场景两次导出字节一致（方便 diff 和做快照测试） */
  function toJSON(scene) {
    return JSON.stringify({
      w: scene.w, h: scene.h, bg: scene.bg,
      blocks: scene.blocks.map(function (b) {
        var o = {};
        Object.keys(b).sort().forEach(function (k) { o[k] = b[k]; });
        return o;
      }),
    });
  }

  return {
    createScene: createScene,
    addText: addText,
    addHex: addHex,
    addImage: addImage,
    find: find,
    moveBy: moveBy,
    bringToFront: bringToFront,
    remove: remove,
    toJSON: toJSON,
  };
}));
