import { describe, expect, it } from 'vitest';
import { createUiApp, text } from '@we/framework';
import { createManualClock, createSeededRandom } from '@we/testing';
import { createFakePlatform } from './fake-platform';

describe('UiApp 按帧动画', () => {
  it('render 中调用 animate() 时约 30fps 持续重绘，动画结束后停止调度', () => {
    const clock = createManualClock(0);
    const platform = createFakePlatform({ clock, random: createSeededRandom(1) });
    const ui = createUiApp(platform);
    const frames: number[] = [];
    // 动画持续 300ms
    ui.setScene({
      id: 'anim',
      render() {
        frames.push(clock.now());
        if (clock.now() < 300) ui.animate();
        return text('x');
      },
    });
    clock.advance(1000);
    const during = frames.filter((t) => t < 300);
    expect(during.length).toBeGreaterThanOrEqual(5);
    expect(during.length).toBeLessThanOrEqual(10);
    // 最后一帧在动画结束后，之后不再有调度
    expect(frames[frames.length - 1]).toBeGreaterThanOrEqual(300);
    expect(frames[frames.length - 1]).toBeLessThan(400);
    expect(clock.pending()).toBe(0);
    ui.dispose();
  });

  it('隐藏或销毁时取消动画帧', () => {
    const clock = createManualClock(0);
    const platform = createFakePlatform({ clock, random: createSeededRandom(2) });
    const ui = createUiApp(platform);
    let renders = 0;
    ui.setScene({
      id: 'loop',
      render() {
        renders++;
        ui.animate();
        return text('x');
      },
    });
    clock.advance(200);
    ui.setVisible(false);
    const hidden = renders;
    clock.advance(500);
    expect(renders).toBe(hidden);
    expect(clock.pending()).toBe(0);
    ui.setVisible(true);
    clock.advance(200);
    expect(renders).toBeGreaterThan(hidden);
    ui.dispose();
    expect(clock.pending()).toBe(0);
  });
});
