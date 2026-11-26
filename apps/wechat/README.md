# @we/wechat · 微信小游戏

[main.ts](src/main.ts)将微信平台、UDP Transport 和游戏插件组装为单个小游戏实例。[Vite](vite.config.ts)为正式入口和 PoC 分别打包单个 IIFE `game.js`。

## 打包与加入房间

在仓库根目录运行 `pnpm build:wechat`，用微信开发者工具导入 `dist/wechat`，将输出目录 `project.config.json` 中的 `appid` 改为自己的测试 AppID。

房主和玩家连到同一 Wi-Fi，选择同一游戏。房主创建房间时可选填密码，玩家从「加入房间」列表选择房间。如列表搜不到房间，使用「手动输入地址」填写房主大厅显示的 `IP:端口`。

[UDP Transport](src/udp-transport.ts)优先绑定发现端口 20000，占用时改用系统分配端口。房主用非发现端口时，其他玩家需手动输入地址。发现报文发往可用的子网广播地址及 `255.255.255.255`，所用的 `setBroadcast` 从基础库 2.24.0 开始支持。接收数据的来源地址取自 `remoteInfo`。相关平台接口见[微信 UDP Socket 文档](https://developers.weixin.qq.com/minigame/dev/api/network/udp/UDPSocket.html)和[微信小游戏类型定义](https://github.com/wechat-miniprogram/minigame-api-typings)。

## 真机 UDP PoC

1. 在根目录运行 `pnpm build:wechat-poc`，导入 `dist/wechat-poc` 并配置测试 AppID。
2. 两台设备连接同一 Wi-Fi，分别启动 PoC 并互填对端 `IP:端口`。
3. 双向「发送 100 次 ping」，记录成功率、RTT P50/P95 和错误。大包测试切换到「1200B」模式。
4. 按[验证清单](../../docs/CHECKLIST.md#微信真机验收)记录设备、基础库和网络环境。使用正式包验收广播发现、游戏分片和完整对局。

PoC 入口为 [udp-ping.ts](src/poc/udp-ping.ts)，直接测试 UDP 收发。微信端的开发要求见 [AGENTS.md](../../AGENTS.md)。
