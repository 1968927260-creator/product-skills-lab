/**
 * 端适配层：三端唯一的差别就在这里。
 * 差别必须被压到「怎么拿到 core + data」这一件事上，绝不允许差在「怎么算」。
 *
 * 这个文件不是给浏览器用的，是给对拍测试用的：它把三种宿主加载方式
 * 各跑一遍，让 tests/parity.test.js 能比较结果。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

/** 宿主 1：Web —— 像浏览器那样，把两个脚本挂到全局对象上 */
function loadAsWeb() {
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.self = sandbox;          // 浏览器里 self === window，这里照实模拟
  vm.createContext(sandbox);
  ['core/rules.js', 'core/data.js'].forEach((rel) => {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, sandbox, { filename: rel });
  });
  return { core: sandbox.SharedCore, data: sandbox.SharedData, host: 'web' };
}

/** 宿主 2：小程序 —— 没有 window，走 CommonJS require，数据从 wx 缓存里读 */
function loadAsMiniProgram() {
  const cache = new Map();
  global.wx = {
    getStorageSync(key) {
      if (!cache.has(key)) {
        cache.set(key, JSON.parse(fs.readFileSync(path.join(ROOT, 'core/data.json'), 'utf8')));
      }
      return cache.get(key);
    },
  };
  const core = require(path.join(ROOT, 'core/rules.js'));
  return { core, data: global.wx.getStorageSync('coupons'), host: 'miniprogram' };
}

/** 宿主 3：离线包 —— 脚本已经被 bundle 内联进一个 HTML，等价于「全局已有」 */
function loadAsOffline(inlinedGlobals) {
  return { core: inlinedGlobals.SharedCore, data: inlinedGlobals.SharedData, host: 'offline' };
}

module.exports = { loadAsWeb, loadAsMiniProgram, loadAsOffline, ROOT };
