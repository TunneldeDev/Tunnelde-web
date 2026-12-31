# Tunnelde Web

[English](README.md) · [Tunnelde 桌面端](https://github.com/TunneldeDev/Tunnelde) · [下载桌面端](https://github.com/TunneldeDev/Tunnelde/releases)

在 [Tunnelde 官网](https://tunnelde.dev/zh-cn/)体验远程工作台，查阅[使用文档](https://docs.tunnelde.dev/zh-cn/)，或浏览[插件市场](https://plugins.tunnelde.dev/zh-cn/)。

| 站点                 | 本地预览                                       | 可以体验的内容                                         |
| -------------------- | ---------------------------------------------- | ------------------------------------------------------ |
| [官网](apps/site)    | [127.0.0.1:4321](http://127.0.0.1:4321/zh-cn/) | 滚动体验 SSH、文件传输和主机监控，或按章节观看宣传片。 |
| [文档](apps/docs)    | [127.0.0.1:4322](http://127.0.0.1:4322/zh-cn/) | 按 `/` 搜索使用指南，切换稳定版、公测版和 SDK 文档。   |
| [插件市场](apps/hub) | [127.0.0.1:4323](http://127.0.0.1:4323/zh-cn/) | 搜索 `@plugin:quick`，查看插件权限、兼容性及主题配色。 |

## 本地预览

使用 Node.js 24 和 pnpm 10.17.1。第一次同步需要连接 GitHub，读取公开发布信息、文档和插件元数据。

```sh
pnpm install --frozen-lockfile
pnpm sync
pnpm build
pnpm preview
```

三个站点均支持桌面端的十种语言。通过语言菜单可切换简体中文、繁体中文、英语、日语、韩语、德语、法语、西班牙语、巴西葡萄牙语和俄语。访问无语言前缀的链接时，优先使用已保存的选择，其次按浏览器语言偏好匹配。正式站点之间共享选择。主题菜单提供 GitHub Dark（默认）、GitHub Light 和跟随系统三种模式。

文档正文、插件指南、版本说明和影片字幕均支持十种语言。翻译页面提供原文入口。安装包来自桌面项目的 GitHub Releases。

开发、同步内容、浏览器验证和接入域名的步骤见[运维指南](docs/operations.zh-cn.md)。

## 许可

网站代码遵循 [GPL-3.0-only](LICENSE)。影片、品牌素材、字体与上游文档的说明见[素材来源与许可](LICENSES/README.md)。
