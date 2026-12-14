# 01 · 共享平台

**一句话**：同一份能力（逻辑 + 数据）交付给多个端，而且"各端算出来必须一样"是可验证的事实，不是口头约定。

```
core/rules.js      ← 唯一真源：结算规则（UMD，浏览器/小程序/node 都能加载）
core/data.js       ← 唯一真源：券池
scripts/export-data.js   → core/data.json（给小程序和离线场景）
hosts/web/         ← Web 宿主（薄页面，只负责画）
hosts/miniprogram/ ← 小程序宿主（mock wx，可搬进真工程）
hosts/offline/     ← 离线包（scripts/bundle-offline.js 打成单文件，零外链）
tests/             ← 对拍：三端同输入 → 同输出
```

## 为什么这么做

多端项目里真正的成本不是"写三份代码"，而是**同一个问题出现三种答案**。典型症状：

- Web 显示应付 ¥88.80，小程序显示 ¥88.90 —— 一个用 `Math.round(subtotal*0.98)`，一个用 `subtotal - floor(subtotal*0.02)`；
- Web 能用「满 300 减 30」，小程序券池里没这张 —— 数据各自维护，漂移了；
- 小程序改了活动规则，Web 忘了改 —— 逻辑散落在页面里。

所以共享平台的三条硬规则：

1. **逻辑只有一份，页面只能是壳**。页面里出现 `if 满减 else 打折` 就说明漏了。
2. **数据只有一份，其他都是导出物**。`data.js` 是真源，`data.json` 由脚本生成，绝不手改。
3. **一致性靠测试，不靠 code review**。`tests/parity.test.js` 把三种加载方式各跑一遍逐字段比。

## 跑起来

```bash
node scripts/export-data.js        # 单一数据源 → 多端 JSON
node scripts/bundle-offline.js     # 打离线包（自带「零外链 / 无内联事件」自检）
node tests/parity.test.js          # 三端对拍
node tests/miniprogram-page.test.js

# 看界面
python3 -m http.server 8801 .     # 然后打开 /hosts/web/index.html
open hosts/offline/dist/app.html   # 离线包（可以断网打开）
```

## 这一版踩到的坑（都不是理论，是实际报错）

| 坑 | 现象 | 原因与解法 |
| --- | --- | --- |
| UMD 全局挂错对象 | `web 没加载到内核` | 沙箱里 `self !== window`，UMD 取 `self` 就挂到了别的对象上。真实浏览器 `self === window`，测试里要照实模拟 |
| 跨 realm 比较失败 | `Values have same structure but are not reference-equal` | `vm` 里造的对象原型不同，`deepStrictEqual` 判不等。改用规范化 JSON 比对（等同"跨端 JSON 传输后比"） |
| 取整方向 | 期望 3266，实际 3267 | 「先算减免再向下取整」和「先乘折扣率再取整」差 1 分。规则写进注释，测试钉住 |
| 券能重复叠 | 满减券叠了两张 | 用 `stackGroup` 做互斥组，未声明视为同组；`usedGroups` 表示已消耗 |

## 把技能练到位的四个练习

1. 加一个「阶梯满减」券类型，要求三端仍然一致（改 `core` + 加断言，不要碰页面）。
2. 把 `data.json` 改成从后端接口拉，但**内核不许动** —— 体会"数据源可换、口径不换"。
3. 故意在 `hosts/web/app.js` 里写一段自己的折扣计算，跑对拍，看它怎么被逮住。
4. 给 `settle()` 加一个字段，跑对拍 —— 契约测试会先失败，这就是"契约先行"的意义。

> 顺序建议：先看 `tests/parity.test.js`（它定义了"什么叫做对了"），再回头看 `core/rules.js`。
