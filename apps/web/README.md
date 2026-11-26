# @we/web · Web 客户端

浏览器版游戏入口，单页运行一个 Canvas 应用实例，通过 WebSocket 中继联机。启动和构建命令见[根 README](../../README.md#快速开始)。

## 加入与恢复

选择游戏后，房主点「创建房间」，分享大厅里的 6 位房间号。其他玩家点「输入房间号加入」，房间设置了密码时一并填写。浏览器在开房、加入或恢复时连接中继。

昵称和普通玩家的恢复凭证保存在 `localStorage`（前缀 `we-together:`）。刷新后，只要房间和席位仍有效，玩家可从首页「恢复连接」。房主刷新会销毁原来的 Host；需要在同一台电脑上操作多个独立玩家时，使用 [PC 模拟器](../simulator/README.md)。

## 浏览器适配

手机上 Canvas 占满屏幕，宽屏上居中显示，最大宽度 480px、高度 960px。逻辑尺寸跟随 Canvas，安全区通过 CSS `env(safe-area-inset-*)` 获取。页面可见性接入共享暂停逻辑，房主对局中尝试使用 Screen Wake Lock 保持常亮。实现见 [main.ts](src/main.ts) 和 [style.css](src/style.css)。

## 部署

构建后的 `dist/web` 可作为静态站点发布。默认连接同源的 `/relay`，HTTPS 页面使用 `wss`。开发和 preview 时，[Vite](vite.config.ts)将该路径代理到本地 8787 端口，preview 默认端口为 4174。构建时也可用 `VITE_RELAY_URL` 指定中继地址。

同源部署可通过 Nginx 把 WebSocket 请求转发到[中继服务](../server/README.md)。

```nginx
location /relay {
  proxy_pass http://127.0.0.1:8787;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
}
```
