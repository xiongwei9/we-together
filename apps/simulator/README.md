# @we/simulator · PC 多实例模拟器

在同一浏览器页面挂载独立的游戏实例，用 Vite 和 React 提供调试工作台。每个实例从自己的 Canvas 首页进入游戏。启动和构建命令见[根 README](../../README.md#快速开始)。

## 操作流程

1. 选择「实例数」和「联机方式」，修改后点「创建 / 重置」。默认是 6 个实例、局域网。双人失落的城市选 2 个实例，狼人杀选 6 或 9 个。
2. 在实例 1 的 Canvas 首页选择游戏，点工具栏「一键开房+加入」。实例 1 创建房间，其余实例进入同一游戏并加入。新房间默认无密码；测试密码时可先在实例 1 的 Canvas 手动开房，再在其他实例中加入。
3. 点「全员准备」→「开始」。也可在各实例的 Canvas 中分别操作。
4. 点「Bot 一步」或开启「自动 Bot」，按当前玩家的授权视图执行动作。

## 联机选项

- **局域网（微信版）**使用 [VirtualNetwork](../../packages/testing/README.md)。支持广播发现、网络预设、单节点断网和单向故障，Packet Inspector 可按实例、类型和投递结果筛选。手动加入支持 `mem:<networkId>/<nodeId>`，也可输入当前虚拟网络的节点简写，如 `p1`。
- **联网（Web 版）**需要先启动[中继](../server/README.md)。每个实例通过独立 WebSocket 连接中继，凭 6 位房间号加入。默认 `ws://<页面主机名>:8787/relay`，可用 `VITE_RELAY_URL` 覆盖。联网的转发计数见中继的 `/health`，故障注入和 Packet Inspector 适用于虚拟局域网。

## 实例工具与源码

每个实例可模拟前后台、重启、静音或放大。重启保留该实例的内存 Storage。房主重启会结束原房间。Inspector 可查看房间、Host 状态副本和各玩家的快照与命令状态。狼人杀的固定角色设置对后续开局生效，直到取消设置或房间销毁。

[App.tsx](src/simulator/App.tsx)负责工作台界面，[controller.ts](src/simulator/controller.ts)管理实例和调试接口。批量操作调用 `GameInstance.actions`；系统链路见[架构与实现](../../docs/local-multiplayer-game-design-v0.2.md#13-pc-web-模拟器)。
