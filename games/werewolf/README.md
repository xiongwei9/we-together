# @we/werewolf · 狼人杀

支持 6 人预女局、7 人预女猎局、8 人狼王预女猎局、9 人预女猎局、10 人预女猎白局和 11 人狼王预女猎守局。房主可在「房间规则」切换板子，坐满对应人数且所有玩家已连接并准备后开局。面向用户的产品名为「月夜狼踪」（暂定，商标检索见[上线合规](../../docs/COMPLIANCE.md#1-名称与商标)）。

基础技能、计时、警长与房规见 [6／9 人局基础规则](werewolf-6-9-rules.md)。7、8、10、11 人局的牌组，狼王、白痴、守卫的规则，以及狼王和猎人的连锁结算，见[扩展板子规则](werewolf-7-11-rules.md#1-板子配置总览)。

## 实现入口

| 路径 | 职责 |
| --- | --- |
| [src/index.ts](src/index.ts) | `@we/werewolf` 的 `werewolfGame`，入口注册用的规则、表现和 Bot |
| [src/rules/index.ts](src/rules/index.ts) | `@we/werewolf/rules`，导出纯规则 `werewolfRules`、玩家投影、类型与 Bot |
| [config.ts](src/rules/config.ts)、[engine.ts](src/rules/engine.ts) | 板子和房规、阶段转换、命令校验和结算 |
| [plugin.ts](src/rules/plugin.ts)、[view.ts](src/rules/view.ts) | 规则契约、计时和公开播报、各玩家的授权视图 |
| [presentation.ts](src/scenes/presentation.ts) | Canvas 界面、身份卡和对局操作 |

调整规则时同步更新对应的规则文档及[规则测试](tests/rules.test.ts)。联机流程见[跨包对局测试](../../tests/match.e2e.test.ts)。
