# @we/server · WebSocket 中继

为[Web 客户端](../web/README.md)和[模拟器联网模式](../simulator/README.md#联机选项)转发二进制游戏数据报。运行拓扑见[架构与实现](../../docs/local-multiplayer-game-design-v0.2.md#3-联网中继)。

## 运行

```bash
pnpm dev:server
pnpm build:server
pnpm --filter @we/server start
```

在仓库根目录运行，默认监听 `0.0.0.0:8787`，可通过 `HOST`、`PORT` 覆盖。构建产物位于 `apps/server/dist`。

## 接口与线格式

| 路径 | 用途 |
| --- | --- |
| `GET /health` | 返回 `ok`、在线数 `online`、保留编号数 `reserved`、转发数 `forwarded` 和丢弃数 `dropped` |
| `GET /relay`（WebSocket） | 建立中继连接，重连可带 `?id=<原编号>&token=<令牌>` |

- 连接时通过文本帧发出 `{"type":"welcome","id":"123456","token":"…"}`。
- 二进制帧格式为 `[1 字节编号长度][编号 ASCII][数据]`。客户端写目标编号，中继转发时改写为来源编号。
- 掉线后编号保留 60 秒。持有效令牌重连可恢复编号，仍存在的旧连接会被替换。请求日志去除含令牌的查询串。
- 默认单连接每秒 200 帧、突发 400 帧，最多 5000 个在线连接，WebSocket 单帧上限 4 KiB。目标不存在、帧头非法或超过转发速率时丢弃，由客户端可靠层处理重试。

## 部署和源码

中继的编号表位于单进程内存。部署 HTTPS 站点时，由反向代理终止 TLS 并转发 WebSocket，示例见[Web 客户端部署](../web/README.md#部署)。中继当前未实现浏览器 Origin 校验及多进程编号共享。

[hub.ts](src/hub.ts)负责编号、保留、转发和限速，[server.ts](src/server.ts)负责 Fastify 路由，[main.ts](src/main.ts)读取监听地址并启动服务。客户端对应实现见 [relay-transport.ts](../../packages/multiplayer/src/relay-transport.ts)。
