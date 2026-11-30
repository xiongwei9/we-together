# @we/framework · Canvas 2D UI

基于平台端口实现 Canvas 节点树、布局、渲染和命中测试。Web 与微信共用此包。

| 模块 | 职责 |
| --- | --- |
| [ui.ts](src/ui.ts) | `UINode`、主题与节点工厂，如 `row`、`column`、`scroll`、`text`、`button`、`list`、`modal`。盒子支持纯色或线性渐变背景、圆角、描边和投影／外发光，以及只影响绘制的位移和缩放；文字支持发光 |
| [layout.ts](src/layout.ts) | 固定尺寸和 flex 布局、对齐、叠放与安全区，支持文本测量缓存、自动换行和 `maxLines` |
| [app.ts](src/app.ts) | `createUiApp(platform)`、Scene 切换、绘制、指针事件分发、拖动／惯性／滚轮滚动和 Toast |
| [motion.ts](src/motion.ts) | 动画缓动（`easeOutCubic`、`easeOutBack`）和呼吸脉冲（`pulse`），均为纯函数 |

场景通过 `enter`、`render`、`exit` 管理生命周期。默认按需重绘。倒计时用 `setTicking` 约每 500ms 刷新；动画在 render 中调用 `animate()`，约 30fps 继续重绘，不再调用即停止。位移和缩放不改变布局与命中区域。命中测试从最上层开始，弹窗遮罩拦截对底层节点的点击与滚动。`scroll(key, style, children)` 是纵向滚动容器：内容未超出时与 `column` 相同；超出时 flex 子项收缩，内容可拖动、惯性或滚轮滚动，滚出上下 padding 的部分被裁剪且不可点击，拖动超过 8px 会取消按钮按下。`key` 标识滚动位置，某帧不再出现即重置，各页面根容器应使用不同的 key。公共场景示例见 [game-app/scenes.ts](../game-app/src/scenes.ts)。
