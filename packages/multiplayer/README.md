# @we/multiplayer · 联机核心与规则契约

提供 Host Authority、Player Client、房间发现、可靠传输和游戏规则契约。端到端消息与房间生命周期见[架构与实现](../../docs/local-multiplayer-game-design-v0.2.md#7-房间与会话)。

## 源码入口

| 模块 | 职责 |
| --- | --- |
| [transport.ts](src/transport.ts) | `Transport`、`Endpoint`、`defaultAddressCodec`，支持 UDP、内存网络与中继地址 |
| [relay-transport.ts](src/relay-transport.ts) | `createRelayTransport`，通过注入的 `RelayConnect` 连接 WebSocket 中继 |
| [reliable.ts](src/reliable.ts) | `createReliableNode` 和模拟器读取包头用的 `describeDatagram` |
| [device-net.ts](src/device-net.ts)、[discovery.ts](src/discovery.ts) | `createDeviceNet` 路由 Host、Client 与本机 loopback；`createRoomBrowser` 搜索局域网房间 |
| [host.ts](src/host.ts)、[client.ts](src/client.ts) | `createHostAuthority` 管理权威房间；`createPlayerClient` 维护玩家状态、恢复凭证和命令状态 |
| [protocol.ts](src/protocol.ts) | 消息类型和收发校验，含 `RoomView`、`PlayerSnapshot`、`RoomAction` |
| [contract.ts](src/contract.ts)、[random.ts](src/random.ts) | `GamePlugin`、`RuleOption` 和确定性洗牌工具 `seededShuffle` |
| [codec.ts](src/codec.ts)、[ids.ts](src/ids.ts) | UTF-8 编解码和 ID 工厂 |

## 接入规则

实现 `GamePlugin<State, Command, View, Config, Event, Result>`。插件通过 `parseCommand` 和 `validate` 接受合法动作，由 `reduce` 返回新状态，并用 `project` 构造接收者的授权视图。配置接口定义房间人数和房规。计时与超时动作由 Host 驱动，公开播报通过 `announce` 产生。契约实现示例见[狼人杀插件](../../games/werewolf/src/rules/plugin.ts)和[失落的城市插件](../../games/lost-cities/src/rules/plugin.ts)。

协议变更遵循 [AGENTS.md](../../AGENTS.md#协议与状态边界)。测试入口见[验证清单](../../docs/CHECKLIST.md#自动化覆盖)。
