/** 动画缓动与进度工具：纯函数，时间由调用方传入 */

const clamp01 = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t);

export const easeOutCubic = (t: number): number => 1 - (1 - clamp01(t)) ** 3;

/** 末端略微回弹 */
export function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  return 1 + (c1 + 1) * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}

/** 周期脉冲：在 0 和 1 之间正弦往返 */
export const pulse = (now: number, periodMs: number): number => 0.5 - 0.5 * Math.cos((2 * Math.PI * now) / periodMs);
