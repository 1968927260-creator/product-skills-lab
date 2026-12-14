/**
 * 埋点 SDK（零依赖，可在浏览器 / node 里用）。
 *
 * 设计目标只有三个，按优先级：
 * 1. **绝不能拖垮业务**：所有对外方法 try/catch，队列满了丢最老的，传输失败静默；
 * 2. **绝不能丢尾部**：页面关闭/隐藏时用 sendBeacon 或 keepalive 再发一次；
 * 3. **口径可对账**：session_id + 事件名 + 属性三件套，服务端能算出"独立会话数"。
 *
 * 传输层是注入的（transport），所以能在 node 里测，不需要真网络。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Tracker = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_QUEUE = 200;          // 内存里最多留 200 条，超出丢最老（宁可丢数据，不许 OOM）

  function randomId(prefix) {
    return (prefix || '') + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  /**
   * @param {object} opts
   * @param {string} opts.endpoint            上报地址
   * @param {function} opts.transport         传输实现：(body, urgent) => Promise|void
   * @param {object} [opts.storage]           会话存储（浏览器传 sessionStorage，测试传 Map 包装）
   * @param {string} [opts.source]            端标识 web/minitool/miniprogram
   * @param {number} [opts.maxBatch=20]
   * @param {number} [opts.interval=2000]
   * @param {function} [opts.now]
   * @param {function} [opts.onError]         上报失败回调（默认静默）
   */
  function createTracker(opts) {
    opts = opts || {};
    var endpoint = opts.endpoint || '/track';
    var maxBatch = opts.maxBatch || 20;
    var interval = opts.interval || 2000;
    var now = opts.now || function () { return Date.now(); };
    var onError = opts.onError || function () {};
    var source = opts.source || 'web';
    var storage = opts.storage || null;

    var sessionId = readSession();
    var queue = [];
    var timer = null;
    var stats = { sent: 0, dropped: 0, failed: 0 };

    function readSession() {
      try {
        var sid = storage && storage.getItem('track_sid');
        if (!sid) {
          sid = randomId('s');
          if (storage) storage.setItem('track_sid', sid);
        }
        return sid;
      } catch (e) {
        return randomId('s');        // 隐私模式下 storage 会抛，直接退化成本次会话
      }
    }

    function buildBody(events) {
      return JSON.stringify({ session_id: sessionId, source: source, events: events });
    }

    function flush(urgent) {
      if (!queue.length) return Promise.resolve(0);
      var take = Math.min(maxBatch, queue.length);
      var batch = queue.slice(0, take);
      queue = queue.slice(take);
      if (timer) { clearTimeout(timer); timer = null; }

      var body = buildBody(batch);
      try {
        var p = opts.transport(body, !!urgent);
        if (p && typeof p.then === 'function') {
          return p.then(function () { stats.sent += batch.length; return batch.length; })
            .catch(function (err) { stats.failed += batch.length; onError(err); return 0; });
        }
        stats.sent += batch.length;
        return Promise.resolve(batch.length);
      } catch (err) {
        // 传输本身炸了：把批次放回队头（不丢），但不再重试太多，避免死循环
        queue = batch.concat(queue).slice(-MAX_QUEUE);
        stats.failed += batch.length;
        onError(err);
        return Promise.resolve(0);
      }
    }

    function schedule() {
      if (timer) return;
      timer = setTimeout(function () { timer = null; flush(false); }, interval);
      // node 里 setTimeout 返回对象，unref 让定时器不拖住进程退出（浏览器里返回数字，跳过）
      if (timer && typeof timer.unref === 'function') timer.unref();
    }

    function track(name, props) {
      try {
        if (!name) return;
        queue.push({ name: String(name), props: props || {}, ts: now() });
        if (queue.length > MAX_QUEUE) {
          var overflow = queue.length - MAX_QUEUE;
          queue = queue.slice(overflow);
          stats.dropped += overflow;
        }
        if (queue.length >= maxBatch) flush(false);
        else schedule();
      } catch (e) { /* 埋点永远不许抛 */ }
    }

    return {
      track: track,
      flush: flush,
      sessionId: function () { return sessionId; },
      pending: function () { return queue.length; },
      stats: function () { return Object.assign({}, stats); },
      endpoint: endpoint,
    };
  }

    /** 浏览器一键接入：页面隐藏/卸载时兜底再发一次 */
  function attachLifecycle(tracker, target) {
    target = target || (typeof window !== 'undefined' ? window : null);
    if (!target || !target.addEventListener) return;
    target.addEventListener('pagehide', function () { tracker.flush(true); });
    if (target.document) {
      target.document.addEventListener('visibilitychange', function () {
        if (target.document.visibilityState === 'hidden') tracker.flush(true);
      });
    }
  }

    /** 浏览器默认传输：优先 sendBeacon（urgent），否则 fetch keepalive */
  function browserTransport(endpoint) {
    return function (body, urgent) {
      if (urgent && typeof navigator !== 'undefined' && navigator.sendBeacon) {
        navigator.sendBeacon(endpoint, new Blob([body], { type: 'application/json' }));
        return undefined;
      }
      if (typeof fetch === 'function') {
        return fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: body,
          keepalive: true,
        }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); });
      }
      return undefined;
    };
  }

  return { createTracker: createTracker, attachLifecycle: attachLifecycle, browserTransport: browserTransport, MAX_QUEUE: MAX_QUEUE };
}));
