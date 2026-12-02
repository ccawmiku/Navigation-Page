# 首页导航

运行于 Cloudflare Workers 的单人网站导航。Vue 3 和 Vite 渲染网站卡片与账号额度卡片，SQLite Durable Object 保存网站、图标和布局，使同一实例的配置可跨设备使用。

## 使用导航

- 使用实例密码与 Turnstile 登录。右上角头像菜单可编辑网站、导入或导出 JSON、修改密码和退出登录。
- 单站编辑支持修改名称、网址和图标。图标可来自目标网站、手工填写的地址或 Lucide 图形。自动获取仅访问公网 HTTPS，手动获取元数据时会保留已填写的名称。
- 进入「自定义」后可拖动网站图标，也可使用 Alt + 左右方向键排序。铅笔按钮的修改先进入草稿，点击「完成」才保存，Esc 取消。移除网站卡片会保留站点数据，可通过「添加拼贴」恢复卡片。
- 内网网站可使用手填的名称和图标，打开链接时由设备直接访问内网。保存时校验配置版本，两台设备同时修改时会提示冲突。

额度卡片通过 Worker 查询账户的 Workers、Durable Objects、D1 与 Workflows 统计，支持查看详情和手动刷新。页面加载、重新聚焦或点击刷新时请求数据；短时缓存和刷新间隔由 [worker/account-usage.ts](worker/account-usage.ts) 控制。查询失败时可以显示上次数据，未知指标留空。读入缺少额度卡片的旧配置时，应用补齐显示所需数据，下一次保存时才持久化。

## 本地开发

仓库 CI 使用 Node.js 24.22.0。开发模式使用 Turnstile 官方测试配置；登录仍经过服务端 Siteverify 校验。

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run dev
```

设置本地密码和独立的随机会话密钥，按终端给出的地址打开页面。本地 SQLite 表首次访问时创建。

```sh
npm run build
npm run check
npm test
npm run test:worker
```

构建生成 Worker 绑定类型。测试覆盖布局、额度计算、组件和本地 Worker API。

## 配置与部署

| 绑定 | 用途 |
| --- | --- |
| `ADMIN_PASSWORD`、`SESSION_SECRET` | 初始密码及签署会话 |
| `TURNSTILE_SECRET` | 服务端验证，与 [cloudflare.config.ts](cloudflare.config.ts) 中生产 sitekey 配套 |
| `CF_ANALYTICS_TOKEN`、`CF_ANALYTICS_ACCOUNT_ID` | 可选的账号额度查询，令牌仅需目标账号的 Analytics Read 权限 |
| `DASHBOARD_STORE` | 持久化单个站点的配置、当前密码派生值与会话版本 |

用 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID` 准备部署环境。为目标域名启用 Turnstile，并核对配置文件中的自定义域名和绑定。当前配置下两个域名使用同一个 `personal-dashboard` 对象，`workers.dev` 和版本预览均关闭。

```sh
npx cf deploy --dry-run
npx cf deploy --secrets-file /absolute/private/path/secrets.json
```

Secrets JSON 保存在仓库外。升级时保留现有命名空间及对象名。设置中的 JSON 导出可备份导航配置；修改密码后，Durable Object 保存新的派生值并撤销旧会话。此时单独修改 `ADMIN_PASSWORD` 只会改变实例预设值。

## 实现与来源

- [src/App.vue](src/App.vue) 管理导航和编辑状态，[worker/index.ts](worker/index.ts) 提供认证及接口，[worker/dashboard-store.ts](worker/dashboard-store.ts) 维护持久状态。
- [iCloud 参考实现记录](docs/icloud-reference.md) 描述布局和素材来源。背景和 SF Pro Text 字体的权利归原权利人。本项目与 Apple 无隶属关系。
- 图标使用 [Lucide](https://lucide.dev/) 的 ISC 许可。账号额度逻辑来自 [workers-chat](https://github.com/ccawmiku/workers-chat/blob/main/src/server/account-usage.ts)。

[功能扩展清单](docs/功能扩展清单.md) 记录候选需求。
