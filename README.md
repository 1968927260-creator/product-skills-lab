# 产品技能练习场

三个**互相独立**的小项目，用来练三样产品侧的手艺。彼此不依赖，也不用一起跑。

| 项目 | 练什么 | 一句话 |
| --- | --- | --- |
| [`01-shared-platform`](01-shared-platform/) | 共享平台 | 一份逻辑一份数据，交付给 Web / 小程序 / 离线包，并用对拍测试证明"三端算出来一样" |
| [`02-canvas`](02-canvas/) | HTML Canvas | 把"算坐标"和"画像素"分成两层；DPR、离屏缓存、导出独立画布 |
| [`03-tracking`](03-tracking/) | 埋点 | 先定漏斗再定事件名；SDK 失败静默、页面隐藏兜底；漏斗口径写成测试 |

## 每个项目的结构都一样

```
<项目>/
  README.md      ← 先读这个：概念 → 坑 → 练习
  src/ core/ sdk/ server/   ← 可运行的最小实现
  tests/         ← node 直接跑，无第三方依赖
```

## 跑测试

```bash
cd 01-shared-platform && node scripts/export-data.js && node scripts/bundle-offline.js \
  && node tests/parity.test.js && node tests/miniprogram-page.test.js
cd ../02-canvas && node tests/geometry.test.js && node tests/scene.test.js
cd ../03-tracking && node tests/sdk.test.js && node tests/funnel.test.js
```

CI 会自动跑上面全部（`.github/workflows/ci.yml`）。

## 长什么样

| 共享平台：一份逻辑，四个订单同源结算 | HTML 画布：1080×1440 导出成品 | 埋点：漏斗一眼看出哪步在漏人 |
| --- | --- | --- |
| ![共享平台](screenshots/01-共享平台.png) | ![Canvas](screenshots/02-canvas-导出图.png) | ![埋点看板](screenshots/03-埋点看板.png) |

三张图都是程序真实跑出来的：前两张是浏览器里跑通的页面，第三张是 `server.js` 灌了演示数据后的漏斗。

## 为什么这三个是一组

它们串起来正好是一条产品链：

1. **共享平台**：一个能力做出来，怎么低成本铺到多个端，而且不许各端跑偏；
2. **HTML 画布**：端铺开了，怎么把结果变成"用户愿意发出去的一张图"；
3. **埋点**：发出去了，怎么知道哪一步在漏人。

顺序也建议按 1 → 2 → 3 看：先解决"一致"，再解决"表达"，最后解决"度量"。

## 环境

- node ≥ 18（只用内置模块，没有 `npm install`）
- 看界面时用任意静态服务：`python3 -m http.server 8801`
- Canvas 有网页冒烟：`index.html?smoke=1` 会把导出尺寸写进 DOM（供无头浏览器断言）
