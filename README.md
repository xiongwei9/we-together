# we-together

多人小游戏框架，内置[狼人杀（6／9 人）](games/werewolf/README.md)和[失落的城市（双人）](games/lost-cities/README.md)。微信小游戏、Web 客户端和 PC 模拟器共享规则、联机协议与 Canvas 界面。Web 对局由服务端结算，微信局域网与模拟器由房主设备结算。

## 快速开始

在仓库根目录安装依赖，再按使用场景选择入口。

```bash
pnpm install
```

| 入口 | 根目录命令 | 使用方式 |
| --- | --- | --- |
| [PC 模拟器](apps/simulator/README.md) | `pnpm dev:simulator` | 打开 `http://localhost:5173`，在同一页操作多个玩家。默认使用虚拟局域网，选「联网」时需启动中继。 |
| [Web 客户端](apps/web/README.md) | `pnpm dev:server` 和 `pnpm dev:web` | 分别在两个终端运行，打开 `http://localhost:5174`，局域网内其他设备访问 `http://<本机 IP>:5174`。房主分享 6 位房间号，其他玩家凭房间号加入。 |
| [微信小游戏](apps/wechat/README.md) | `pnpm build:wechat` | 将 `dist/wechat` 导入微信开发者工具。同一 Wi-Fi 下通过局域网房间列表加入。 |
| [联网服务](apps/server/README.md) | `pnpm dev:server` | 托管 Web 对局，为模拟器联网模式提供 WebSocket 中继，默认端口为 8787。 |

首次联调可从 PC 模拟器开始。选择实例数和游戏，然后点「一键开房+加入」→「全员准备」→「开始」。完整操作见[模拟器说明](apps/simulator/README.md#操作流程)。

## 验证与构建

- `pnpm test` 运行 Vitest。自动化覆盖范围和真机记录项见[验证清单](docs/CHECKLIST.md)。
- `pnpm typecheck` 检查共享核心、测试、模拟器、Web、微信与服务器。
- `pnpm build:web`、`pnpm build:simulator`、`pnpm build:wechat`、`pnpm build:wechat-poc` 分别输出到 `dist/web`、`dist/simulator`、`dist/wechat`、`dist/wechat-poc`。
- `pnpm build:server` 输出到 `apps/server/dist`。

## 开发文档

- [架构与实现](docs/local-multiplayer-game-design-v0.2.md)说明平台、传输、房间会话、规则插件和依赖关系。
- [开发约束](AGENTS.md)记录代码边界、测试要求和工作区操作约定。
- [上线合规](docs/COMPLIANCE.md)记录产品名与商标、素材、用户生成内容、平台准入和隐私说明。
- 共享包说明见 [platform](packages/platform/README.md)、[framework](packages/framework/README.md)、[multiplayer](packages/multiplayer/README.md)、[game-app](packages/game-app/README.md) 和 [testing](packages/testing/README.md)。
- 玩法与线上约定见[狼人杀规则](games/werewolf/werewolf-6-9-rules.md)和[失落的城市规则](games/lost-cities/lost-cities-game-rules.md)。
