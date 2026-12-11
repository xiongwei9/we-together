# AGENTS.md

## 工作方式

- 默认只修改文件并执行必要检查。暂存（`git add`）、提交（含 `--amend`）以及创建或更新 diff，均须用户对本次改动明确授权。此前的授权不延续到后续改动。
- 每个里程碑先完成能运行的最小垂直切片。需要提交时遵循上面的授权规则。
- 引入新服务、扩展现有中继的职责，或引入数据库、抖音支持、外部账号体系、远程代码加载或重型渲染引擎前，单独确认项目范围。

## 改动前查阅

- 跨包架构、平台分工和联机行为见[架构与实现](docs/local-multiplayer-game-design-v0.2.md)。启动、构建与各子项目入口见[根 README](README.md)。
- 修改玩法时，对照[狼人杀 6～12 人规则](games/werewolf/werewolf-6-12-rules.md)或[失落的城市双人规则](games/lost-cities/lost-cities-game-rules.md)，并同步更新受影响的规则说明和用例。

## 架构与模拟器

- 默认使用纯 TypeScript，优先函数式工厂、显式依赖注入和纯 reducer，避免不必要的面向对象框架。只导出其他文件实际使用的符号。
- 共享核心与游戏规则不得依赖 `wx`、DOM、React 或 Node.js API。平台相关逻辑仅放在 `packages/platform/src/web`、`packages/platform/src/wechat` 和 `apps/*`。共享核心由仅配置 `ES2022` 库的 `tsconfig.core.json` 检查。
- Runtime、Client、Store、Input、Storage 和 Transport 必须支持显式创建多个实例，禁止依赖模块级可变单例、全局 Canvas 或固定玩家 ID。
- 模拟器须在同一页面挂载多个实例。各实例和批量操作均走正常的 Client 命令与状态同步链路，禁止用 iframe、多 Tab 或直接共享 Host Store 替代该链路。
- Web 的 `/game` 由 `apps/server` 运行共享 Host 和游戏规则，权威状态保存在服务端内存。`/relay` 仅为模拟器联网模式转发，房主设备运行 Host。微信局域网也由房主设备运行 Host。服务端日志不得记录游戏 payload 或会话凭证。
- 原型与安全模式分离。微信构建不得包含模拟器、Inspector 或测试夹具入口。正式 Web 和微信入口均不得启用 `debug`。

## 协议与状态边界

- 所有网络 payload 均视为不可信。消息通过 [protocol.ts](packages/multiplayer/src/protocol.ts) 校验，游戏 action 经插件的 `parseCommand` 校验。按消息类型检查会话身份（`from`、`sessionEpoch`、来源地址）及操作权限。
- 普通 Client 只接收授权的对局视图与公开房间信息。`project()` 按白名单显式映射字段，禁止展开完整 `State`。Host 的完整 `State` 不得进入公共 Store、网络广播或生产日志。
- 重试同一命令时保留原 `commandId`。只有 Host 的 `COMMAND_RESULT` 或权威快照可以确认业务成功。

## 上线合规

- 面向用户的产品名不用「狼人杀」。新增角色、素材、第三方运行时依赖或 `wx` 接口时，按[上线合规](docs/COMPLIANCE.md)登记并核对。
- 游戏内不出现玩家自由输入并展示给他人的文本：昵称只来自预设昵称池，他人昵称经 `displayNickname` 显示。增加聊天、自定义文本、付费、广告或排行奖励前，单独确认范围。

## 验证

- 新增规则、协议或 Transport 行为时同步补充测试。新增微信平台 API 前，核对微信小游戏官方文档和 `minigame-api-typings`。
- 根据改动运行[根 README 中的检查与构建命令](README.md#验证与构建)。平台验收项见[验证清单](docs/CHECKLIST.md)。
