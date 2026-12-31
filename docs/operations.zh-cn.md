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

## 发布到 Cloudflare

| 构建变量             | 正式域名             | 静态资源目录      | Worker        |
| -------------------- | -------------------- | ----------------- | ------------- |
| `PUBLIC_SITE_ORIGIN` | tunnelde.dev         | `apps/site/dist`  | tunnelde-site |
| `PUBLIC_DOCS_ORIGIN` | docs.tunnelde.dev    | `apps/docs/dist`  | tunnelde-docs |
| `PUBLIC_HUB_ORIGIN`  | plugins.tunnelde.dev | `apps/hub/dist`   | tunnelde-hub  |
| 308 重定向           | www.tunnelde.dev     | `apps/www/public` | tunnelde-www  |

域名下的 **HTTPS for Tunnelde website, docs and plugins** 单次重定向规则将三个内容站的 HTTP 请求以 308 升级为 HTTPS，保留主机名、路径和查询参数。www 单独使用[静态规则](../apps/www/public/_redirects)，通过 HTTP 或 HTTPS 访问都会直接跳转到启用 HTTPS 的主域名。

1. 参照[环境变量示例](../.env.example)，在构建进程中设置三个 HTTPS 地址。各项检查使用相同变量。默认构建使用本机地址并禁止索引。正式域名构建会生成规范链接、语言链接、站点地图和 robots.txt。
2. 依次运行 `pnpm sync`、`pnpm check`、`pnpm test:browser`。GitHub 的 Website 工作流读取同名仓库变量，打包保存 dev 上验收通过的三个站点，不自动发布或修改 DNS。
3. 使用同一提交的源代码和通过验证的正式构建。检查三个 `dist/robots.txt` 中的站点地图域名，用 `wrangler whoami` 确认 Cloudflare 账号，记录各 Worker 当前版本以便回退。配置已绑定四个自定义域名，关闭了 workers.dev 和预览地址。保持 HTML 自动改写和真实用户监测（RUM）脚本注入关闭，让浏览器按现有哈希校验脚本。
4. 用已登录的 Wrangler 4 在仓库根目录执行以下命令。先为各部署命令加上 `--dry-run` 检查打包内容。只有重定向规则发生变化时才需要重新部署 www。

```sh
wrangler deploy --strict -c apps/docs/wrangler.jsonc
wrangler deploy --strict -c apps/hub/wrangler.jsonc
wrangler deploy --strict -c apps/site/wrangler.jsonc
wrangler deploy --strict -c apps/www/wrangler.jsonc
pnpm test:live
```

5. 线上检查使用独立浏览器环境，默认读取 `.env.example` 中的正式域名，构建环境中的同名变量优先。检查覆盖公网交互、保留路径和查询参数的 www 单次跳转、安全响应头、站点地图及实际视频分段。此检查无需 Cloudflare 凭据。若上线失败，将有变动的 Worker 恢复到记录的版本，并用对应的发布数据重新验收。
6. 桌面端发布后在 dev 重新运行工作流，上线前核对下载渠道和 GitHub Releases。桌面更新地址及插件安装来源保持原样。

## 媒体资源

只有两条 MP4 路径会先运行[视频分段处理程序](../apps/site/film-worker.mjs)。保留构建生成的 `_headers`，其中记录了两版影片各自的字节数。即使静态资源绑定未提供文件长度，Worker 也能按请求范围流式发送视频。重命名影片时同步更新这两条路径。

横竖版宣传片和 WebVTT 字幕位于 `apps/site/public/media`。横竖版各有独立构图，采用 H.264 和 AAC。母版留在仓库外。如需重新分层首屏图，安装 Pillow 后运行 `python scripts/brand.py 宣传片交付目录`。参见[素材说明](../LICENSES/README.md)。
