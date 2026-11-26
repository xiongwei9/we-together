# @we/lost-cities · 失落的城市

经典双人五色 60 张版。牌组、计分、回合与线上约定见[失落的城市规则](lost-cities-game-rules.md)。

## 实现入口

| 路径 | 职责 |
| --- | --- |
| [src/index.ts](src/index.ts) | `@we/lost-cities` 的 `lostCitiesGame`，入口注册用的规则、表现和 Bot |
| [src/rules/index.ts](src/rules/index.ts) | `@we/lost-cities/rules`，导出纯规则 `lostCitiesRules`、牌组和计分工具、玩家投影、类型与 Bot |
| [cards.ts](src/rules/cards.ts)、[config.ts](src/rules/config.ts)、[engine.ts](src/rules/engine.ts) | 牌组、出牌和计分、房规、回合与比赛状态机 |
| [plugin.ts](src/rules/plugin.ts)、[view.ts](src/rules/view.ts) | 规则契约、计时与玩家视图 |
| [presentation.ts](src/scenes/presentation.ts) | Canvas 对局、本轮结算和比赛结果 |

调整规则时同步更新[规则文档](lost-cities-game-rules.md)和[规则测试](tests/rules.test.ts)。联机和 Canvas 操作见[跨包对局测试](../../tests/lost-cities.e2e.test.ts)。
