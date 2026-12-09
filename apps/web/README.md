# @we/web · Web 客户端

浏览器版游戏入口，单页运行一个 Canvas 应用实例。服务端托管房间和对局，通过 WebSocket 接收操作并同步玩家视图。启动和构建命令见[根 README](../../README.md#快速开始)。

## 加入与恢复

选择游戏后，房主点「创建房间」，分享大厅里的 6 位房间号。其他玩家点「输入房间号加入」，房间设置了密码时一并填写。浏览器在开房、加入或恢复时连接服务端。

昵称和当前房间的恢复凭证保存在 `localStorage`（前缀 `we-together:`）。房主或其他玩家刷新、关页后，从同一浏览器和站点的首页点「恢复连接」，即可回到仍有效的房间和座位。对局确认有人掉线后会暂停，全部玩家恢复后继续。房主在大厅离开超过 10 分钟、所有玩家超过 30 分钟无活动、房主解散或服务端重启时，服务端清除房间，完整条件见[联网服务](../server/README.md#接口与线格式)。

公开播报（如狼人游戏的阶段提示）只发给房主页面朗读。房主掉线期间的播报不会补发，各玩家画面上的阶段信息不受影响。

服务端确认房间已失效时，网页会提示并清除对应的恢复记录。连接超时或消息投递失败时，恢复记录仍可用于重试，也可以点「放弃」手动清除。

## 浏览器适配

手机上 Canvas 占满屏幕，宽屏上居中显示，最大宽度 480px、高度 960px。逻辑尺寸跟随 Canvas，安全区通过 CSS `env(safe-area-inset-*)` 获取。房主不运行 Host，网页不请求屏幕常亮。实现见 [main.ts](src/main.ts) 和 [style.css](src/style.css)。

## 部署

构建后的 `dist/web` 可作为静态站点发布。默认连接同源的 `/game`，开房请求发到 `/game/rooms`。HTTPS 页面使用 `wss`。开发和 preview 时，[Vite](vite.config.ts)将两个路径代理到本地 8787 端口，preview 默认端口为 4174。构建时可以用 `VITE_GAME_URL` 指定游戏入口，同一入口下的 `/rooms` 接收开房请求。

同源部署可通过 Nginx 将开房和 WebSocket 请求转发到[联网服务](../server/README.md)。开房按来源 IP 限流，服务端需设置 `TRUST_PROXY=127.0.0.1`，并由 Nginx 传递 `X-Forwarded-For`。

```nginx
location = /game/rooms {
  proxy_pass http://127.0.0.1:8787;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}

location = /game {
  proxy_pass http://127.0.0.1:8787;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
}
```
