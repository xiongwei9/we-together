import type { UINode } from '@we/framework';
import type { AnyGamePlugin, CommandStatus, PauseInfo, RoomPlayer, RoomView } from '@we/multiplayer';

/** Client 侧的游戏表现插件：只读取本玩家的授权视图 */
export interface GameSceneContext<View = unknown> {
  view: View;
  room: RoomView;
  me: RoomPlayer;
  isHost: boolean;
  phaseId: string;
  /** 当前剩余时间（显示用，权威计时在 Host） */
  remainingMs: number | null;
  paused: PauseInfo | null;
  commands: readonly CommandStatus[];
  send(action: unknown): string;
  retry(commandId: string): void;
  /** 实例内 UI 局部状态；阶段变化或切后台时清空 */
  local: Readonly<Record<string, unknown>>;
  setLocal(patch: Record<string, unknown>): void;
  nameOf(playerId: string): string;
  safeArea: { top: number; bottom: number };
  /** 本地单调时钟（仅用于显示，例如本地倒计时） */
  now: number;
  /** 本次渲染需要周期性重绘（本地倒计时，约每 500ms）；每次渲染需重新声明 */
  keepTicking(): void;
  /** 本次渲染有进行中的动画，按帧继续重绘（约 30fps）；每次渲染需重新声明 */
  animate(): void;
  /**
   * 记录 key 对应的值（按 === 比较），返回最近一次变化的本地时间 `since` 和变化前的值 `previous`，用于播放变化动画。
   * 进入对局后首次渲染时已存在的值视为旧状态（since 为 -Infinity），之后新出现或变化的值从当前时间起算。离开对局时清空。
   */
  track<T>(key: string, value: T): { since: number; previous: T | undefined };
}

export interface GamePresentation {
  render(ctx: GameSceneContext): UINode;
}

export interface GamePluginDefinition {
  rules: AnyGamePlugin;
  presentation: GamePresentation;
  /** app 首页游戏列表与游戏首页显示的图标（emoji） */
  icon?: string;
  /** app 首页游戏列表中的一句话介绍（人数、类型） */
  summary?: string;
  /**
   * 游戏首页标题下的一句话介绍（玩法类型与目标）。
   * 面向用户展示：不使用他人商标或产品名（如「狼人杀」），不引用设计者或发行商，避免暴力用词，见 docs/COMPLIANCE.md
   */
  description?: string;
  /** 测试工具：根据本玩家视图给出一个自动行动（仅模拟器使用） */
  bot?: (view: unknown, rng: () => number) => unknown | null;
}
