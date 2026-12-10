# 多人小游戏框架架构与实现

本文描述仓库当前的架构与运行行为。运行和构建命令见[项目 README](../README.md)，开发规则见 [AGENTS.md](../AGENTS.md)，验证范围见[验证清单](CHECKLIST.md)。

## 1. 项目范围

同一套框架支持[狼人杀 6–11 人局](../games/werewolf/README.md)和[失落的城市双人比赛](../games/lost-cities/lost-cities-game-rules.md)。Web 的服务端运行权威游戏逻辑，微信和模拟器由房主设备运行。各玩家通过本地 Canvas 界面提交命令并接收自己的视图。

## 2. 客户端入口

| 入口 | 应用实例 | 联机方式 | 玩家加入方式 |
| --- | --- | --- | --- |
| [微信小游戏](../apps/wechat/README.md) | 一个 | 局域网 UDP | 局域网列表，或手动输入房主的 `IP:端口` |
| [Web 客户端](../apps/web/README.md) | 一个 | 服务端托管，WebSocket 同步 | 6 位房间号 |
| [PC 模拟器](../apps/simulator/README.md) | 同页 2 或 6–11 个 | 默认虚拟局域网，可改用 WebSocket 中继 | 模拟局域网发现或输入房间号，可用工具栏批量操作 |

入口创建实例时指定 `network` 和对应的 Transport。模拟器切换网络时重新创建实例。Web 客户端和微信使用不同的网络入口，各自在同一联机方式下与其他玩家互通。

## 3. 联网服务

[联网服务](../apps/server/README.md)提供两种入口：

- Web 通过 `POST /game/rooms` 创建房间。服务端独立分配 6 位房间号，运行共享 Host，并持有权威房间、会话和对局状态。客户端通过 WebSocket `/game` 发送命令并同步视图。服务端重启会清除房间。
- 模拟器通过 `/relay` 联网。中继从 WebSocket 帧读取目标编号，转发载荷并将帧头改写为来源编号。房主连接编号即房间号，房主设备管理会话和对局状态。

联网实例启动时可进入首页，首次开房、加入或恢复时连接服务端。传输连接恢复与游戏会话恢复分别使用连接令牌与房间凭证。客户端帧格式和连接逻辑见 [relay-transport.ts](../packages/multiplayer/src/relay-transport.ts)。

## 4. 总体架构

### 4.1 Host 与 Client

```text
Canvas 场景 → GameInstance.actions → PlayerClient
                                     ↓ 命令
                          DeviceNet / 可靠消息 / Transport
                                     ↓
                               Host → GamePlugin
                                     ↓ 授权快照与命令结果
                          各玩家 PlayerClient → Canvas 场景
```

Web 浏览器只创建玩家 Client，房主和其他玩家都通过网络访问服务端 Host。微信和模拟器的房主设备同时创建 Host 和本机玩家 Client，本机玩家走 `DeviceNet` 的 loopback，仍使用消息编解码与正常的命令处理。公开房间信息和按玩家投影的对局快照分别同步。

### 4.2 模块分工

- [game-app](../packages/game-app/README.md)组装平台、联机核心、公共场景和游戏插件。
- [multiplayer](../packages/multiplayer/README.md)提供协议、可靠层、房间与会话、规则契约。
- [framework](../packages/framework/README.md)渲染共享 Canvas 界面。[platform](../packages/platform/README.md)提供界面和运行时所需的平台端口。
- [testing](../packages/testing/README.md)提供虚拟网络、可控时钟和无头设备。模拟器及自动化测试使用这些能力。

## 5. 项目结构与依赖

pnpm workspace 管理 `apps/*`、`packages/*` 和 `games/*`。Web、模拟器和微信由 Vite 构建。微信正式入口和 UDP PoC 分别构建为 IIFE `game.js`。联网服务使用 Fastify 与 `@fastify/websocket`，通过 esbuild 打包共享 Host 和规则。

以下为各包 `dependencies` 中的直接工作区依赖。

| 包 | 直接依赖（省略 `@we/` 前缀） |
| --- | --- |
| `@we/platform` | 无 |
| `@we/framework`、`@we/multiplayer` | platform |
| `@we/testing` | platform、multiplayer |
| `@we/game-app` | platform、framework、multiplayer |
| `@we/werewolf`、`@we/lost-cities` | framework、multiplayer、game-app |
| `@we/web` | platform、multiplayer、game-app、werewolf、lost-cities |
| `@we/simulator` | platform、multiplayer、game-app、testing、werewolf、lost-cities |
| `@we/wechat` | platform、framework、multiplayer、game-app、werewolf、lost-cities |
| `@we/server` | multiplayer、werewolf、lost-cities（只加载规则入口） |

