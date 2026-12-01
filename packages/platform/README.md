# @we/platform · 平台端口与适配

共享核心依赖平台端口。各入口按运行环境创建适配实例。

| 入口 | 内容 |
| --- | --- |
| [@we/platform](src/index.ts) | `Platform`、`Viewport`、`Clock`、`StoragePort`、`RandomSource`、Canvas、输入与音频接口，以及 `createMemoryStorage()` |
| [@we/platform/web](src/web/index.ts) | 浏览器 Canvas、Pointer 与滚轮坐标映射、DOM 文本输入（按 `visualViewport` 避开虚拟键盘）、`speechSynthesis`、`localStorage` 与 WebSocket。可用 `createFrameScheduler` 共享帧调度；`page: true` 接入页面可见性和 Wake Lock |
| [@we/platform/wechat](src/wechat/index.ts) | 微信 Canvas、触摸、`onShow/onHide`、软键盘（点「完成」确认，未确认收起视为取消）、常亮和存储。传入 `audioClips` 可把播报文本映射到预录音频，未配置音频时由界面展示文字 |

Web 使用 `crypto.getRandomValues`，微信使用 `getUserCryptoManager`。平台安全随机源不可用时报告错误。平台依赖约束见 [AGENTS.md](../../AGENTS.md#架构与模拟器)。
