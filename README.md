# ASSP — ANI-RSS 4.0 WebUI 插件集

面向 [ani-rss](https://github.com/wushuo894/ani-rss) `4.0.0+` 插件体系的 **11 款独立替代 WebUI 插件（`.jar`）**，每款均完整适配 `ani-rss 4.0` 插件市场并内置 [webplayer](https://github.com/zzzwannasleep/webplayer) 在线播放器（支持 ASS 特效字幕与 HDR）。

> 源自 [ani-rss-themes](https://github.com/zzzwannasleep/ani-rss-themes) 的替代 WebUI 工程，现拆分至本仓库独立维护与发布标准 `.jar` 插件。

## 插件清单（11 款）

| 插件 ID | 展示名称 | Release 产物文件名 | 风格简介 |
| :--- | :--- | :--- | :--- |
| `ani-rss-plugin-webui-acg` | 二次元 WebUI | `ani-rss-plugin-webui-acg.jar` | 壁纸打底的海报墙，外壳半透明，窄屏走底部导航 |
| `ani-rss-plugin-webui-liquid-glass` | 液态玻璃 WebUI | `ani-rss-plugin-webui-liquid-glass.jar` | 悬浮玻璃胶囊导航 + 横躺大圆角卡 |
| `ani-rss-plugin-webui-vue` | Vue 文档 WebUI | `ani-rss-plugin-webui-vue.jar` | 左侧分组导航 + 居中正文，靠细线分栏 |
| `ani-rss-plugin-webui-github` | GitHub WebUI | `ani-rss-plugin-webui-github.jar` | Primer 风格：深色顶栏 + tab + 带边框清单 |
| `ani-rss-plugin-webui-material` | Material Design 3 WebUI | `ani-rss-plugin-webui-material.jar` | M3 导航栏杆 / 底部导航 + 扩展 FAB |
| `ani-rss-plugin-webui-win98` | Windows 98 WebUI | `ani-rss-plugin-webui-win98.jar` | 经典窗口、菜单栏、详细信息列表与底部任务栏 |
| `ani-rss-plugin-webui-argon` | Argon WebUI | `ani-rss-plugin-webui-argon.jar` | 毛玻璃顶栏 + 居中正文 + 悬停抬升大圆角卡 |
| `ani-rss-plugin-webui-macintosh` | 经典 Macintosh WebUI | `ani-rss-plugin-webui-macintosh.jar` | 黑白网点桌面 + 苹果菜单栏 + Finder 图标视图 |
| `ani-rss-plugin-webui-synology` | 群晖 DSM WebUI | `ani-rss-plugin-webui-synology.jar` | DSM 7 顶部深色任务栏 + 主菜单 + 套件中心卡片 |
| `ani-rss-plugin-webui-ab` | AutoBangumi WebUI | `ani-rss-plugin-webui-ab.jar` | 浮起三块圆角板 + 一周七列放送日历 |
| `ani-rss-plugin-webui-mp` | MoviePilot WebUI | `ani-rss-plugin-webui-mp.jar` | 260px 侧栏 + 紫渐变半药丸选中态 |

## 4.0 适配亮点

- **内置「设置 → 插件」页面**：支持浏览插件市场、搜索与分类筛选、`下载器` / `WebUI` 类型徽标、WebUI 互斥替换确认弹窗、一键安装/更新/一键更新全部、本地上传 `.jar`、卸载插件与重启服务提醒（重启前自动清理 Service Worker 缓存）。
- **动态下载器插件支持**：对接 `POST /api/downloadTools`，自动识别已安装的外部下载器插件（如 Gopeed）。
- **代理协议类型**：支持 `HTTP` / `SOCKS` 代理协议选择。
- **关于页插件模式**：自动检测 4.0 插件模式，支持一键更新或卸载当前 WebUI 插件并重启恢复默认界面。

## 安装与使用

1. **插件市场一键安装（推荐）**：打开 `ani-rss`（`>= 4.0.0`）的「设置 → 插件」，筛选 `WebUI` 分类，选择其中一款点击安装并重启即可。
2. **手动 / 网页上传安装**：从 [Releases](https://github.com/zzzwannasleep/ASSP/releases/latest) 下载任意一款 `ani-rss-plugin-webui-<id>.jar`，在「设置 → 插件 → 上传插件」中上传，或放入 `{configDir}/plugins/` 目录后重启 `ani-rss`。
3. **恢复默认自带界面**：在「设置 → 插件」或「设置 → 关于」中卸载当前 WebUI 插件并重启即可。

> 十一款共用同一套功能，**同时只需安装一款 WebUI 插件**。

## 插件 JAR 内部结构

```text
ani-rss-plugin-webui-<id>.jar
├── META-INF/
│   ├── MANIFEST.MF
│   └── resources/
│       ├── index.html
│       ├── assets/
│       └── player/          # 内置 webplayer (play.html / src / vendor)
└── plugin.json              # ani-rss 4.0 插件元信息（type: webui, minVersion: 4.0.0）
```

## 本地构建与打包

需要 Node.js `>= 22` 与 `pnpm`（无需 Maven / JDK）：

```bash
# 1. 构建 webplayer（假设与本仓库同级目录）
git clone --depth 1 https://github.com/zzzwannasleep/webplayer.git ../webplayer
cd ../webplayer && npm ci && npm run build

# 2. 构建全部 11 款 WebUI 并打包为 JAR 插件
cd ../ASSP/webui
pnpm install --frozen-lockfile
pnpm test
pnpm run build:all
pnpm run pack:plugins -- --player ../../webplayer/dist
```

打包产物输出至 `webui/dist-plugins/ani-rss-plugin-webui-*.jar`，同时生成 `checksums-jar.txt` 与 `plugins-manifest.json`。

## 许可

[MIT](./LICENSE)
