# @we/server · Web 游戏服务与中继

为 [Web 客户端](../web/README.md)运行房间和游戏规则，为[模拟器联网模式](../simulator/README.md#联机选项)转发二进制游戏数据报。运行拓扑见[架构与实现](../../docs/local-multiplayer-game-design-v0.2.md#3-联网服务)。

## 运行

```bash
pnpm dev:server
pnpm build:server
pnpm --filter @we/server start
```

在仓库根目录运行，默认监听 `0.0.0.0:8787`，可通过 `HOST`、`PORT` 覆盖。部署在反向代理后时设置 `TRUST_PROXY`：值为 `true` 时信任所有代理，也可以填代理地址，例如 `127.0.0.1`。开房限流据此读取真实来源 IP。构建产物位于 `apps/server/dist`。

## 接口与线格式

| 路径 | 用途 |
| --- | --- |
| `GET /health` | 返回 `ok` 和中继的在线数 `online`、保留编号数 `reserved`、转发数 `forwarded`、丢弃数 `dropped`。`game` 字段给出 `/game` 的同类连接统计和托管房间数 `rooms` |
| `GET /relay`（WebSocket） | 建立中继连接，重连可带 `?id=<原编号>&token=<令牌>` |
| `POST /game/rooms` | 创建 Web 房间，返回房间号及房主专用的恢复会话 |
| `GET /game`（WebSocket） | 连接 Web 房间服务，发送玩家操作，接收授权视图 |

Web 房间号为独立分配的 6 位数字，WebSocket 连接编号仅用于传输。服务端复用共享 Host 校验会话和操作、推进对局并按玩家投影视图。房主和普通玩家都可持凭证恢复座位。

| 托管房间回收条件 | 默认时长 |
| --- | --- |
| 开房后房主一直未连接 | 2 分钟 |
| 房主连接后离开，房间处于大厅或结算阶段（其他玩家无法开局） | 10 分钟 |
| 所有玩家均无活动 | 30 分钟 |
| 房主解散房间或服务端重启 | 立即 |

对局中房主掉线按断线暂停，不单独关闭房间。房主离开的时限考虑了手机浏览器切到后台分享房间号时心跳暂停的情况。

每个来源 IP 每分钟最多开房 10 次，同时最多 1000 个托管房间。同一房间一分钟内密码错误 5 次后，暂时拒绝新的加入请求。

`/game` 收到发往不存在房间的数据报时，向发送方回复 `{"type":"room-unavailable","roomCode":"123456"}`，用于区分房间失效和网络中断。

### 模拟器中继

- 连接时通过文本帧发出 `{"type":"welcome","id":"123456","token":"…"}`。
- 二进制帧格式为 `[1 字节编号长度][编号 ASCII][数据]`。客户端写目标编号，中继转发时改写为来源编号。
- 掉线后编号保留 60 秒。持有效令牌重连可恢复编号，仍存在的旧连接会被替换。请求日志去除含令牌的查询串。
- 默认单连接每秒 200 帧、突发 400 帧，最多 5000 个在线连接，WebSocket 单帧上限 4 KiB。目标不存在、帧头非法或超过转发速率时丢弃，由客户端可靠层处理重试。
- `/relay` 和 `/game` 各自维护连接表，连接上限与限速分别计算。

## 部署和源码

中继的编号表和 Web 对局都位于单进程内存，不支持多进程共享。部署 HTTPS 站点时，由反向代理终止 TLS 并转发 HTTP 和 WebSocket，示例见 [Web 客户端部署](../web/README.md#部署)。服务端当前未实现浏览器 Origin 校验。

[game-rooms.ts](src/game-rooms.ts)负责开房和 Web 对局的生命周期，[hub.ts](src/hub.ts)负责编号、保留、转发和限速，[main.ts](src/main.ts)读取监听地址并启动服务。客户端传输实现见 [relay-transport.ts](../../packages/multiplayer/src/relay-transport.ts)。
