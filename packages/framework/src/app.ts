import type { Canvas2D, Platform, PointerInput, Unsubscribe } from '@we/platform';
import { createMeasurer, fontOf, layout, lineHeightOf, type LaidOut } from './layout';
import { column, text, theme, type BoxNode, type UINode } from './ui';

/** Scene 生命周期：enter / render / exit；退出时释放全部监听 */
export interface Scene {
  readonly id: string;
  enter?(): void;
  render(): UINode;
  exit?(): void;
}

export interface UiApp {
  setScene(scene: Scene): void;
  /** 状态变化后请求重绘（只在需要时调度帧） */
  invalidate(): void;
  toast(message: string, ms?: number): void;
  /** 倒计时等需要周期性重绘时开启 */
  setTicking(on: boolean): void;
  /** 在 render 中调用：本帧有进行中的动画，约 30fps 继续重绘；每帧需重新声明 */
  animate(): void;
  setVisible(visible: boolean): void;
  /** 测试 / 调试：最近一次布局结果中所有可点击节点 */
  pressables(): { label: string; x: number; y: number; w: number; h: number; disabled: boolean }[];
  /** 测试 / 调试：最近一次布局中按绘制顺序的全部文本 */
  texts(): string[];
  dispose(): void;
}

function roundRect(ctx: Canvas2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function gradientOf(ctx: Canvas2D, l: LaidOut, g: NonNullable<BoxNode['style']['gradient']>): Canvas2D['fillStyle'] {
  const dir = g.dir ?? 'down';
  const grad = ctx.createLinearGradient(l.x, l.y, dir === 'down' ? l.x : l.x + l.w, dir === 'right' ? l.y : l.y + l.h);
  const last = Math.max(1, g.colors.length - 1);
  g.colors.forEach((c, i) => grad.addColorStop(i / last, c));
  return grad;
}

/** 动画重绘间隔（约 30fps），兼顾流畅度与移动端耗电 */
const ANIM_FRAME_MS = 33;

const inside = (l: LaidOut, x: number, y: number): boolean => x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h;

/** 滚动容器的第 i 个子项在 y 处是否被裁掉（内容超出时，滚出可视区的部分不可见也不可点） */
const clipped = (l: LaidOut, i: number, y: number): boolean => {
  const sc = l.scroll;
  return !!sc && sc.max > 0 && i < sc.flow && (y < sc.clipY || y > sc.clipY + sc.clipH);
};

/** 拖动超过该距离（逻辑像素）才算滚动，并取消按下的按钮 */
const DRAG_SLOP = 8;
/** 惯性滚动：速度（px/ms）每毫秒的衰减系数与停止阈值 */
const FLING_DECAY = 0.997;
const FLING_MIN_SPEED = 0.02;

type Hit = { kind: 'press'; target: LaidOut } | { kind: 'blocked' } | null;

/** 按可见层级逆序命中；弹窗拦截底层点击 */
function hitTest(l: LaidOut, x: number, y: number): Hit {
  if (l.node.kind !== 'box') return null;
  const box = l.node;
  const within = inside(l, x, y);
  if (!within && !box.absolute) {
    // 子节点不会溢出父节点（absolute 覆盖父容器）
    return null;
  }
  for (let i = l.children.length - 1; i >= 0; i--) {
    if (clipped(l, i, y)) continue;
    const h = hitTest(l.children[i]!, x, y);
    if (h) return h;
  }
  if (!within) return null;
  if (box.onPress && !box.disabled) return { kind: 'press', target: l };
  if (box.blockInput) return { kind: 'blocked' };
  return null;
}

/** 找到 (x, y) 处最内层可滚动（内容超出）的容器；被弹窗遮挡时返回 blocked */
function scrollAt(l: LaidOut, x: number, y: number): LaidOut | 'blocked' | null {
  if (l.node.kind !== 'box') return null;
  const within = inside(l, x, y);
  if (!within && !l.node.absolute) return null;
  for (let i = l.children.length - 1; i >= 0; i--) {
    if (clipped(l, i, y)) continue;
    const h = scrollAt(l.children[i]!, x, y);
    if (h) return h;
  }
  if (!within) return null;
  if (l.scroll && l.scroll.max > 0) return l;
  if (l.node.blockInput) return 'blocked';
  return null;
}

function labelOf(l: LaidOut): string {
  if (l.node.kind === 'text') return l.node.text;
  return l.children.map(labelOf).filter(Boolean).join(' ');
}

export function createUiApp(platform: Platform): UiApp {
  const canvas = platform.createCanvas();
  const ctx = canvas.getContext2d();
  const measurer = createMeasurer(ctx);
  let scene: Scene | null = null;
  let tree: LaidOut | null = null;
  let frameCancel: Unsubscribe | null = null;
  let tickCancel: Unsubscribe | null = null;
  let animCancel: Unsubscribe | null = null;
  let animRequested = false;
  let ticking = false;
  let visible = true;
  let disposed = false;
  let pressed: { pointerId: number; target: LaidOut; inside: boolean } | null = null;
  const toasts: { id: number; message: string }[] = [];
  const toastTimers = new Set<Unsubscribe>();
  let toastSeq = 0;
  /** 各滚动容器的偏移与最大偏移（取自最近一次布局；布局中不再出现的容器被移除） */
  const scrolls = new Map<string, { offset: number; max: number }>();
  let drag: { pointerId: number; key: string; startY: number; startOffset: number; lastY: number; lastT: number; velocity: number; active: boolean } | null = null;
  let fling: { key: string; velocity: number; lastT: number } | null = null;

  /** 设置滚动偏移（夹取到合法范围）；返回是否发生变化 */
  const scrollTo = (key: string, offset: number): boolean => {
    const sc = scrolls.get(key);
    if (!sc) return false;
    const next = Math.min(sc.max, Math.max(0, offset));
    if (next === sc.offset) return false;
    sc.offset = next;
    invalidate();
    return true;
  };

  /** 惯性滚动：在每帧绘制前推进；越界或速度衰减到阈值以下时停止 */
  const advanceFling = (): void => {
    if (!fling) return;
    const now = platform.clock.now();
    const dt = Math.min(64, now - fling.lastT);
    fling.lastT = now;
    fling.velocity *= FLING_DECAY ** dt;
    const sc = scrolls.get(fling.key);
    if (!sc || Math.abs(fling.velocity) < FLING_MIN_SPEED || !scrollTo(fling.key, sc.offset + fling.velocity * dt)) fling = null;
  };

  /** 布局后同步滚动容器：记录夹取后的偏移，移除已不在界面上的容器 */
  const syncScrolls = (root: LaidOut): void => {
    const seen = new Set<string>();
    const walk = (l: LaidOut): void => {
      if (l.scroll) {
        seen.add(l.scroll.key);
        scrolls.set(l.scroll.key, { offset: l.scroll.offset, max: l.scroll.max });
      }
      l.children.forEach(walk);
    };
    walk(root);
    for (const key of scrolls.keys()) if (!seen.has(key)) scrolls.delete(key);
  };

  const paint = (l: LaidOut): void => {
    const n = l.node;
    if (n.kind === 'text') {
      ctx.font = fontOf(n);
      ctx.fillStyle = n.style.color ?? theme.text;
      ctx.textBaseline = 'top';
      const align = n.style.align ?? 'left';
      ctx.textAlign = align;
      const lh = lineHeightOf(n);
      const size = n.style.size ?? 16;
      const ax = align === 'center' ? l.x + l.w / 2 : align === 'right' ? l.x + l.w : l.x;
      if (n.style.glow) {
        ctx.save();
        ctx.shadowColor = n.style.glow;
        ctx.shadowBlur = Math.max(6, size * 0.6);
      }
      (l.lines ?? []).forEach((line, i) => ctx.fillText(line, ax, l.y + i * lh + (lh - size) / 2));
      if (n.style.glow) ctx.restore();
      return;
    }
    const s = n.style;
    const alpha = s.opacity ?? 1;
    const scale = s.scale ?? 1;
    const transformed = scale !== 1 || !!s.offsetX || !!s.offsetY;
    const saved = alpha !== 1 || transformed;
    if (saved) ctx.save();
    if (alpha !== 1) ctx.globalAlpha *= alpha;
    if (transformed) {
      const cx = l.x + l.w / 2;
      const cy = l.y + l.h / 2;
      ctx.translate(cx + (s.offsetX ?? 0), cy + (s.offsetY ?? 0));
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
    }
    const isPressed = pressed && pressed.inside && pressed.target === l;
    const fill = isPressed && n.pressedBg ? n.pressedBg : s.gradient ? gradientOf(ctx, l, s.gradient) : s.bg;
    if (fill) {
      if (s.shadow) {
        ctx.save();
        ctx.shadowColor = s.shadow.color;
        ctx.shadowBlur = s.shadow.blur;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = s.shadow.y ?? 0;
      }
      ctx.fillStyle = fill;
      roundRect(ctx, l.x, l.y, l.w, l.h, s.radius ?? 0);
      ctx.fill();
      if (s.shadow) ctx.restore();
    }
    if (s.borderColor && (s.borderWidth ?? 0) > 0) {
      ctx.strokeStyle = s.borderColor;
      ctx.lineWidth = s.borderWidth!;
      const bw = s.borderWidth! / 2;
      roundRect(ctx, l.x + bw, l.y + bw, l.w - 2 * bw, l.h - 2 * bw, s.radius ?? 0);
      ctx.stroke();
    }
    const sc = l.scroll;
    if (sc && sc.max > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(l.x, sc.clipY, l.w, sc.clipH);
      ctx.clip();
      for (let i = 0; i < sc.flow; i++) {
        const c = l.children[i]!;
        // 完全滚出可视区的子项跳过绘制
        if (c.y + c.h >= sc.clipY && c.y <= sc.clipY + sc.clipH) paint(c);
      }
      ctx.restore();
      l.children.slice(sc.flow).forEach(paint);
    } else l.children.forEach(paint);
    if (saved) ctx.restore();
  };

  const toastLayer = (): BoxNode | null =>
    toasts.length === 0
      ? null
      : {
          kind: 'box',
          dir: 'column',
          absolute: true,
          style: { justify: 'end', align: 'center', padding: [0, 24, 96, 24], gap: 8 },
          children: toasts.map((t) =>
            column({ bg: 'rgba(20,18,28,0.94)', radius: 10, padding: [10, 16, 10, 16], borderColor: theme.border, borderWidth: 1 }, [
              text(t.message, { size: 15, align: 'center' }),
            ]),
          ),
        };

  const draw = (): void => {
    frameCancel = null;
    if (disposed || !visible || !scene) return;
    const vp = platform.viewport();
    if (canvas.width !== Math.round(vp.width * vp.pixelRatio)) canvas.width = Math.round(vp.width * vp.pixelRatio);
    if (canvas.height !== Math.round(vp.height * vp.pixelRatio)) canvas.height = Math.round(vp.height * vp.pixelRatio);
    ctx.setTransform(vp.pixelRatio, 0, 0, vp.pixelRatio, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, vp.width, vp.height);
    animRequested = false;
    advanceFling();
    const root = scene.render();
    const t = toastLayer();
    const full: BoxNode = {
      kind: 'box',
      dir: 'overlay',
      style: {},
      children: t ? [root, t] : [root],
    };
    const prevPressed = pressed;
    tree = layout(measurer, full, 0, 0, vp.width, vp.height, (key) => scrolls.get(key)?.offset ?? 0);
    syncScrolls(tree);
    if (prevPressed) {
      // 重绘后节点对象变化：按位置重新匹配按下的目标
      const h = hitTest(tree, prevPressed.target.x + 1, prevPressed.target.y + 1);
      pressed = h?.kind === 'press' ? { ...prevPressed, target: h.target } : null;
    }
    paint(tree);
    if (fling) invalidate();
    if (animRequested && !animCancel) {
      animCancel = platform.clock.setTimeout(() => {
        animCancel = null;
        invalidate();
      }, ANIM_FRAME_MS);
    }
  };

  const invalidate = (): void => {
    if (disposed || frameCancel || !visible) return;
    frameCancel = platform.requestFrame(draw);
  };

  const tick = (): void => {
    tickCancel = null;
    if (!ticking || disposed) return;
    invalidate();
    tickCancel = platform.clock.setTimeout(tick, 500);
  };

  /**
   * 拖动滚动：按下时记录所在滚动容器，移动超过阈值后接管手势并取消按钮按下态。
   * 返回 true 表示按下只用于停住惯性滚动，不再触发按钮。
   */
  const onDrag = (e: PointerInput): boolean => {
    const now = platform.clock.now();
    if (e.type === 'down') {
      const stopped = fling !== null;
      fling = null;
      if (drag || !tree) return stopped;
      const target = scrollAt(tree, e.x, e.y);
      if (target && target !== 'blocked') {
        const key = target.scroll!.key;
        drag = { pointerId: e.pointerId, key, startY: e.y, startOffset: scrolls.get(key)?.offset ?? 0, lastY: e.y, lastT: now, velocity: 0, active: false };
      }
      return stopped;
    }
    if (!drag || drag.pointerId !== e.pointerId) return false;
    if (e.type === 'move') {
      if (!drag.active && Math.abs(e.y - drag.startY) > DRAG_SLOP) {
        drag.active = true;
        if (pressed?.pointerId === e.pointerId) {
          pressed = null;
          invalidate();
        }
      }
      if (!drag.active) return false;
      const dt = now - drag.lastT;
      if (dt > 0) drag.velocity = 0.8 * ((drag.lastY - e.y) / dt) + 0.2 * drag.velocity;
      drag.lastY = e.y;
      drag.lastT = now;
      scrollTo(drag.key, drag.startOffset - (e.y - drag.startY));
      return false;
    }
    // 手指停住一段时间后再抬起，不产生惯性
    if (e.type === 'up' && drag.active && now - drag.lastT < 80 && Math.abs(drag.velocity) >= FLING_MIN_SPEED) {
      fling = { key: drag.key, velocity: drag.velocity, lastT: now };
      invalidate();
    }
    drag = null;
    return false;
  };

  const onPointer = (e: PointerInput): void => {
    if (!tree || !visible) return;
    const stoppedFling = onDrag(e);
    if (e.type === 'down') {
      if (pressed || stoppedFling) return;
      const h = hitTest(tree, e.x, e.y);
      if (h?.kind === 'press') {
        pressed = { pointerId: e.pointerId, target: h.target, inside: true };
        invalidate();
      }
      return;
    }
    if (!pressed || pressed.pointerId !== e.pointerId) return;
    if (e.type === 'move') {
      const now = inside(pressed.target, e.x, e.y);
      if (now !== pressed.inside) {
        pressed.inside = now;
        invalidate();
      }
      return;
    }
    const p = pressed;
    pressed = null;
    invalidate();
    if (e.type === 'up' && inside(p.target, e.x, e.y)) {
      const node = p.target.node;
      if (node.kind === 'box' && node.onPress && !node.disabled) node.onPress();
    }
  };

  const onWheel = (e: { x: number; y: number; deltaY: number }): void => {
    if (!tree || !visible) return;
    const target = scrollAt(tree, e.x, e.y);
    if (!target || target === 'blocked') return;
    fling = null;
    const key = target.scroll!.key;
    scrollTo(key, (scrolls.get(key)?.offset ?? 0) + e.deltaY);
  };

  const offs: Unsubscribe[] = [platform.onPointer(onPointer), platform.onWheel(onWheel), platform.onResize(() => invalidate())];

  return {
    setScene(next) {
      if (scene === next) return;
      scene?.exit?.();
      scene = next;
      pressed = null;
      drag = null;
      fling = null;
      scene.enter?.();
      invalidate();
    },
    invalidate,
    toast(message, ms = 2200) {
      const id = ++toastSeq;
      toasts.push({ id, message });
      if (toasts.length > 3) toasts.shift();
      const cancel = platform.clock.setTimeout(() => {
        toastTimers.delete(cancel);
        const i = toasts.findIndex((t) => t.id === id);
        if (i >= 0) toasts.splice(i, 1);
        invalidate();
      }, ms);
      toastTimers.add(cancel);
      invalidate();
    },
    setTicking(on) {
      if (on === ticking) return;
      ticking = on;
      if (on) tick();
      else {
        tickCancel?.();
        tickCancel = null;
      }
    },
    animate() {
      animRequested = true;
    },
    setVisible(v) {
      visible = v;
      if (v) invalidate();
      else {
        frameCancel?.();
        frameCancel = null;
        animCancel?.();
        animCancel = null;
        pressed = null;
        drag = null;
        fling = null;
      }
    },
    pressables() {
      const out: ReturnType<UiApp['pressables']> = [];
      const walk = (l: LaidOut): void => {
        if (l.node.kind === 'box' && l.node.onPress) out.push({ label: labelOf(l), x: l.x, y: l.y, w: l.w, h: l.h, disabled: !!l.node.disabled });
        l.children.forEach(walk);
      };
      if (tree) walk(tree);
      return out;
    },
    texts() {
      const out: string[] = [];
      const walk = (l: LaidOut): void => {
        if (l.node.kind === 'text') out.push(l.node.text);
        l.children.forEach(walk);
      };
      if (tree) walk(tree);
      return out;
    },
    dispose() {
      disposed = true;
      scene?.exit?.();
      scene = null;
      frameCancel?.();
      tickCancel?.();
      animCancel?.();
      toastTimers.forEach((c) => c());
      offs.forEach((off) => off());
    },
  };
}
