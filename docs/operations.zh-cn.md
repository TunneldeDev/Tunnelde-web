# 开发与部署

[English](operations.md)

## 本地运行和验收

按[首页说明](../README.zh-cn.md)安装并同步后，运行 `pnpm dev`。三个服务只监听本机地址。`pnpm check` 会执行测试、类型检查、静态构建和三站链接校验。构建完成后运行 `pnpm test:browser`。为验证 H.264 播放，Windows 默认使用已安装的 Edge，其他系统默认使用 Chrome。可通过 `PLAYWRIGHT_CHANNEL` 指定 `chrome` 或 `msedge`。

浏览器测试在独立上下文中从磁盘读取三个站点的文件，应用部署用的安全响应头，支持视频分段读取。测试不需要已接入的域名、访问令牌或正在运行的预览服务。

## 工作流和脚本的职责

文件名应说明负责的对象和操作。仅做验证的工作流可用 `-checks.yml`。涉及生产流量的工作流用 `-delivery.yml`，并在 Actions 名称中标明发布。重命名时一并检查调用方、运维说明和分支保护要求的作业名称。

[网站发布](../.github/workflows/website-delivery.yml)把同一次运行中验证通过的产物交给发布作业。PR 只执行 `verify`。在上游 `dev` 启用发布后，`configuration` 检查生产配置，`publish` 负责部署、线上验收和失败回滚。仅后两个作业引用 `production` 环境。

- [来源与构建记录](../scripts/delivery.mjs)比对来源并记录经过验证的版本。
- [Cloudflare 发布](../scripts/cloudflare-delivery.mjs)用 `check-build` 离线检查构建结果，用 `check-access` 只读核对线上配置。切换和恢复流量分别由 `publish`、`rollback` 执行。
- [浏览器测试](../scripts/browser.mjs)验证站点行为，禁止在测试中改动生产流量。

## 更新内容

