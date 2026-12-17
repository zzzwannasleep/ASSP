# ASSP — ANI-RSS 4.0 WebUI 插件集

面向 [ani-rss](https://github.com/wushuo894/ani-rss) `4.0.0+` 插件体系的 **独立替代 WebUI 插件（`.jar`）**，每款均完整适配 `ani-rss 4.0` 插件市场并内置 [webplayer](https://github.com/zzzwannasleep/webplayer) 在线播放器（支持 ASS 特效字幕与 HDR）。

> 源自 [ani-rss-themes](https://github.com/zzzwannasleep/ani-rss-themes) 的替代 WebUI 工程，现拆分至本仓库独立维护与发布标准 `.jar` 插件。

## 插件清单（6 款）

| 插件 ID | 展示名称 | Release 产物文件名 | 风格简介 |
| :--- | :--- | :--- | :--- |
| `ani-rss-plugin-webui-acg` | 二次元 WebUI | `ani-rss-plugin-webui-acg.jar` | 悬浮玻璃岛 + 壁纸海报墙，窄屏走底部导航 |
| `ani-rss-plugin-webui-material` | Material Design 3 WebUI | `ani-rss-plugin-webui-material.jar` | M3 导航栏杆 / 底部导航 + 扩展 FAB |
| `ani-rss-plugin-webui-linear` | Linear WebUI | `ani-rss-plugin-webui-linear.jar` | 极深黑画布 + 1px 细线炭灰面板 + 精密列表（源自 `awesome-design-md/linear.app`） |
| `ani-rss-plugin-webui-claude` | Claude WebUI | `ani-rss-plugin-webui-claude.jar` | 奶油纸感浅底 + 暖陶红点缀 + 衬线编辑排版（源自 `awesome-design-md/claude`） |
| `ani-rss-plugin-webui-apple` | Apple WebUI | `ani-rss-plugin-webui-apple.jar` | 画廊极简主义 + 毛玻璃顶栏 + 单一交互蓝（源自 `awesome-design-md/apple`） |
| `ani-rss-plugin-webui-nintendo` | Nintendo 2001 WebUI | `ani-rss-plugin-webui-nintendo.jar` | Y2K 主机金属面板 + 碳黑网点顶栏 + 任天堂红（源自 `awesome-design-md/nintendo-2001`） |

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
