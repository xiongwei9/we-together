# @we/game-app · 游戏实例与公共场景

`createGameInstance` 将平台、Transport、联机核心和游戏插件组装为独立实例。公共场景覆盖游戏选择、加入、房规、大厅、暂停和关闭。平台和联机方式由调用方提供。

## 用法

```ts
import { createGameInstance } from '@we/game-app';

const instance = createGameInstance({
  instanceId: 'wechat',
  platform,
  network: 'lan',
  transport,
  games: [werewolfGame, lostCitiesGame],
});
await instance.start();
```

注册多个游戏时从 app 首页选择游戏，只注册一个时直接进入该游戏首页。完整状态流见[架构与实现](../../docs/local-multiplayer-game-design-v0.2.md#12-公共场景)。

[instance.ts](src/instance.ts)定义 `GameInstance` 和 `GameActions`。通过 `actions` 执行选择游戏、开房、加入、恢复、准备、开局和发送命令；用 `getStatus()` 和 `subscribe()` 观察实例状态；用 `setVisible()`、`setMuted()` 和 `dispose()` 管理实例。仅显式启用 `debug` 的实例提供调试接口。

## 接入表现插件

[contract.ts](src/contract.ts)定义 `GamePluginDefinition`，组合 `rules`、`presentation`、首页信息及可选 Bot。`GamePresentation.render(ctx)` 返回 Canvas 节点树，`ctx` 提供本玩家授权视图、房间、命令状态、计时，以及提交、重试、本地界面状态和重绘回调。动画用 `ctx.track(key, value)` 取得值最近一次变化的时间和变化前的值，进入对局时已有的状态不算变化；有动画进行时调用 `ctx.animate()` 按帧重绘。

[scenes.ts](src/scenes.ts)实现公共场景，[实例测试](../../tests/instance.e2e.test.ts)覆盖从 Canvas 操作到建房、加入和对局的流程。