- 根目录运行 `pnpm sync`，从[桌面端公开发布页](https://github.com/TunneldeDev/Tunnelde/releases)读取稳定版及版本号更高的公测版。两个渠道均校验五种安装包和对应的官方版本地址。没有更新的公测版时，下载页会提示用户。同步失败时保留上次部署。
- 文档来自桌面端发布标签对应的提交及固定版本的 [SDK](https://github.com/TunneldeDev/Tunnelde-plugin-sdk)。英语与简体中文源文档按路径配对。SDK 还提供仅有英文原文的页面。生成译文时保留原有锚点和 API 标识符。在 `apps/docs` 执行 `node scripts/refresh.mjs --dry-run` 预览 SDK 更新，去掉参数可更新固定版本。
- 插件市场使用[审核过的索引](https://github.com/TunneldeDev/Tunnelde-hub)、对应发布版本的权限清单和文档。索引变动时按[更新说明](../apps/hub/scripts/README.md)操作。
- 检查来源变动，在根目录重新同步并完成两项验收。仅提交版本和校验值等元数据。原始缓存、发布数据、本机路径和凭据不入库。
- 当 GitHub 限流时，可仅向同步进程传入只读 `GITHUB_TOKEN`。浏览器不需要令牌。

### 桌面端预览

`pnpm sync` 从稳定版指南对应的同一提交中读取桌面前端，只暂存浏览器模块、样式、翻译、品牌素材和许可说明。构建使用网站锁定的工具链，不执行上游安装脚本，也不导入原生源码或调试器数据。正式版改变前端依赖或接口时，需要一并复核适配代码。

两个 Astro 站点构建前都会通过 `pnpm build:desktop` 生成[预览资源](../packages/desktop/build.mjs)。工作台复用客户端的 React 外壳、xterm、双栏文件管理、监控图表、CodeMirror 与插件市场。快捷命令直接使用官方插件的[四个界面文件](../packages/desktop/quick-commands.mjs)。更新这部分时要复核对应提交和文件摘要。市场数据提供插件说明、配色、文件图标和预览声明。预览不会启动插件入口。

页面滚动到预览附近才加载资源，离开一段时间后释放。沙箱使用独立的不透明来源，只通过专用消息端口接收公开的演示状态。终端回放固定命令，传输、监控历史、编辑器使用示例数据。预览无法调用原生接口、接管键盘、访问父页面或连接服务器。跨域读取仅对 `/desktop/` 下的公开构建资源开放。开发时，主站与插件站各自启动一个临时本机静态服务，仅提供这部分资源。修改预览代码后重启 `pnpm dev`。

发布后可在两个站点的 `/desktop/source.json`、`/desktop/notices.txt` 核对来源和许可。浏览器测试检查实际渲染的终端、文件行、图表联动读数、编辑器和命令面板。上游组件变化需要先通过这些检查才能发布。

### 语言与译文

[语言清单](../packages/ui/languages.mjs)定义十种语言的路由。网址中明确指定的语言优先。未指定语言的入口和错误页依次检查跨站偏好、本站偏好、浏览器语言列表，最后回退到英语。中文明确指定简繁体（`Hans` 或 `Hant`）时优先于地区。切换语言时，若目标页有对应内容，会保留当前页面、查询参数和章节位置。

面向远程运维和开发人员，标题直接说明功能或任务，如“工作台展示”“SFTP 文件传输”。按钮说明点击后的动作，操作指引写明操作对象和结果。沿用客户端的功能名称，涉及连接和转发时区分本机与远程主机。避免口语化邀请、宣传口号和不必要的术语。

简体中文和英文界面原文位于各站点组件和共享界面代码中。调整章节名称时，同步核对目录、无障碍名称和演示字幕。其他语言的界面词条位于 `packages/ui/translations`，各语言字幕位于 `apps/site/public/media`。按原句校订的正文保存在 `apps/docs/translations`，也包括英文插件指南中夹杂的中文段落。校订时保留行内占位符、命令、版本号和专有名称。各语言的搜索索引根据译文生成。

执行 `pnpm sync` 后运行 `pnpm check:translations` 和 `python scripts/translate.py --check`（Python 3.11 及以上）。如有新增文本，在虚拟环境中运行 `python -m pip install --only-binary=:all: --require-hashes -r scripts/translation-requirements.txt` 安装固定版本的依赖，再运行 `pnpm translate`。首次生成会下载并校验约 3 GB 的本地模型。检查改动词条，尤其注意权限和可能修改用户数据的操作说明，构建前重新执行检查。

CI 会恢复增量词条缓存，在临时检出目录中仅翻译缺失文本。仓库内已校订的词条优先。新译文随已验证的站点产物发布，CI 不会回写仓库。如果校验失败，应先核对对应语言和缺失文本再重试。结构校验通过仍需结合上下文判断译文是否准确。

## 发布到 Cloudflare

| 构建变量             | 正式域名             | 静态资源目录      | Worker        |
| -------------------- | -------------------- | ----------------- | ------------- |
| `PUBLIC_SITE_ORIGIN` | tunnelde.dev         | `apps/site/dist`  | tunnelde-site |
| `PUBLIC_DOCS_ORIGIN` | docs.tunnelde.dev    | `apps/docs/dist`  | tunnelde-docs |
| `PUBLIC_HUB_ORIGIN`  | plugins.tunnelde.dev | `apps/hub/dist`   | tunnelde-hub  |
| 308 重定向           | www.tunnelde.dev     | `apps/www/public` | tunnelde-www  |

域名下的 **HTTPS for Tunnelde website, docs and plugins** 单次重定向规则将三个内容站的 HTTP 请求以 308 升级为 HTTPS，保留主机名、路径和查询参数。www 单独使用[静态规则](../apps/www/public/_redirects)，通过 HTTP 或 HTTPS 访问都会直接跳转到启用 HTTPS 的主域名。

### 启用自动发布

1. 将 `dev` 保持为 `TunneldeDev/Tunnelde-web` 的受保护默认分支。网站和工作流改动均需审核，要求 **Static sites and browser checks** 通过。对 Hub 的 `main` 索引执行合并审核，限制来源仓库发布标签的修改权限。
2. 预先绑定上表四个 Worker。关闭 workers.dev、预览地址、HTML 自动改写和 RUM 脚本注入。确认 www 已使用[最初的 308 规则](../apps/www/public/_redirects)。没有自动发布版本标记时，脚本使用这条规则的 SHA-256 作为比较基准。
3. 将 GitHub 的 `production` 环境限于 `dev`，添加环境密钥 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN`。令牌限目标账号的 Workers Scripts Write，需能读取自定义域名、版本和部署记录。无需授予 DNS、区域或路由写权限。无人值守发布时避免设置每次环境运行都要人工批准。
4. 最后设置仓库变量 `WEB_DELIVERY_ENABLED=true`。在 `dev` 手动运行 **Website delivery** 完成首次发布。未启用时推送和 PR 仍执行 CI，定时和外部更新停用。缺少密钥时工作流会发出警告，将发布作业标为跳过。检查配置本身不会创建 GitHub 部署记录。移除密钥前先关闭开关。

添加或轮换令牌后，在 `dev` 手动运行 **Website delivery**。如果来源和线上四个站点都已是最新状态，**Check production configuration** 会读取四个域名绑定、部署记录和生效版本的标记，并与公网快照核对。此时不会构建、上传或切换流量。写权限要等实际发布才能确认。如果来源有变化或站点需要修复，工作流会照常构建和发布。定时检查和上游通知在内容未变时跳过凭据检查。

[Website delivery 工作流](../.github/workflows/website-delivery.yml) 固定使用上表三个 HTTPS 地址。本地构建默认使用本机地址并禁止索引。复现正式构建时先导出[示例](../.env.example)中的变量，再执行 `pnpm sync`、`pnpm check` 和 `pnpm test:browser`。Windows 默认使用 Edge，CI 使用 Chrome。

### 来源通知

推送到 `dev`、在该分支手动运行或收到任一通知时均核对**全部渠道**。定时补偿每 30 分钟一次，安排在 UTC 每小时第 17、47 分钟。若定时任务停用，可重新启用并手动运行同一工作流。受信任的外部转发器可在发布或审核合并后向 `POST /repos/TunneldeDev/Tunnelde-web/dispatches` 发送以下任一请求体。

| 请求体                             | 来源                                                            |
| ---------------------------------- | --------------------------------------------------------------- |
| `{"event_type":"desktop-release"}` | `TunneldeDev/Tunnelde` 公开稳定版或更新的 Beta                  |
| `{"event_type":"sdk-release"}`     | `TunneldeDev/Tunnelde-plugin-sdk` 最新稳定版                    |
| `{"event_type":"hub-registry"}`    | `TunneldeDev/Tunnelde-hub` 的 `main` 上已审核的 `registry.json` |

省略载荷可兼容延迟通知。需要精确约束时，在 `client_payload` 中提供上表对应的 `source_repo`、`source_sha`（解析后的提交，40 位小写十六进制），仅发布事件还需提供 `tag`。可选 `source_digest` 为索引原文的 SHA-256，或用 [digest](../apps/docs/scripts/sources.mjs) 计算的所选 Markdown 的 SHA-256，均为小写十六进制。断言过期或不一致会终止本次运行。载荷不能指定检出的代码、下载地址或 Worker。

转发器需要网站仓库的事件触发权限（仅该仓库的 Contents 写权限）。将它置于上游工作流之外。定时补偿无需转发器。网站作业使用默认只读 `GITHUB_TOKEN`，不提交 pin，也不写入来源仓库。

### 校验与恢复

- 工作流将网站提交、公开发布数据、标签对应提交和索引摘要与 `https://tunnelde.dev/web-delivery.json` 比较。输入无变化时，还会核对文档站和插件市场同一路径下的站点标识和快照摘要，并验证 www 跳转能保留路径和查询参数。四个域名均通过核验才跳过构建。分站标记缺失或过期时会触发修复。首次发布时主站标记应返回 404。保持这些文件公开可读，并排除固定缓存规则。
- 每次构建（包括 PR 检查）都先在一次性检出目录刷新并验证 SDK 和 Hub 候选 pin，核验文档、插件 ZIP 元数据、清单和说明文件。随后 `pnpm sync` 解析当前桌面端发布版本并复核候选 pin。Git 里的 pin 保留为本地基准。PR 无权访问生产环境，其产物不能用于发布。
- 稳定版和当前 Beta 必须具备五种安装包及各自的 SHA-256。首次收录时缺少文件或摘要的历史版本只展示发布记录和 GitHub 版本页，补齐后才提供直链。已验证的安装包退出近期列表、插件下架后，线上快照仍保留对应的公开版本和摘要。重新出现时拒绝改包或降级。稳定版发布后，旧 Beta 退出当前渠道。没有更新的 Beta 时，下载页与版本记录页展示近期历史中版本号最高、安装包和摘要完整的公开 Beta，标记为历史版本并提供稳定版链接。此展示逻辑不影响文档版本或更新检测。
- CI 将验收过的站点、Worker 文件和对应发布 JSON 一起归档七天。检查正式站点地图域名，统计每个 Worker 的文件数并限制单文件为 25 MiB。单站超过 20,000 个文件需确认付费套餐容量，上限检查为 100,000 个。生产只接受本次运行中通过校验的 `dev` 产物，发布前验证归档 SHA-256 和分支最新提交。
- 发布脚本核实已有绑定，并根据线上主站版本标记验证上次发布快照。先在作业摘要中记录部署 ID、版本 ID 和流量比例，再用 Wrangler `versions upload` 上传。规则变化或跳转错误时更新 www。主站已是目标版本时，只修复不一致的分站。通过 Workers 部署 API 切换流量，最后切换主站。脚本不会创建域名或发布触发器配置。
- 上一版校验过的归档仍在保留期时，发布流程会在浏览器验收前补齐上一版带哈希的 Astro 和桌面资源。Actions 只读查询仅接受上游 `dev` 成功的交付，复制前还要核对完整线上快照。页面、配置、入口和已有路径始终采用本次构建，沿用的资源在下次发布时过期。
- 发布后，除版本标记外，还要核对各站首页、功能目录和主题浏览页实际引用的脚本与样式。等待新快照和页面生效后，无凭据运行 `pnpm test:live`，覆盖公网交互、www 跳转、安全响应头、站点地图和视频分段。失败时按相反顺序恢复本次切换的版本。回滚前核对部署 ID，切换响应丢失时核对本次操作的唯一部署标记。若其他部署重新启用了相同版本，脚本保留其流量分配。若运行器中断或其他部署介入，对照作业摘要核对当前 ID，手动恢复受影响的流量分配。使用对应提交和归档中的 `packages/content/releases.json` 重新验收。人工恢复期间关闭自动发布，查明摘要不符的原因后再重试。

## 媒体资源

只有两条 MP4 路径会先运行[视频分段处理程序](../apps/site/film-worker.mjs)。保留构建生成的 `_headers`，其中记录了两版影片各自的字节数。即使静态资源绑定未提供文件长度，Worker 也能按请求范围流式发送视频。重命名影片时同步更新这两条路径。

横竖版宣传片和 WebVTT 字幕位于 `apps/site/public/media`。横竖版各有独立构图，采用 H.264 和 AAC。母版留在仓库外。参见[素材说明](../LICENSES/README.md)。

首屏图标正面来自桌面仓库的 `assets/brand/tunnelde-mark-1024.png`，三站的 `mark.png` 直接复制同目录的 `128x128.png`。更新品牌时，先检出目标桌面版本，再在网站仓库运行 `uv run scripts/brand.py hero --desktop ../Tunnelde`。脚本会同时生成 WebGL 正面贴图 `emblem.webp`，用 Lanczos 把带透明通道的原图缩至 896 × 896，再以质量 92 保存。检查交互和静态两种画面里的双圆点、拱门和弯道是否与软件一致。若改变相机或光纤的位置，把 `.tmp/artwork/paths.txt` 中的六条路径同步到 `apps/site/src/components/Tunnel.astro`。

运行 `uv run scripts/brand.py <model>` 可以重新生成单个模型。首页使用 `laptop`、`folder`、`desktop`、`relay`、`server` 和 `dock`，其中笔记本和服务器还会输出供文档站使用的小图。下载页插图使用 `download`。脚本使用独立的 Python 3.11 和 Blender 环境。中间文件保存在 `.tmp/artwork`，重新生成首屏图后，运行 `node scripts/share-art.mjs` 更新三站共用的链接预览。它使用网站字体和本机浏览器。网站构建直接使用仓库中的 AVIF、WebP、PNG 和 JPEG。
