import { quick } from '../../../hub/src/lib/catalog';
import {href, local,type Lang} from '@tunnelde/ui/links';
import {choose,source} from './site';
export const infoRoutes=['community','security','privacy','blog'] as const;
export function info(lang:Lang) {
 const t=choose(lang);
 return {
  community:{
    title:t('参与 Tunnelde','Join the community'),
    intro:t('遇到问题、想开发插件，或是第一次向开源项目贡献代码，从这里开始。','Report an issue, write your first plugin or contribute to the project.'),
    rows:[
      [t('向我们反馈问题','Report a problem'),t('附上系统、版本、复现步骤和经过脱敏的日志。请勿公开密码、密钥或尚未修复的安全漏洞。','Include your OS, version, reproduction steps and redacted logs. Keep credentials and vulnerabilities private.'),source+'/issues/new/choose',t('提交反馈','Open an issue')],
      [t('贡献代码与翻译','Contribute code and translations'),t('桌面应用由 Tauri、Rust 和 TypeScript 构建。阅读贡献指南，了解开发环境和验证流程。','The desktop app uses Tauri, Rust and TypeScript. The contribution guide covers setup and verification.'),source+'/blob/dev/'+t('CONTRIBUTING.zh-cn.md','CONTRIBUTING.md'),t('桌面端贡献指南','Contribution guide')],
      [t('发布你的插件','Publish a plugin'),t('从模板创建独立项目，声明需要的权限，验证发布包并申请收录。','Start from the plugin template, declare permissions, check the package and submit it for review.'),href('hub',lang,'publish'),t('插件发布指南','Publishing guide')],
      [t('改进网站','Improve this website'),t('官网、文档站与插件市场共用一个开源仓库。文档正文由相关项目各自维护。','The three websites share a repository. Desktop and SDK documentation lives with the respective project.'),'https://github.com/TunneldeDev/Tunnelde-web',t('网站源码','Website source')]
    ]
  },
  security:{
    title:t('安全与信任','Security and trust'),
    intro:t('连接远程主机、安装扩展和下载更新时，请先确认来源。','Check who you trust when connecting to hosts, installing extensions or updating the app.'),
    rows:[
      [t('私密报告漏洞','Report a vulnerability privately'),t('请通过 GitHub 安全公告提交受影响的版本、平台、复现步骤和预期影响。请勿创建公开 issue 或附带真实凭据。','Use GitHub Security Advisories to share the affected version, platform, steps and expected impact. Do not open a public issue or include real credentials.'),source+'/security/advisories/new',t('私密报告','Report securely')],
      [t('核对主机指纹','Verify the host key'),t('首次连接或主机密钥变更时，通过独立渠道向管理员核对指纹。有疑问时请取消连接。','On first contact or a key change, confirm the fingerprint with the administrator through a separate channel. Cancel if unsure.'),href('docs',lang),t('首次连接指南','First connection')],
      [t('审查插件权限','Review plugin permissions'),t('文件校验值可以帮助验证下载内容。运行插件前仍需确认作者、来源和权限。可执行插件可能使用当前系统账户的能力。','Checksums help verify file contents. Check the publisher, source and permissions before running a plugin. Executable plugins can act as your OS user.'),href('docs',lang,'guide/plugins'),t('插件安全','Plugin safety')],
      [t('安装与更新','Install and update'),t('安装包来自项目的 GitHub Releases。应用内更新会用内置公钥校验更新包签名。','Installers come from the project’s GitHub Releases. In-app updates check the update package signature with a built-in public key.'),href('docs',lang,'guide/updates'),t('更新说明','Update guide')],
    ]
  },
  privacy:{
    title:t('隐私与数据','Privacy and data'),
    intro:t('了解访问网站与使用桌面客户端时，数据分别在哪里处理。','Learn where data is handled when you browse the website or use the app.'),
    rows:[
      [t('网站偏好与搜索','Website preferences and search'),t('站点在浏览器本地保存所选语言和明暗主题。文档搜索和插件筛选在浏览器里执行。插件列表可将查询词放入网址，分享链接前请留意。','Your language and theme are stored in your browser. Docs search and plugin filtering run locally. Plugin searches can appear in the URL, so check it before sharing.'),href('hub',lang,'plugins'),t('浏览插件','Browse plugins')],
      [t('网页与视频','Pages and video'),t('网站不要求登录，未接入第三方统计脚本。访问页面、读取索引或播放视频时，托管服务会收到请求所需的网络信息。安装包下载和外部链接由相应网站处理。','This website requires no login and uses no third-party analytics scripts. The host receives network information when you request pages, indexes or media. Downloads and external links are handled by their providers.'),local(lang,'security'),t('安全说明','Security')],
      [t('桌面客户端','Desktop app'),t('网站不会读取你的 SSH 配置和会话。客户端日志保存在本机。提交问题前，请手动清除主机地址、凭据等敏感内容。','The website does not read your SSH settings or sessions. Desktop logs stay on your computer. Remove host addresses, credentials and other sensitive details before sharing logs.'),href('docs',lang,'guide/logging'),t('本地日志与诊断','Local diagnostics')],
    ]
  },
  blog:{
    title:t('工作台手记','Workbench notes'),
    intro:t('几条能在下一次远程连接时用上的操作技巧。','Practical tips for your next remote session.'),
    rows:[
      [t('不切窗口，也能管理远端文件','Manage remote files without switching windows'),t('从当前主机打开文件管理器，拖动文件面板与终端并排显示。传输过程中，可以在状态栏查看后台任务的进度。','Open the file manager for your host and drag it beside the terminal. Check background tasks in the status bar to follow a transfer.'),href('docs',lang,'guide/files'),t('文件操作指南','File browser guide')],
      ...(quick ? [[t('常用命令先插入，再检查','Insert a command before running it'),t('通过 Quick Commands 把命令插入选定终端。先核对目标主机、路径和参数，再按回车运行。','Use Quick Commands to insert text into the selected terminal. Check the target host, path and arguments before pressing Enter.'),href('hub',lang,'plugins/' + quick.id),'Quick Commands']] : []),
      [t('用本地转发预览远端站点','Preview a remote site on localhost'),t('创建本地转发，绑定回环地址，填入远端实际监听的主机与端口。启动后，用浏览器访问刚才选择的本地端口。','Bind a local forward to loopback and enter the remote service host and port. Start the forward, then open the chosen local port in your browser.'),href('docs',lang,'guide/network-storage'),t('网络与转发指南','Networking guide')],
    ]
  }
 };
}
