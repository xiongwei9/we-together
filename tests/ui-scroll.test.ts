import { describe, expect, it } from 'vitest';
import { button, column, createUiApp, modal, scroll, spacer, text } from '@we/framework';
import { createManualClock, createSeededRandom } from '@we/testing';
import { createFakePlatform } from './fake-platform';

/** 视口 390×844：20 个 60px 按钮（含 gap）远超一屏 */
function setup(options: { withModal?: boolean; key?: () => string } = {}) {
  const clock = createManualClock(0);
  const platform = createFakePlatform({ clock, random: createSeededRandom(1) });
  const ui = createUiApp(platform);
  const pressed: number[] = [];
  ui.setScene({
    id: 'scroll',
    render: () =>
      scroll(options.key?.() ?? 'list', { flex: 1, padding: [20, 16, 20, 16], gap: 10 }, [
        ...Array.from({ length: 20 }, (_, i) => button(`按钮${i}`, { onPress: () => pressed.push(i), height: 50 })),
        spacer(1),
        options.withModal ? modal(column({}, [text('弹窗')])) : null,
      ]),
  });
  clock.advance(20);
  const find = (label: string) => ui.pressables().find((p) => p.label === label)!;
  const drag = (x: number, from: number, to: number, stepMs = 16): void => {
    const steps = 8;
    platform.pointer({ type: 'down', pointerId: 1, x, y: from });
    for (let i = 1; i <= steps; i++) {
      clock.advance(stepMs);
      platform.pointer({ type: 'move', pointerId: 1, x, y: from + ((to - from) * i) / steps });
    }
    platform.pointer({ type: 'up', pointerId: 1, x, y: to });
  };
  return { clock, platform, ui, pressed, find, drag };
}

describe('UiApp 滚动容器', () => {
  it('内容超出一屏时可拖动滚动，滚动到底部后能点到底部按钮', () => {
    const { clock, platform, pressed, find, drag } = setup();
    const last = find('按钮19');
    expect(last.y).toBeGreaterThan(844);
    // 慢速拖动（停住后抬起）不产生惯性
    drag(200, 700, 100, 40);
    clock.advance(200);
    drag(200, 700, 100, 40);
    clock.advance(200);
    const after = find('按钮19');
    // 已到底部：偏移被夹取，不会滚过头（底部 padding 20 + 末尾 spacer 前的 gap 10，spacer 收缩为 0）
    expect(after.y + after.h).toBeCloseTo(844 - 20 - 10, 0);
    platform.tap(after.x + 5, after.y + 5);
    expect(pressed).toEqual([19]);
  });

  it('拖动超过阈值后取消按下的按钮，不触发点击', () => {
    const { clock, pressed, find, drag } = setup();
    const b = find('按钮3');
    drag(b.x + 5, b.y + 5, b.y - 200);
    clock.advance(100);
    expect(pressed).toEqual([]);
  });

  it('快速拖动后惯性继续滚动并逐渐停止', () => {
    const { clock, find, drag } = setup();
    const before = find('按钮10').y;
    drag(200, 600, 500, 8);
    const released = find('按钮10').y;
    clock.advance(2000);
    const settled = find('按钮10').y;
    expect(released).toBeLessThan(before);
    expect(settled).toBeLessThan(released);
    expect(clock.pending()).toBe(0);
  });

  it('惯性滚动中点击只停住滚动，不触发按钮', () => {
    const { clock, platform, pressed, find, drag } = setup();
    drag(200, 600, 500, 8);
    clock.advance(50);
    const b = find('按钮8');
    platform.tap(b.x + 5, b.y + 5);
    const stoppedAt = find('按钮8').y;
    clock.advance(500);
    expect(pressed).toEqual([]);
    expect(find('按钮8').y).toBe(stoppedAt);
    platform.tap(b.x + 5, stoppedAt + 5);
    expect(pressed).toEqual([8]);
  });

  it('滚轮滚动；滚出可视区（padding 之外）的按钮不可点击', () => {
    const { clock, platform, pressed, find } = setup();
    platform.wheel({ x: 200, y: 400, deltaY: 40 });
    clock.advance(20);
    const first = find('按钮0');
    expect(first.y).toBeCloseTo(20 - 40, 0);
    // 按钮0 下半部分仍在可视区内，上半部分落在顶部 padding 中被裁剪
    platform.tap(first.x + 5, 10);
    expect(pressed).toEqual([]);
    platform.tap(first.x + 5, first.y + first.h - 5);
    expect(pressed).toEqual([0]);
  });

  it('弹窗遮挡时不滚动底层内容', () => {
    const { clock, platform, find, drag } = setup({ withModal: true });
    const before = find('按钮5').y;
    drag(200, 600, 200);
    platform.wheel({ x: 200, y: 400, deltaY: 300 });
    clock.advance(500);
    expect(find('按钮5').y).toBe(before);
  });

  it('换 key（切换页面）后滚动位置从顶部开始', () => {
    let key = 'a';
    const { clock, platform, ui, find } = setup({ key: () => key });
    platform.wheel({ x: 200, y: 400, deltaY: 300 });
    clock.advance(20);
    expect(find('按钮0').y).toBeCloseTo(-280, 0);
    key = 'b';
    ui.invalidate();
    clock.advance(20);
    expect(find('按钮0').y).toBe(20);
  });

  it('内容未超出时与 column 布局一致，flex 子项撑满', () => {
    const clock = createManualClock(0);
    const platform = createFakePlatform({ clock, random: createSeededRandom(1) });
    const ui = createUiApp(platform);
    ui.setScene({ id: 's', render: () => scroll('k', { flex: 1, padding: 20 }, [spacer(1), button('底部', { onPress: () => undefined, height: 50 })]) });
    clock.advance(20);
    const b = ui.pressables()[0]!;
    expect(b.y + b.h).toBe(844 - 20);
    platform.wheel({ x: 200, y: 400, deltaY: 100 });
    clock.advance(20);
    expect(ui.pressables()[0]!.y).toBe(b.y);
  });
});
