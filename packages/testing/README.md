# @we/testing · 测试与模拟工具

为 Vitest 和 [PC 模拟器](../../apps/simulator/README.md)提供虚拟网络、手动时钟、确定性随机源和无头设备。

| 导出 | 用途 |
| --- | --- |
| `createVirtualNetwork({ networkId, clock, seed, faults? })` | 内存字节网络，支持延迟、丢包、重复、乱序、节点断网和单方向链路故障，提供 Packet Trace |
| `NETWORK_PRESETS` | `ideal`、`wifi`、`poor`、`terrible` |
| `createManualClock(start?)` | 手动推进虚拟时间 |
| `createSeededRng(seed)` / `createSeededRandom(seed)` | 确定性伪随机函数与测试用 `RandomSource` |
| `createHeadlessWorld({ seed, faults?, networkId? })` | 无头联机环境，提供 `createDevice`、`createHost`、`run(ms)` 和 `flush()` |

```ts
import { createHeadlessWorld } from '@we/testing';
import { werewolfRules } from '@we/werewolf/rules';

const world = createHeadlessWorld({ seed: 1 });
const hostDevice = await world.createDevice('p1');
const host = await world.createHost(hostDevice, werewolfRules);
const guest = await world.createDevice('p2');
// 通过 guest.client 加入 host 并发送命令，用 world.run(ms) 推进联机流程。
```

自动化场景可固定输入顺序、时间推进和 seed 以复现结果。完整用法见[对局测试](../../tests/match.e2e.test.ts)和[命令测试](../../tests/commands.test.ts)。
