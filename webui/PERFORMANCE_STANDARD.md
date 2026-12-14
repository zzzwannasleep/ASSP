# WebUI 性能与视觉合成标准（Performance & Compositing Standard）

本文档定义 `ASSP/webui` 全部 11 款 WebUI 预设及后续美化主题、页面插件必须遵守的**运行时性能、GPU 合成层安全与交互响应硬性指标**，并配套自动化验收脚本 `shared/tools/perf-audit.mjs` 作为 CI 与本地发版前门禁。

---

## 1. 为什么制定本标准

WebUI 面向追番海报墙、多面板设置页、高频弹窗编辑等典型交互场景。历史版本中反复出现三类严重影响体感的问题，单靠 `vue-tsc` 和单元测试无法捕获：

1. **滚动掉帧与 GPU 带宽打爆**：在海报墙中给每张卡片的角标、评分条、操作坞挂 `backdrop-filter: blur(...)`，20+ 张卡片会瞬间产生 60+ 块实时回读合成层，滚动与缩放时帧率骤降。
2. **点击卡片弹窗卡顿**：编辑弹窗内将子对话框（如过滤规则、封面选择、匹配预览等）全量预挂载，导致点击卡片瞬间出现 `124–141ms RecalcStyle`、`36–42ms Layout`、`231–278ms` 双帧延迟，手感明显发粘。
3. **嵌套 `backdrop-filter` 合成撕裂与侧栏黑边**：
   - 祖先与子孙同时声明 `backdrop-filter` 会破坏 Chromium 合成器 backdrop root，造成模糊失效、闪烁或色块错乱；
   - 左侧固定磨砂侧栏的高斯模糊采样外扩半径约为 `3σ`（即 `3 × blurPx`），若该溢出范围越过侧栏与右侧内容区之间的缝隙，侵入展开的 `<v-select>` 下拉菜单或手风琴面板，会在侧栏右边缘形成明显的**合成黑边/暗缝**。

本标准将上述经验固化为可量化、可自动化回归验证的工程红线。

---

## 2. 五大硬性指标与阈值表

验收统一在桌面视口 **`1440×900`**、强制 `prefers-reduced-motion: no-preference` 下，覆盖 **`dark` 与 `light` 双模式**。

### 预设分级说明
- **通用硬闸（Universal）**：适用于全部 11 款预设，违反即失败（退出码 `1`）。
- **严苛现代档（Strict Tier，当前包含 `acg`）**：对单卡 DOM 复杂度与卡片点击首帧延迟执行更严格上限；历史旧款预设在相应项仅输出参考指标或预警，避免误伤未重构旧款。

