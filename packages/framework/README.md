# @we/framework · Canvas 2D UI

基于平台端口实现 Canvas 节点树、布局、渲染和命中测试。Web 与微信共用此包。

| 模块 | 职责 |
| --- | --- |
| [ui.ts](src/ui.ts) | `UINode`、主题与节点工厂，如 `row`、`column`、`text`、`button`、`list`、`modal` |
| [layout.ts](src/layout.ts) | 固定尺寸和 flex 布局、对齐、叠放与安全区，支持文本测量缓存、自动换行和 `maxLines` |
| [app.ts](src/app.ts) | `createUiApp(platform)`、Scene 切换、绘制、指针事件分发和 Toast |

场景通过 `enter`、`render`、`exit` 管理生命周期。默认按需重绘，倒计时和动画可请求持续刷新。命中测试从最上层开始，弹窗遮罩拦截对底层节点的点击。公共场景示例见 [game-app/scenes.ts](../game-app/src/scenes.ts)。
