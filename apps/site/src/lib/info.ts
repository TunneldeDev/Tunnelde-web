import { quick } from '../../../hub/src/lib/catalog';
import {href, local,type Lang} from '@tunnelde/ui/links';
import {choose,source} from './site';
export const infoRoutes=['community','security','privacy','blog'] as const;
export function info(lang:Lang) {
 const t=choose(lang);
 return {
  community:{
    title:t('参与 Tunnelde','Join the community'),
    intro:t('提交问题报告、参与代码与翻译维护，或开发并发布插件。','Report an issue, write your first plugin or contribute to the project.'),
    rows:[
      [t('报告问题','Report a problem'),t('请注明操作系统和应用版本，提供复现步骤及已移除敏感信息的日志。请勿公开密码、密钥或尚未修复的安全漏洞。','Include your OS, version, reproduction steps and redacted logs. Keep credentials and vulnerabilities private.'),source+'/issues/new/choose',t('提交反馈','Open an issue')],
      [t('贡献代码与翻译','Contribute code and translations'),t('桌面应用由 Tauri、Rust 和 TypeScript 构建。阅读贡献指南，了解开发环境和验证流程。','The desktop app uses Tauri, Rust and TypeScript. The contribution guide covers setup and verification.'),source+'/blob/dev/'+t('CONTRIBUTING.zh-cn.md','CONTRIBUTING.md'),t('桌面端贡献指南','Contribution guide')],
      [t('发布插件','Publish a plugin'),t('从模板创建独立项目，声明需要的权限，验证发布包并申请收录。','Start from the plugin template, declare permissions, check the package and submit it for review.'),href('hub',lang,'publish'),t('插件发布指南','Publishing guide')],
      [t('改进网站','Improve this website'),t('官网、文档站与插件市场共用一个开源仓库。文档正文由相关项目各自维护。','The three websites share a repository. Desktop and SDK documentation lives with the respective project.'),'https://github.com/TunneldeDev/Tunnelde-web',t('网站源码','Website source')]
    ]
  },
  security:{
    title:t('安全与信任','Security and trust'),
    intro:t('连接远程主机、安装扩展和下载更新时，请先确认来源。','Check who you trust when connecting to hosts, installing extensions or updating the app.'),
    rows:[
      [t('非公开漏洞报告','Report a vulnerability privately'),t('请通过 GitHub 安全公告提交受影响的版本、平台、复现步骤和预期影响。请勿在公开议题中披露漏洞或在报告中附上真实凭据。','Use GitHub Security Advisories to share the affected version, platform, steps and expected impact. Do not open a public issue or include real credentials.'),source+'/security/advisories/new',t('提交非公开报告','Report securely')],
      [t('核对主机指纹','Verify the host key'),t('首次连接或主机密钥变更时，通过独立渠道向管理员核对指纹。有疑问时请取消连接。','On first contact or a key change, confirm the fingerprint with the administrator through a separate channel. Cancel if unsure.'),href('docs',lang),t('首次连接指南','First connection')],
      [t('审查插件权限','Review plugin permissions'),t('可通过校验值确认下载文件的完整性。插件可能以当前系统账户的权限运行，安装前请核对发布者、来源和授权范围。','Checksums help verify file contents. Check the publisher, source and permissions before running a plugin. Executable plugins can act as your OS user.'),href('docs',lang,'guide/plugins'),t('插件安全','Plugin safety')],
      [t('安装与更新','Install and update'),t('安装包来自项目的 GitHub Releases。应用内更新使用内置公钥验证更新包签名。','Installers come from the project’s GitHub Releases. In-app updates check the update package signature with a built-in public key.'),href('docs',lang,'guide/updates'),t('更新说明','Update guide')],
    ]
  },
  privacy:{
    title:t('隐私与数据','Privacy and data'),
    intro:t('网站与桌面客户端的数据处理及存储方式。','Learn where data is handled when you browse the website or use the app.'),
    rows:[
      [t('网站偏好与搜索','Website preferences and search'),t('语言和主题偏好保存在本地浏览器中。文档搜索与插件筛选在浏览器内完成。插件目录链接可能包含搜索词，分享前请检查地址。','Your language and theme are stored in your browser. Docs search and plugin filtering run locally. Plugin searches can appear in the URL, so check it before sharing.'),href('hub',lang,'plugins'),t('浏览插件','Browse plugins')],
      [t('网页与视频','Pages and video'),t('网站不要求登录，未接入第三方统计脚本。访问页面、读取索引或播放视频时，托管服务会收到请求所需的网络信息。安装包下载和外部链接由相应网站处理。','This website requires no login and uses no third-party analytics scripts. The host receives network information when you request pages, indexes or media. Downloads and external links are handled by their providers.'),local(lang,'security'),t('安全说明','Security')],
      [t('桌面客户端','Desktop app'),t('网站不会读取 SSH 配置或会话。客户端日志保存在本机。提交问题前，请移除日志中的主机地址、凭据等敏感信息。','The website does not read your SSH settings or sessions. Desktop logs stay on your computer. Remove host addresses, credentials and other sensitive details before sharing logs.'),href('docs',lang,'guide/logging'),t('本地日志与诊断','Local diagnostics')],
    ]
  },
  blog:{
    title:t('工作台使用指南','Workbench guides'),
    intro:t('远程文件管理、命令执行与本地端口转发的常用操作。','Common tasks in remote file management, command execution and local port forwarding.'),
    rows:[
      [t('终端与文件管理器分栏','Manage remote files without switching windows'),t('从当前主机打开文件管理器，将文件面板拖至终端旁。传输进度可在状态栏的后台任务中查看。','Open the file manager for your host and drag it beside the terminal. Check background tasks in the status bar to follow a transfer.'),href('docs',lang,'guide/files'),t('文件操作指南','File browser guide')],
      ...(quick ? [[t('执行前检查快捷命令','Insert a command before running it'),t('使用 Quick Commands 将命令插入指定终端。核对目标主机、路径和参数后，按回车键执行。','Use Quick Commands to insert text into the selected terminal. Check the target host, path and arguments before pressing Enter.'),href('hub',lang,'plugins/' + quick.id),'Quick Commands']] : []),
      [t('通过本地转发访问远程站点','Preview a remote site on localhost'),t('创建本地转发，将监听地址设为 127.0.0.1，填写本地端口及远程服务的地址和端口。启动转发后，在浏览器中访问本地监听地址和端口。','Bind a local forward to loopback and enter the remote service host and port. Start the forward, then open the chosen local port in your browser.'),href('docs',lang,'guide/network-storage'),t('网络与转发指南','Networking guide')],
    ]
  }
 };
}
