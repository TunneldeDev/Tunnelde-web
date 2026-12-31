# 开发与部署

[English](operations.md)

## 本地运行和验收

按[首页说明](../README.zh-cn.md)安装并同步后，运行 `pnpm dev`。三个服务只监听本机地址。`pnpm check` 会执行测试、类型检查、静态构建和三站链接校验。构建完成后运行 `pnpm test:browser`。为验证 H.264 播放，Windows 默认使用已安装的 Edge，其他系统默认使用 Chrome。可通过 `PLAYWRIGHT_CHANNEL` 指定 `chrome` 或 `msedge`。

浏览器测试在独立上下文中从磁盘读取三个站点的文件，应用部署用的安全响应头，支持视频分段读取。测试不需要已接入的域名、访问令牌或正在运行的预览服务。

## 更新内容

- 根目录运行 `pnpm sync`，从[桌面端公开发布页](https://github.com/TunneldeDev/Tunnelde/releases)读取稳定版及版本号更高的公测版。两个渠道均校验五种安装包和对应的官方版本地址。没有更新的公测版时，下载页会提示用户。同步失败时保留上次部署。
- 文档来自桌面端发布标签对应的提交及固定版本的 [SDK](https://github.com/TunneldeDev/Tunnelde-plugin-sdk)。缺少中文翻译时，页面注明英文来源。在 `apps/docs` 执行 `node scripts/refresh.mjs --dry-run` 预览 SDK 更新，去掉参数可更新固定版本。
- 插件市场使用[审核过的索引](https://github.com/TunneldeDev/Tunnelde-hub)、对应发布版本的权限清单和文档。索引变动时按[更新说明](../apps/hub/scripts/README.md)操作。
- 检查来源变动，在根目录重新同步并完成两项验收。仅提交版本和校验值等元数据。原始缓存、发布数据、本机路径和凭据不入库。
- 当 GitHub 限流时，可仅向同步进程传入只读 `GITHUB_TOKEN`。浏览器不需要令牌。

## 发布静态文件

| 构建变量             | 计划域名          | 输出目录         | Worker        |
| -------------------- | ----------------- | ---------------- | ------------- |
| `PUBLIC_SITE_ORIGIN` | tunnelde.dev      | `apps/site/dist` | tunnelde-site |
| `PUBLIC_DOCS_ORIGIN` | docs.tunnelde.dev | `apps/docs/dist` | tunnelde-docs |
| `PUBLIC_HUB_ORIGIN`  | hub.tunnelde.dev  | `apps/hub/dist`  | tunnelde-hub  |

1. 参照[环境变量示例](../.env.example)，在构建进程中设置三个 HTTPS 地址。各项检查使用相同变量。默认构建使用本机地址并禁止索引。正式域名构建会生成规范链接、语言链接、站点地图和 robots.txt。
2. 依次运行 `pnpm sync`、`pnpm check`、`pnpm test:browser`。GitHub 的 Website 工作流读取同名仓库变量，打包保存 dev 上验收通过的三个站点，不自动发布或修改 DNS。
3. 域名与托管服务授权后，将每个输出目录完整部署到对应站点。使用 Cloudflare Workers Static Assets 时，各应用目录有独立的 `wrangler.jsonc`。配置默认关闭 workers.dev，未绑定域名。保留 `_headers`、目录首页、404 页面、视频分段响应及尾部斜杠。两个启动脚本使用内容哈希，边缘服务应保留其原始文本。
4. 验证三个站点和 www 别名的 HTTPS 证书。把 www 的请求用 308 单次跳转到固定裸域，保留路径和查询参数。从外部浏览器验证下载页、SDK、插件详情直达链接、视频跳转、字幕和不存在的地址。
5. 桌面端发布后在 dev 重新运行工作流，核对下载渠道和 GitHub Releases。出现问题时一起回退三个站点的构建产物。桌面更新地址及插件安装来源保持原样。

## 媒体资源

横竖版宣传片和 WebVTT 字幕位于 `apps/site/public/media`。横竖版各有独立构图，采用 H.264 和 AAC。母版留在仓库外。如需重新分层首屏图，安装 Pillow 后运行 `python scripts/brand.py 宣传片交付目录`。参见[素材说明](../LICENSES/README.md)。