| 维度 | 检测路由 / 场景 | 指标项 | 硬性阈值（Fail） | 预警 / 备注 | 适用级别 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **一、Backdrop-Filter 预算与零嵌套** | `/subscriptions` | 活跃 `backdrop-filter !== 'none'` 元素数 | `<= 10` | 防止单卡模糊爆炸 | 通用硬闸 |
| | `/dashboard` | 活跃 `backdrop-filter !== 'none'` 元素数 | `<= 10` | 仅外层 Chrome 使用 | 通用硬闸 |
| | `/settings/download` | 活跃 `backdrop-filter !== 'none'` 元素数 | `<= 6` | 表单页以轻盈稳定为主 | 通用硬闸 |
| | 全部上述路由 | 嵌套 `backdrop-filter` 对数（子孙与祖先均含模糊） | **`=== 0`** | 严禁任何层级嵌套模糊 | 通用硬闸 |
| **二、侧栏合成安全边距（防黑边）** | `/settings/download` | `.v-expansion-panel` / `.v-alert` 的 `backdrop-filter` | **`=== 'none'`** | 手风琴与提示条禁用模糊 | 通用硬闸 |
| | `/settings/download` | 展开首个 `<v-select>` 后 `.v-menu .v-overlay__content *` 模糊 | **`=== 'none'`** | 浮层菜单禁用模糊 | 通用硬闸 |
| | `/settings/download` | 左侧模糊 `.v-navigation-drawer` 采样外扩半径 | **`3 × blurPx < (select.left - drawer.right)`** | 未开菜单时要求 `blurPx <= 12` | 通用硬闸 |
| | `/settings/download` | 左侧模糊 `.v-navigation-drawer` 合成隔离 | `isolation: isolate` 或 `contain !== 'none'` | 阻断 backdrop 跨层污染 | 通用硬闸 |
| **三、DOM 复杂度与对比度** | `/subscriptions` | 单张订阅卡平均子孙 DOM 节点数 | `<= 28`（`acg`） | `acg` `> 24` 预警；旧款 `> 65` 预警；建议配合 `content-visibility: auto` | 严苛档硬闸 / 旧款预警 |
| | `/subscriptions`（浅色） | 卡片操作按钮 `.act-btn` 文字与合成背景对比度 | 禁止白字配浅底 & 对比度 `>= 3.0` | 防止浅色模式按钮隐身 | 通用硬闸 |
| **四、动画与过渡反模式** | 全路由 | 运行中的无限循环动画涉及布局/重绘属性（`box-shadow`、`width`、`height`、`padding`、`margin`、`top`、`left`、`background-position`） | **`=== 0`** | 仅允许 `transform` / `opacity` | 通用硬闸 |
| | `/subscriptions` | 卡片及 `.veil` 有效过渡（`duration > 0`）含 `padding*` / `height` / `width` / `margin*` / `all` | **`=== 0`** | 杜绝悬停触发布局抖动 | 通用硬闸 |
| **五、实测滚动与点击延迟红线** | `/subscriptions`（12 步滚动） | `deltaLayoutCount` | **`<= 4`** | 滚动期间零布局抖动 | 通用硬闸 |
| | `/subscriptions`（12 步滚动） | `deltaRecalcStyleDuration` / `deltaLayoutDuration` | `<= 35ms` / `<= 25ms` | 通过 CDP `Performance.getMetrics` 采集 | 通用硬闸 |
| | `/subscriptions`（12 步滚动） | `avgFrameMs`（同步打印 `p95` / `max`） | `<= 34ms` | 适配无头 CI 波动同时拦截卡顿回归 | 通用硬闸 |
| | `/subscriptions` → `/settings/download` | `<keep-alive>` 离屏订阅页滚动监听误触发 DOM 读取次数 | **`=== 0`** | 拦截未卸载 `window.scroll` 泄漏 | 通用硬闸 |
| | `/subscriptions` → 编辑弹窗 | 弹窗卡片 `.v-dialog .v-overlay__content > .v-card` 模糊 | **`=== 'none'`** | 弹窗主体禁挂实时模糊 | 通用硬闸 |
| | `/subscriptions` → 编辑弹窗 | `deltaRecalcStyle` / `deltaLayout` / `tRaf1` / `tRaf2` | `<= 45ms` / `<= 28ms` / `<= 80ms` / `<= 140ms` | 优化前基线：`124–141ms` / `36–42ms` / `131ms` / `231–278ms` | 严苛档硬闸（全款上报） |

---

## 3. 研发规范清单（Do / Don't）

开发新预设、美化主题或功能页面时，请直接对照下表执行：

### 毛玻璃与视觉合成
- **DO**：将 `backdrop-filter` 严格限定在**静态外层 Chrome**（顶栏、固定侧栏、底部导航坞、悬浮控制条），且整页同时活跃数控制在预算内。
- **DO**：给带 `backdrop-filter` 的侧栏同时添加 `isolation: isolate` 或 `contain: layout style paint`，并控制模糊半径满足 `3 × blurPx < gap`。
- **DO**：在可滚动的海报卡、表格行、展开面板、下拉菜单与弹窗中，用**精心调校的半透明实色背景 + 细描边 + 顶部高光线**替代 `backdrop-filter`，视觉通透且帧率稳定。
- **DON'T**：禁止在 `v-for` 重复项（卡片、角标、悬停操作坞）上使用 `backdrop-filter`。
- **DON'T**：禁止嵌套 `backdrop-filter`（例如模糊壳内再放模糊卡片，或模糊弹窗内再放模糊下拉菜单）。

