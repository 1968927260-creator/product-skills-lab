# 03 · 埋点

**一句话**：埋点是"先定要回答什么问题，再定事件名，最后才写 SDK"，顺序反过来就会埋出一堆没人用的字段。

```
sdk/track.js        ← 采集端：批量、会话、失败不丢、页面隐藏兜底
server/funnel.js    ← 漏斗算法（纯函数，口径全写成测试）
server/server.js    ← 零依赖服务端：POST /track 落 JSONL、GET /stats 出漏斗
dashboard/index.html← 看板（读 /stats）
tests/              ← SDK 行为测试 + 漏斗口径测试
```

## 一条链路先想清楚，再动手

```
app_open → board_edit → recommend_click → apply_comp → share_card
```

这五个事件名是**先确定**的（不是为了埋点而埋点），每个都对应一个产品问题：

| 事件 | 要回答什么 |
| --- | --- |
| `app_open` | 有多少人来、从什么设备来 |
| `board_edit` | 来了会不会真的摆盘（不是打开就走） |
| `recommend_click` | 摆完盘会不会点推荐（核心功能有没有被用） |
| `apply_comp` | 推荐的东西用户信不信（会不会真按它摆） |
| `share_card` | 有没有自发传播 |

## 三个"必须"（都在代码里）

1. **必须按会话算，不按条数算**。一个人点 10 次推荐还是一个用户；`session_id` 存 `sessionStorage`，刷新页面不换人，关掉重开才换。
2. **必须能兜住尾部**。页面关闭时普通请求会被取消，所以 `pagehide` 里走 `sendBeacon`（或 `fetch keepalive`）。这条不做，最后一步的转化率永远是偏低的。
3. **必须失败静默**。埋点 SDK 里所有方法 try/catch；传输失败批次回队列（不丢），但绝不重试到打爆网络。

## 跑起来

```bash
node tests/sdk.test.js        # 9 项：批处理/会话/隐私模式/失败不丢/上限
node tests/funnel.test.js     # 8 项：会话口径/流失/去重/顺序/服务端隔离

PORT=8803 node server/server.js
# 打开 http://127.0.0.1:8803/      看板
# 访问 http://127.0.0.1:8803/demo  灌 40 个会话的演示数据
# 手动上报：
curl -X POST localhost:8803/track -H 'Content-Type: application/json' \
  -d '{"session_id":"s1","events":[{"name":"app_open"},{"name":"recommend_click"}]}'
```

## 这一版踩到的坑

| 坑 | 现象 | 解法 |
| --- | --- | --- |
| 定时器拖住进程 | `node tests/sdk.test.js` 跑完不退出（CI 会卡 120 秒超时） | node 的 `setTimeout` 返回对象，`timer.unref()` 让它不阻塞退出；浏览器返回数字，跳过即可 |
| 服务端事件混进客户端漏斗 | 打开数比点击数还小、转化率 >100% | 服务端埋点单独标 `source: 'server'`，漏斗里整体排除 |
| 乱序上报 | 漏斗第 3 步偶尔算成 0 | 同一会话按 `ts` 重排，`ts` 相同再用到达顺序兜底 |
| 除零 | 空数据时看板显示 `NaN%` | 分母为 0 时直接给 0，测试钉死 |

## 三个练习

1. 加一个「第 2 步耗时中位数」（`recommend_click` 的 ts 减去 `board_edit` 的 ts），要求乱序数据也算对。
2. 给 SDK 加本地持久化队列（刷新不丢未发送事件），并补一条"重复上报要能去重"的测试（提示：事件需要 `event_id`）。
3. 把 `funnel.js` 的口径改成"严格连续"（中间断一步就不算），看哪些断言会挂 —— 体会"口径变了，结论也变"。

## 一条底线

埋点数据是**用来做决定的**，不是用来交差的。先写清楚"看到这个数字我会做什么"，写不清楚就别埋这个字段。