游戏的 `src/rules/` 使用 `multiplayer` 的契约和共享随机工具，`src/scenes/` 接入 Canvas UI。入口通过 `games: [werewolfGame, lostCitiesGame]` 静态注册游戏。通过 [核心 tsconfig](../tsconfig.core.json) 检查共享层的平台 API 边界。

## 6. 平台与共享界面

### 6.1 平台端口

[平台端口](../packages/platform/src/index.ts)提供 Canvas、视口、安全区、时钟、随机数、存储、指针、文本输入和音频能力。Web 适配处理 DOM 和浏览器 API，微信适配处理 `wx`。共享代码通过注入的端口调用这些能力。

### 6.2 Canvas UI

[Canvas 框架](../packages/framework/README.md)以节点树组织界面，负责布局、绘制、命中测试、Scene 和 Toast。Canvas 绘制使用逻辑坐标和设备像素比例。开发工作台使用 React 挂载实例和外围工具栏，各游戏界面由同一套 Canvas 场景渲染。

## 7. 房间与会话

### 7.1 房间生命周期

房主创建房间时可设入房密码，可在大厅修改游戏插件提供的规则。规则修改后其他成员需重新准备。房主开局时，Host 检查人数、连接和准备状态。入房时可指定期望座位，空闲且有效时使用，否则分配最小空位。缩小人数上限时，已入房人数必须符合新上限，越界座位移到空位。

对局结束后房主可返回大厅，清理本局状态并移除离线席位。下一局使用新的 `matchId`。房主可主动结束对局或关闭房间。

### 7.2 局域网房间发现

[RoomBrowser](../packages/multiplayer/src/discovery.ts)周期性广播 `DISCOVER`，Host 单播回复 `ROOM_INFO`，包含房主昵称、游戏、人数、状态和密码标记。客户端按来源端点和近期请求 nonce 收集回复，过期后从列表移除。多游戏入口广播时可省略游戏限制，加入界面按当前游戏过滤。选择房间后走正常的 `JOIN_REQUEST`，手动地址也走同一加入流程。

### 7.3 会话与退出

入房成功后取得 `playerId`、恢复凭证和 `sessionEpoch`。继续使用原会话时，心跳恢复后同步最新快照。客户端重建时可用本地凭证发起 `RESUME_REQUEST`，Host 校验后更新来源地址与 epoch，并返回授权快照。房间存活且原席位仍在时才能恢复。`roomId` 不匹配、房间已关闭或凭证错误时，Host 回复 `RESUME_REJECT`，Web 托管房间对前两种情况回复 `ROOM_NOT_FOUND`，其余入口回复 `BAD_CREDENTIAL`。例如房主设备重启后在同一地址开了新房间，旧客户端会收到拒绝并清除恢复记录。

普通玩家离开大厅会释放席位；对局中离开会按断线处理。客户端主动离开、收到房间关闭或凭证被拒绝时清除本地恢复凭证。Web 房主关页按掉线处理，持有原凭证时可恢复。房主在大厅或结算阶段离开超过 10 分钟会关闭 Web 房间，对局中则按断线暂停。房主开房后 2 分钟内未连接、全员超过 30 分钟无活动、房主主动解散或服务端重启也会清除 Web 房间。Web 的公开播报只发给房主页面，房主掉线期间的播报不补发。微信和模拟器的房主设备退出后房间结束。

## 8. Transport 与协议

### 8.1 端点与传输实现

[Transport](../packages/multiplayer/src/transport.ts)使用字节数据报，端点有 `udp`、`memory`、`relay` 三种。UDP 用 IP 和端口区分设备，虚拟网络使用网络和节点编号。联网端点用编号区分连接或服务端房间。广播用于两个局域网入口，联网入口使用编号定向发送。

### 8.2 网络分层

Transport 收发数据报；可靠层负责 ACK、重发、分片和去重；`DeviceNet` 在同一设备上向 Host 或 Client 分发应用消息，并提供本机 loopback。三种 Transport 复用同一可靠层与应用协议。

### 8.3 消息与校验

[protocol.ts](../packages/multiplayer/src/protocol.ts)定义消息和双方的手写 schema 校验。协议版本为 1，Envelope 带房间、对局、来源、目标、会话 epoch、消息 ID 和 payload。发现、加入、恢复、房间命令、游戏命令、心跳和快照各有相应类型。游戏 action 由插件进一步解析。

### 8.4 数据报约束

[可靠层](../packages/multiplayer/src/reliable.ts)默认每个数据报最多 1200 字节，单条消息最多 32 KiB。每个来源最多有 8 个并发重组，分片缓存 5 秒后回收，总缓存上限为 256 KiB。

## 9. 可靠性、状态边界与恢复

### 9.1 两层确认

可靠消息采用 ACK 和有上限的指数退避重发。重复数据报仍回复 ACK，去重窗口内同一消息只交付一次。心跳走不可靠传输。游戏命令由 Host 按对局、玩家与 `commandId` 缓存结果。同一命令可重试，复用 ID 改动阶段或 action 会被拒绝。新命令携带过期 `phaseId` 时会被拒绝。Host 串行处理命令，共享阶段内各玩家的合法动作可依次生效。传输 ACK 确认数据报收取，业务结果由 `COMMAND_RESULT` 或权威快照确认。

