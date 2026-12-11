# @we/werewolf · 狼人杀

支持 6～12 人预设板子，其中 12 人标准局采用预女猎白，默认在首日竞选警长。房主可在「房间规则」切换板子，坐满对应人数且所有玩家已连接并准备后开局。面向用户的产品名为「月夜狼踪」（暂定，商标检索见[上线合规](../../docs/COMPLIANCE.md#1-名称与商标)）。

各板子的牌组、角色技能、夜间结算、警长、计时、房规与验收用例见 [6～12 人完整规则](werewolf-6-12-rules.md)。

## 实现入口

| 路径 | 职责 |
| --- | --- |
| [src/index.ts](src/index.ts) | `@we/werewolf` 的 `werewolfGame`，入口注册用的规则、表现和 Bot |
| [src/rules/index.ts](src/rules/index.ts) | `@we/werewolf/rules`，导出纯规则 `werewolfRules`、玩家投影、类型与 Bot |
| [config.ts](src/rules/config.ts)、[engine.ts](src/rules/engine.ts) | 板子和房规、阶段转换、命令校验和结算 |
| [plugin.ts](src/rules/plugin.ts)、[view.ts](src/rules/view.ts) | 规则契约、计时和公开播报、各玩家的授权视图 |
| [presentation.ts](src/scenes/presentation.ts) | Canvas 界面、身份卡和对局操作 |

调整规则时同步更新对应的规则文档及[规则测试](tests/rules.test.ts)。联机流程见[跨包对局测试](../../tests/match.e2e.test.ts)。