### DOM、组件挂载与 `<keep-alive>` 生命周期
- **DO**：弹窗内部嵌套的子弹窗、次级面板、重量级标签页一律使用 **`v-if` 懒挂载**，只在真正打开时实例化。
- **DO**：长列表海报墙卡片保持轻量化 DOM 结构（平均 `<= 24` 节点），可对离屏区块使用 `content-visibility: auto` 配合合理的 `contain-intrinsic-size` 降低首屏与滚动重排成本。
- **DO**：位于 `<keep-alive>` 内的页面（如 `SubsView.vue`）注册全局 `window` 事件（`scroll` / `resize` / `keydown`）时，**必须同时在 `onActivated` 绑定、在 `onDeactivated` 解绑**（并在 `onBeforeUnmount` 兜底解绑）。
- **DON'T**：禁止仅在 `onMounted` 绑定 `window.addEventListener('scroll', ...)` 而不处理 `onDeactivated`，否则切到设置页滚动仍会反复读取离屏 DOM 的 `getBoundingClientRect()`。

### 动效与过渡
- **DO**：所有悬停位移、缩放、渐显统一使用 GPU 合成属性 `transform` 与 `opacity`，并用精准属性名声明 `transition`（如 `transition: transform 220ms var(--m-ease), opacity 220ms var(--m-ease)`）。
- **DO**：浅色模式下核对海报浮层内所有白色图标/文字是否落在深色底衬（对比度 `>= 3.0`）上。
- **DON'T**：禁止写 `transition: all ...`，禁止对 `padding*`、`height`、`width`、`margin*` 做 hover 过渡。
- **DON'T**：禁止编写无限循环（`infinite`）且动画 `box-shadow`、`background-position` 或尺寸/定位属性的 `@keyframes`。

---

## 4. 如何运行自动化验收

> 性能、悬停与移动端三套浏览器审计均针对 **`dist/<preset>` 演示产物**（内置 mock 数据，免后端登录）执行，修改源码后请先构建演示产物。

### 4.1 单独运行性能与合成验收

```bash
# 1. 构建演示产物（单款快速验证）
pnpm run build:all -- --demo --only acg

# 2. 跑单款性能验收（dark + light 双模式）
node shared/tools/perf-audit.mjs acg

# 3. 输出机器可读 JSON 报告（便于 CI 归档或对比前后基准）
node shared/tools/perf-audit.mjs acg --json

# 4. 跑全部 11 款预设性能验收
pnpm run build:all -- --demo
pnpm run test:perf
```

> 说明：若运行环境未安装 Chrome / Edge，可通过 `CHROME_PATH` 指定可执行文件路径；未检测到浏览器时脚本会打印跳过提示并以退出码 `0` 安全退出。`perf-audit.mjs` 默认启用 GPU 合成以真实评估 `backdrop-filter` 与滚动帧率（无 GPU 的纯无头 CI 环境可设置 `PERF_DISABLE_GPU=1` 回退软件光栅化）。

### 4.2 联合回归验收流程（发版 / 大改动必跑）

完成样式、主题或交互改动后，建议按以下顺序执行全套校验，全部退出码为 `0` 方可合入：

```bash
# 1. 类型检查与单元测试
pnpm run typecheck
pnpm run test

# 2. 构建演示产物（调试单款可追加 --only acg）
pnpm run build:all -- --demo

# 3. 性能与合成硬闸验收（端口 4178 / CDP 9278）
pnpm run test:perf

# 4. 悬停抬起圆角阴影审计（端口 4176 / CDP 9276）
pnpm run test:lift

# 5. 移动端多宽度版式与触控目标审计（端口 4173 / CDP 9273）
pnpm run test:mobile
```

单款联跑示例（仅验收 `acg`）：

```bash
pnpm run build:all -- --demo --only acg
node shared/tools/perf-audit.mjs acg
node shared/tools/lift-audit.mjs acg
node shared/tools/mobile-audit.mjs acg 390
```