### 9.2 状态与安全边界

已入房的消息按会话身份、epoch 和来源绑定校验。Host 对每个玩家调用 `project()`，在 `PlayerSnapshot` 中下发授权视图、版本、阶段、可公开的计时和暂停信息。

入房密码提供访问控制。UDP 游戏消息是明文，游戏消息层没有认证加密；当前联机实现用于可信测试环境。中继的部署和服务限制见[中继说明](../apps/server/README.md)。

### 9.3 暂停与恢复

Client 默认每 2 秒发送心跳，Host 以 6 秒和 10 秒作为可疑与掉线阈值。对局中确认玩家掉线后暂停，冻结 Host 计时，包括隐藏计时。所有玩家重连后解除断线暂停。微信和模拟器中，运行 Host 的房主设备切后台会额外触发暂停，回到前台后仍需手动点「继续游戏」。

## 10. 游戏插件与权威运行时

### 10.1 插件契约

[GamePlugin](../packages/multiplayer/src/contract.ts)提供配置校验、人数和房规、初始状态、命令解析和验证、纯 reducer、玩家投影、结果、计时与公开播报。[GamePluginDefinition](../packages/game-app/src/contract.ts)将该契约与客户端表现插件、首页信息和可选 Bot 配对。

### 10.2 命令与计时

[Host Authority](../packages/multiplayer/src/host.ts)校验会话与当前阶段，再解析命令并执行规则验证。成功动作更新版本和授权快照。超时由 Host 生成系统动作，客户端倒计时用于显示。插件可用 `timer().step` 在同一阶段切换计时步骤，例如狼人杀预言家查验后的结果展示。

## 11. 已接入的游戏

| 游戏 | 玩法与房规 | 实现入口 |
| --- | --- | --- |
| 狼人杀 | [6／9 人局基础规则](../games/werewolf/werewolf-6-9-rules.md)、[7／8／10／11 人局扩展规则](../games/werewolf/werewolf-7-11-rules.md#1-板子配置总览) | [狼人杀模块](../games/werewolf/README.md) |
| 失落的城市 | [双人五色牌、计分与线上约定](../games/lost-cities/lost-cities-game-rules.md) | [失落的城市模块](../games/lost-cities/README.md) |

## 12. 公共场景

多游戏入口先显示 app 首页，选择游戏后进入对应首页，再进入创建房间、加入房间、房间规则、大厅或对局。保存的会话可从首页恢复。昵称保存在当前实例的 Storage，首次进入时从预设昵称池随机分配，界面不提供昵称输入或修改。显示他人昵称时，不在昵称池中的一律显示为「玩家」。入口页底部有「关于与隐私」入口，约定见[上线合规](COMPLIANCE.md)。公共场景实现见 [scenes.ts](../packages/game-app/src/scenes.ts)。

## 13. PC Web 模拟器

### 13.1 工作台

同一页面上的实例可以由开发者分别操作，也可以由工具栏批量开房、入房、准备和运行 Bot。操作流程见[模拟器 README](../apps/simulator/README.md#操作流程)。

### 13.2 网络切换

虚拟局域网用于本机复现链路故障。联网模式通过真实中继验证房间号和 WebSocket 链路，转发统计由中继提供。

### 13.3 实例工厂

[createGameInstance](../packages/game-app/README.md)接收各实例的 Canvas、平台端口、Storage 与 Transport。模拟器为每个玩家挂载独立实例，所有批量操作和 Bot 都通过 `instance.actions` 提交正常玩家命令。

### 13.4 虚拟网络

[VirtualNetwork](../packages/testing/README.md)按端点异步投递字节包，支持延迟、丢包、重复、乱序、节点断网和单方向故障。它记录包头和投递事件，通过 Packet Inspector 展示。虚拟网络可复现协议和状态同步，微信 UDP、系统生命周期与真机输入仍需独立验收。

### 13.5 实例管理

[模拟器控制器](../apps/simulator/src/simulator/controller.ts)负责创建、挂载、重启与清理实例。重启保留该实例的 Storage，局域网端点使用新 generation。放大实例保留原 Canvas 和运行时。Inspector 通过调试入口读取 Host 状态副本，固定角色夹具仅用于模拟器和测试。Web 客户端和微信入口均未启用 `debug`。

## 14. 验证

### 14.1 微信 Gate 0

UDP PoC 有独立构建和入口。操作见[微信小游戏说明](../apps/wechat/README.md#真机-udp-poc)，G01–G11、完整对局和设备验收记录见[验证清单](CHECKLIST.md#微信真机验收)。微信真机验证是微信端验收的前置条件。
