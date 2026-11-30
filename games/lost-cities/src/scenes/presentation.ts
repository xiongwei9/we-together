import { button, column, easeOutBack, easeOutCubic, pressable, pulse, row, scroll, spacer, stack, text, type UINode } from '@we/framework';
import type { GamePresentation, GameSceneContext } from '@we/game-app';
import { canAppend, scoreColumn } from '../rules/cards';
import { COLORS, type Card, type Color, type LostCitiesAction, type LostCitiesPlayerView, type PlayerPublicView, type VisibleMove } from '../rules/types';

type Box = ReturnType<typeof column>;
type BoxStyle = Box['style'];

/**
 * 每次渲染的动画助手。动画全部由 ctx.now 与 ctx.track 的变化时间推导，不保存额外状态；
 * 只要本帧有进行中的动画就调用 ctx.animate() 继续按帧重绘，动画结束后回到按需重绘。
 */
interface Fx {
  /** 从 since 起（可延迟 delay）经过 duration 的进度 0→1；旧状态（since 为 -Infinity）直接返回 1 */
  t(since: number, duration: number, delay?: number): number;
  /** 呼吸脉冲 0↔1，持续动画；只用于当前玩家可操作的元素 */
  breathe(period?: number): number;
}

type Ctx = GameSceneContext & { view: LostCitiesPlayerView; fx: Fx };

function createFx(ctx: GameSceneContext): { fx: Fx; flush(): void } {
  let active = false;
  return {
    fx: {
      t(since, duration, delay = 0) {
        if (since === -Infinity) return 1;
        const p = (ctx.now - since - delay) / duration;
        if (p < 1) active = true;
        return p <= 0 ? 0 : p >= 1 ? 1 : p;
      },
      breathe(period = 1600) {
        active = true;
        return pulse(ctx.now, period);
      },
    },
    flush: () => {
      if (active) ctx.animate();
    },
  };
}

/** 合并绘制样式（位移、缩放、透明度、投影），不改变布局 */
const styled = (node: Box, patch: BoxStyle): Box => ({ ...node, style: { ...node.style, ...patch } });

/** 变化时弹一下：scale 从 1+amount 回落到 1 */
const popScale = (t: number, amount = 0.12): number => 1 + amount * (1 - easeOutCubic(t));

/** 入场：自下而上淡入 */
const enter = (t: number, dy = 24): BoxStyle => ({ offsetY: dy * (1 - easeOutCubic(t)), opacity: easeOutCubic(t) });

// ---- 视觉主题：夜色探险 --------------------------------------------------------

const GOLD = '#e9c46a';
const GOLD_GLOW = 'rgba(233,196,106,0.75)';
const INK = '#f4ead5';
const MUTED = '#93a5ad';
const DROP = 'rgba(0,0,0,0.55)';
const BG_GRADIENT = ['#0a1820', '#122029', '#1c1712'] as const;
const PANEL_GRADIENT = ['rgba(38,62,70,0.55)', 'rgba(16,26,32,0.65)'] as const;
const PANEL_BORDER = 'rgba(233,196,106,0.16)';

const COLOR_NAME: Record<Color, string> = { red: '红', yellow: '黄', blue: '蓝', green: '绿', white: '白' };
/** 五条探险路线：火山、沙漠、海洋、丛林、雪山 */
const COLOR_ICON: Record<Color, string> = { red: '🌋', yellow: '🏜️', blue: '🌊', green: '🌿', white: '🏔️' };
/** 卡面三段渐变：高光 → 本色 → 暗部 */
const COLOR_SHADES: Record<Color, readonly [string, string, string]> = {
  red: ['#ff9384', '#d9483b', '#741a14'],
  yellow: ['#ffe39a', '#e0a82e', '#83540a'],
  blue: ['#93c8ff', '#3b7fd6', '#14336a'],
  green: ['#93e4b4', '#2f9a64', '#0f4429'],
  white: ['#ffffff', '#d6d2e2', '#837d98'],
};
const COLOR_FG: Record<Color, string> = { red: '#ffffff', yellow: '#2a1a00', blue: '#ffffff', green: '#ffffff', white: '#1f1b2e' };

function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
const base = (c: Color): string => COLOR_SHADES[c][1];

/** 可操作元素的呼吸金光 */
const goldPulse = (ctx: Ctx, blur = 12): NonNullable<BoxStyle['shadow']> => ({ color: GOLD_GLOW, blur: blur * (0.6 + 0.9 * ctx.fx.breathe()) });

/** 刚发生变化的元素：本色闪光，随进度衰减 */
const flash = (color: string, t: number): BoxStyle['shadow'] => (t < 1 ? { color: rgba(color, 0.9 * (1 - t)), blur: 22 } : undefined);

const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
const cardLabel = (c: Card): string => (c.value === null ? '握' : String(c.value));
const cardName = (c: Card): string => `${COLOR_NAME[c.color]}${c.value === null ? '握手' : c.value}`;
const submit = (ctx: Ctx, action: LostCitiesAction): void => void ctx.send(action);

/** 手牌排序：按颜色，同色握手牌在前、数字递增 */
const sortHand = (hand: readonly Card[]): Card[] =>
  [...hand].sort((a, b) => COLORS.indexOf(a.color) - COLORS.indexOf(b.color) || (a.value ?? 0) - (b.value ?? 0));

function meAndOpponent(v: LostCitiesPlayerView): { me: PlayerPublicView; opp: PlayerPublicView } {
  const myId = v.me?.playerId ?? v.players[0]!.playerId;
  return { me: v.players.find((p) => p.playerId === myId)!, opp: v.players.find((p) => p.playerId !== myId)! };
}

/** 弃牌暗置：他人弃出的牌只显示颜色 */
const moveCard = (m: VisibleMove): string => (m.card ? cardName(m.card) : `一张${COLOR_NAME[m.color]}牌`);

function moveText(ctx: Ctx, m: VisibleMove): string {
  const who = m.playerId === ctx.view.me?.playerId ? '我' : ctx.nameOf(m.playerId);
  const place = `${m.kind === 'play' ? '打出' : '弃掉'} ${moveCard(m)}`;
  const draw = m.draw === null ? '' : m.draw === 'deck' ? '，抽牌堆' : `，拿${COLOR_NAME[m.draw]}弃牌`;
  return `${who}：${place}${draw}${m.auto ? '（超时代操作）' : ''}`;
}

// ---- 通用部件 -----------------------------------------------------------------

/** 页面根容器：内容超出一屏时可上下滚动；key 区分页面 */
function screen(ctx: Ctx, key: string, gap: number, children: readonly (UINode | null)[]): Box {
  return scroll(`lost-cities:${key}`, { flex: 1, padding: [ctx.safeArea.top + 10, 12, ctx.safeArea.bottom + 12, 12], gap, gradient: { colors: BG_GRADIENT } }, children);
}

function panel(children: readonly (UINode | null)[], style: BoxStyle = {}): Box {
  return column({ gap: 8, padding: 10, radius: 16, gradient: { colors: PANEL_GRADIENT }, borderColor: PANEL_BORDER, borderWidth: 1, shadow: { color: DROP, blur: 12, y: 4 }, ...style }, children);
}

function pill(label: string, color: string, bold = false): UINode {
  return row({ height: 20, padding: [0, 7, 0, 7], radius: 10, bg: 'rgba(255,255,255,0.06)', borderColor: rgba('#ffffff', 0.08), borderWidth: 1 }, [
    text(label, { size: 11, color, weight: bold ? 'bold' : 'normal', maxLines: 1 }),
  ]);
}

/** 金色主按钮：可点击时呼吸发光，无操作时置灰 */
function goldButton(ctx: Ctx, label: string, onPress: (() => void) | undefined, opts: { flex?: number; height?: number } = {}): UINode {
  const node = row(
    {
      flex: opts.flex,
      height: opts.height ?? 46,
      radius: 14,
      justify: 'center',
      padding: [0, 14, 0, 14],
      gradient: { colors: ['#f8dc8f', '#e2b04f', '#a77624'] },
      borderColor: 'rgba(255,240,200,0.6)',
      borderWidth: 1,
      shadow: onPress ? goldPulse(ctx, 14) : undefined,
      opacity: onPress ? 1 : 0.4,
    },
    [text(label, { size: 16, weight: 'bold', color: '#2a1a00', align: 'center', maxLines: 1 })],
  );
  return pressable(node, onPress, { pressedBg: '#c4923a' });
}

/** 进度条：ratio ∈ [0, 1] */
function bar(ratio: number, color: string, height = 4): UINode {
  const r = Math.max(0, Math.min(1, ratio));
  return row({ height, radius: height / 2, bg: 'rgba(255,255,255,0.08)' }, [
    column({ flex: r, height, radius: height / 2, bg: color, shadow: r > 0 ? { color, blur: 6 } : undefined }, []),
    column({ flex: 1 - r }, []),
  ]);
}

// ---- 卡牌与区域 -------------------------------------------------------------

/**
 * 手牌：渐变卡面 + 内框，选中时抬高并呼吸发光；只含一个文本节点（牌面）。
 * enterT：新到手的牌自下而上发入；selT：选中瞬间回弹。
 */
function cardTile(ctx: Ctx, c: Card, opts: { selected: boolean; enterT: number; selT: number; onPress?: () => void }): UINode {
  const wager = c.value === null;
  const face = column(
    {
      flex: 1,
      height: opts.selected ? 88 : 74,
      radius: 9,
      padding: 3,
      gradient: { colors: COLOR_SHADES[c.color], dir: 'diagonal' },
      borderColor: opts.selected ? GOLD : 'rgba(255,255,255,0.4)',
      borderWidth: opts.selected ? 2 : 1,
      shadow: opts.selected ? goldPulse(ctx, 18) : opts.enterT < 1 ? { color: GOLD_GLOW, blur: 16 * (1 - opts.enterT) } : { color: DROP, blur: 6, y: 3 },
      ...enter(opts.enterT, 46),
      ...(opts.selected && opts.selT < 1 ? { offsetY: 14 * (1 - easeOutBack(opts.selT)), scale: 1 + 0.06 * Math.sin(Math.PI * opts.selT) } : {}),
    },
    [
      column({ flex: 1, radius: 6, align: 'center', justify: 'center', borderColor: wager ? GOLD : rgba('#ffffff', 0.35), borderWidth: wager ? 1.5 : 1, bg: wager ? 'rgba(0,0,0,0.22)' : undefined }, [
        text(cardLabel(c), { size: wager ? 22 : 26, weight: 'bold', color: wager ? GOLD : COLOR_FG[c.color], align: 'center', glow: wager ? GOLD_GLOW : 'rgba(0,0,0,0.45)' }),
      ]),
    ],
  );
  return pressable(face, opts.onPress, { pressedBg: COLOR_SHADES[c.color][2] });
}

/** 一名玩家的五列探险：图标 + 本列预估分、握手倍数、数字序列、回本进度（数字和达到 20）；新打入的牌让该列弹起闪光 */
function expeditionRow(ctx: Ctx, p: PlayerPublicView, opts: { highlight?: Color | null; onPress?: (c: Color) => void } = {}): UINode {
  return row(
    { gap: 5, align: 'stretch' },
    COLORS.map((color) => {
      const col = p.expeditions[color];
      const wagers = col.filter((c) => c.value === null).length;
      const nums = col.filter((c) => c.value !== null).map((c) => c.value);
      const scored = col.length ? scoreColumn(col) : null;
      const lit = opts.highlight === color;
      const t = ctx.fx.t(ctx.track(`exp:${p.playerId}:${color}`, col.length).since, 650);
      const box = column(
        {
          flex: 1,
          minHeight: 80,
          radius: 10,
          padding: [6, 3, 6, 3],
          gap: 3,
          gradient: { colors: [rgba(base(color), col.length ? 0.34 : 0.14), 'rgba(12,20,26,0.85)'] },
          borderColor: lit ? GOLD : rgba(base(color), col.length ? 0.6 : 0.28),
          borderWidth: lit ? 2 : 1,
          shadow: lit ? goldPulse(ctx, 16) : flash(base(color), t),
          scale: popScale(t, 0.1),
        },
        [
          text(COLOR_ICON[color], { size: 14, align: 'center' }),
          text(scored ? signed(scored.score) : COLOR_NAME[color], {
            size: 14,
            weight: 'bold',
            align: 'center',
            color: !scored ? MUTED : scored.score >= 0 ? '#7ee2a8' : '#ff8a7a',
            glow: scored ? (scored.score >= 0 ? 'rgba(126,226,168,0.6)' : 'rgba(255,138,122,0.55)') : undefined,
          }),
          wagers ? text(`握×${wagers}`, { size: 11, weight: 'bold', align: 'center', color: GOLD }) : null,
          nums.length ? text(nums.join(' '), { size: 12, align: 'center', color: INK, maxLines: 3 }) : null,
          spacer(1),
          scored ? bar(scored.sum / 20, scored.sum >= 20 ? '#5fd394' : base(color)) : null,
          col.length >= 8 ? text('+20', { size: 10, weight: 'bold', align: 'center', color: GOLD, glow: GOLD_GLOW }) : null,
        ],
      );
      return pressable(box, opts.onPress ? () => opts.onPress!(color) : undefined, { pressedBg: rgba(base(color), 0.4) });
    }),
  );
}

/** 抽牌堆 + 五个弃牌堆（暗置，只显示张数）；抽牌阶段可点击的堆呼吸发光，张数变化时弹一下 */
function pilesRow(ctx: Ctx, opts: { discardTarget?: Color | null; onDiscard?: () => void }): UINode {
  const v = ctx.view;
  const drawing = v.pendingAction === 'draw';
  const canTake = (c: Color): boolean => drawing && v.discardCounts[c] > 0 && v.blockedDiscard !== c;
  const low = v.deckCount <= 5;
  const deckT = ctx.fx.t(ctx.track('deck', v.deckCount).since, 450);
  const deck = pressable(
    column(
      {
        flex: 1.25,
        height: 66,
        radius: 10,
        align: 'center',
        justify: 'center',
        gradient: { colors: ['#34505c', '#16252d', '#0b1419'], dir: 'diagonal' },
        borderColor: drawing ? GOLD : 'rgba(233,196,106,0.4)',
        borderWidth: drawing ? 2 : 1,
        shadow: drawing ? goldPulse(ctx, 18) : (flash(GOLD, deckT) ?? { color: DROP, blur: 8, y: 4 }),
        scale: popScale(deckT, 0.08),
      },
      [
        text('牌堆', { size: 11, color: GOLD, align: 'center' }),
        text(String(v.deckCount), { size: 22, weight: 'bold', align: 'center', color: low ? '#ff8a7a' : INK, glow: low ? 'rgba(255,138,122,0.7)' : undefined }),
      ],
    ),
    drawing ? () => submit(ctx, { type: 'DRAW', source: 'deck' }) : undefined,
    { pressedBg: '#22343d' },
  );
  const piles = COLORS.map((color) => {
    const count = v.discardCounts[color];
    const take = canTake(color);
    const target = opts.discardTarget === color;
    const press = take ? () => submit(ctx, { type: 'DRAW', source: color }) : target ? opts.onDiscard : undefined;
    const lit = take || target;
    const t = ctx.fx.t(ctx.track(`pile:${color}`, count).since, 550);
    // 牌背：本色渐变 + 张数，不显示牌面；张数越多投影越厚
    const box = column(
      {
        flex: 1,
        height: 66,
        radius: 10,
        align: 'center',
        justify: 'center',
        gap: 1,
        gradient: count ? { colors: [COLOR_SHADES[color][1], COLOR_SHADES[color][2]], dir: 'diagonal' } : { colors: [rgba(base(color), 0.12), 'rgba(0,0,0,0.2)'] },
        borderColor: lit ? GOLD : count ? 'rgba(255,255,255,0.35)' : rgba(base(color), 0.45),
        borderWidth: lit ? 2 : 1,
        shadow: lit ? goldPulse(ctx, 16) : (flash(base(color), t) ?? (count ? { color: DROP, blur: 4, y: Math.min(count, 6) } : undefined)),
        // 只对正在抽牌的玩家置灰刚弃的牌
        opacity: drawing && v.blockedDiscard === color ? 0.35 : 1,
        scale: popScale(t, 0.14),
        offsetY: t < 1 ? -8 * Math.sin(Math.PI * t) : 0,
      },
      [
        text(COLOR_ICON[color], { size: 13, align: 'center' }),
        text(count ? `${count} 张` : '弃', { size: 12, weight: 'bold', color: count ? COLOR_FG[color] : MUTED, align: 'center' }),
      ],
    );
    return pressable(box, press, { pressedBg: COLOR_SHADES[color][2] });
  });
  return row({ gap: 5 }, [deck, ...piles]);
}

function playerLine(ctx: Ctx, p: PlayerPublicView, label: string, turnT: number): UINode {
  const v = ctx.view;
  const active = v.current === p.playerId && (v.phase === 'play' || v.phase === 'draw');
  const initial = [...ctx.nameOf(p.playerId)][0] ?? '?';
  return row({ gap: 6, height: 26 }, [
    column(
      {
        width: 24,
        height: 24,
        radius: 12,
        align: 'center',
        justify: 'center',
        gradient: { colors: active ? ['#f8dc8f', '#b8862f'] : ['#4a5a62', '#26323a'] },
        shadow: active ? { color: GOLD_GLOW, blur: 12 } : undefined,
        scale: active ? 1 + 0.35 * Math.sin(Math.PI * turnT) : 1,
      },
      [text(initial, { size: 12, weight: 'bold', color: active ? '#2a1a00' : INK, align: 'center' })],
    ),
    text(label, { size: 14, weight: 'bold', flex: 1, maxLines: 1, color: active ? GOLD : INK, glow: active ? GOLD_GLOW : undefined }),
    pill(`手牌 ${p.handCount}`, MUTED),
    pill(`本轮 ${signed(p.roundScore)}`, p.roundScore >= 0 ? '#7ee2a8' : '#ff8a7a', true),
    pill(`累计 ${p.total}`, GOLD, true),
  ]);
}

function topBar(ctx: Ctx, turnT: number): UINode {
  const v = ctx.view;
  const secs = ctx.remainingMs !== null ? Math.ceil(ctx.remainingMs / 1000) : null;
  const myTurn = v.current === v.me?.playerId;
  const urgent = secs !== null && secs <= 5 && !ctx.paused;
  return row({ gap: 8, height: 46 }, [
    column({ flex: 1, gap: 2 }, [
      row({}, [pill(`第 ${v.round}/${v.rules.rounds} 轮`, GOLD)]),
      row({ ...enter(turnT, 10) }, [
        text(v.phase === 'round-end' ? '本轮结算' : myTurn ? (v.phase === 'play' ? '我的回合 · 出牌' : '我的回合 · 抽牌') : '对手回合', {
          size: 18,
          weight: 'bold',
          maxLines: 1,
          color: myTurn ? GOLD : INK,
          glow: myTurn ? GOLD_GLOW : undefined,
        }),
      ]),
    ]),
    secs !== null
      ? column(
          {
            width: 44,
            height: 44,
            radius: 22,
            align: 'center',
            justify: 'center',
            gradient: { colors: urgent ? ['#ff8a7a', '#8e2219'] : ['#2c434d', '#121d23'] },
            borderColor: urgent ? '#ffb3a8' : GOLD,
            borderWidth: 1.5,
            shadow: { color: urgent ? 'rgba(255,110,90,0.8)' : 'rgba(233,196,106,0.45)', blur: 12 },
            // 最后 5 秒心跳
            scale: urgent ? 1 + 0.1 * ctx.fx.breathe(1000) : 1,
          },
          [text(`${secs}s`, { size: 15, weight: 'bold', color: urgent ? '#ffffff' : GOLD, align: 'center' })],
        )
      : null,
    button('认输', { onPress: () => ctx.setLocal({ confirmResign: true }), variant: 'ghost', height: 34, size: 13 }),
  ]);
}

/** 回合倒计时条 */
function timerBar(ctx: Ctx): UINode | null {
  if (ctx.remainingMs === null || ctx.view.phase === 'round-end') return null;
  const ratio = ctx.remainingMs / (ctx.view.rules.turnSec * 1000);
  return bar(ratio, ctx.remainingMs <= 5000 ? '#ff6e5a' : GOLD, 3);
}

/** 轮到我出牌时，屏幕中部弹出横幅后淡出；不拦截点击 */
function turnBanner(t: number): Box | null {
  if (t >= 1) return null;
  const inT = Math.min(1, t / 0.2);
  const outT = t > 0.72 ? (t - 0.72) / 0.28 : 0;
  return {
    ...column({ justify: 'center', align: 'center', padding: [0, 0, 120, 0] }, [
      row(
        {
          height: 54,
          radius: 27,
          padding: [0, 30, 0, 30],
          gradient: { colors: ['rgba(60,46,16,0.95)', 'rgba(20,28,32,0.95)'] },
          borderColor: GOLD,
          borderWidth: 1.5,
          shadow: { color: GOLD_GLOW, blur: 28 },
          scale: 0.6 + 0.4 * easeOutBack(inT),
          offsetY: -16 * easeOutCubic(outT),
          opacity: Math.min(easeOutCubic(inT), 1 - outT),
        },
        [text('⚑ 轮到你了', { size: 22, weight: 'bold', color: GOLD, glow: GOLD_GLOW })],
      ),
    ]),
    absolute: true,
  };
}

function commandBar(ctx: Ctx): UINode | null {
  const last = [...ctx.commands].reverse().find((c) => c.kind === 'game');
  if (!last) return null;
  if (last.status === 'pending') return text('提交中…', { align: 'center', color: MUTED, size: 13 });
  if (last.status === 'failed') return button('网络失败，点击重试', { onPress: () => ctx.retry(last.commandId), variant: 'danger', height: 40, size: 15 });
  return null;
}

// ---- 对局 -----------------------------------------------------------------

function selectedCard(ctx: Ctx): Card | null {
  const id = ctx.local.sel as string | undefined;
  return ctx.view.me?.hand.find((c) => c.id === id) ?? null;
}

function playHint(me: PlayerPublicView, c: Card): string | null {
  const col = me.expeditions[c.color];
  if (canAppend(col, c)) return null;
  const last = col[col.length - 1]!;
  if (c.value === null) return '握手牌只能放在数字牌之前';
  return `${COLOR_NAME[c.color]}探险已到 ${last.value}，只能打更大的数字`;
}

const hintText = (s: string, color = MUTED): UINode => text(s, { size: 13, color, align: 'center' });

function actionArea(ctx: Ctx, me: PlayerPublicView): UINode {
  const v = ctx.view;
  if (ctx.local.confirmResign) {
    return column({ gap: 8 }, [
      hintText('认输后本场比赛直接判负', '#ff8a7a'),
      row({ gap: 10 }, [
        button('确认认输', { onPress: () => submit(ctx, { type: 'RESIGN' }), variant: 'danger', flex: 1, height: 46 }),
        button('取消', { onPress: () => ctx.setLocal({ confirmResign: false }), variant: 'secondary', width: 90, height: 46 }),
      ]),
    ]);
  }
  if (v.pendingAction === 'draw') {
    return column({ gap: 8 }, [
      hintText(v.blockedDiscard ? `点击牌堆，或盲抽某色弃牌堆顶（本回合不能拿回刚弃的${COLOR_NAME[v.blockedDiscard]}牌）` : '点击牌堆，或盲抽某色弃牌堆顶'),
      goldButton(ctx, '抽牌堆', () => submit(ctx, { type: 'DRAW', source: 'deck' })),
    ]);
  }
  if (v.pendingAction !== 'play') {
    const m = v.pendingMove;
    return column({ height: 74, justify: 'center' }, [hintText(m ? `对手已${m.kind === 'play' ? '打出' : '弃掉'} ${moveCard(m)}，正在抽牌` : '等待对手出牌…', MUTED)]);
  }
  const sel = selectedCard(ctx);
  if (!sel) return column({ height: 74, justify: 'center' }, [hintText('选择一张手牌：打入自己的探险列，或弃到同色弃牌堆')]);
  const hint = playHint(me, sel);
  const send = (action: LostCitiesAction): void => {
    ctx.setLocal({ sel: null });
    submit(ctx, action);
  };
  return column({ gap: 8 }, [
    hintText(hint ?? `已选 ${COLOR_ICON[sel.color]} ${cardName(sel)}`, hint ? '#ff8a7a' : INK),
    row({ gap: 10 }, [
      goldButton(ctx, '打入探险', hint ? undefined : () => send({ type: 'PLAY', cardId: sel.id }), { flex: 1 }),
      button(`弃到${COLOR_NAME[sel.color]}弃牌堆`, { onPress: () => send({ type: 'DISCARD', cardId: sel.id }), variant: 'secondary', flex: 1, height: 46, size: 15 }),
    ]),
  ]);
}

/** 手牌行：新到手的牌（含每轮重新发牌）依次发入 */
function handRow(ctx: Ctx, hand: readonly Card[], sel: Card | null, playing: boolean): UINode {
  const ids = hand.map((c) => c.id).join(',');
  const tracked = ctx.track('hand', ids);
  const before = new Set(tracked.previous?.split(',') ?? []);
  const fresh = tracked.previous === undefined ? [] : hand.filter((c) => !before.has(c.id)).map((c) => c.id);
  const selT = ctx.fx.t(ctx.track('sel', sel?.id ?? null).since, 320);
  return row(
    { gap: 4, height: 92, align: 'end', padding: [0, 2, 0, 2] },
    hand.map((c) => {
      const k = fresh.indexOf(c.id);
      const enterT = k < 0 ? 1 : ctx.fx.t(tracked.since, 420, k * 70);
      return cardTile(ctx, c, { selected: sel?.id === c.id, enterT, selT, onPress: playing ? () => ctx.setLocal({ sel: sel?.id === c.id ? null : c.id }) : undefined });
    }),
  );
}

function boardScreen(ctx: Ctx): UINode {
  const v = ctx.view;
  const { me, opp } = meAndOpponent(v);
  const playing = v.pendingAction === 'play' && !ctx.local.confirmResign;
  const sel = playing ? selectedCard(ctx) : null;
  const canPlaySel = !!sel && canAppend(me.expeditions[sel.color], sel);
  const send = (action: LostCitiesAction): void => {
    ctx.setLocal({ sel: null });
    submit(ctx, action);
  };
  const last = v.pendingMove ?? v.moves[v.moves.length - 1] ?? null;
  const lastText = last ? `上一步 ${moveText(ctx, last)}` : `${ctx.nameOf(v.starter)} 先手`;
  const lastT = ctx.fx.t(ctx.track('last', `${v.moves.length}|${lastText}`).since, 400);
  // 每次换人：标题与头像弹一下；轮到我出牌时再弹出横幅
  const turnT = ctx.fx.t(ctx.track('turn', `${v.round}:${v.current}`).since, 600);
  const bannerT = v.current === me.playerId && v.phase === 'play' ? ctx.fx.t(ctx.track('turn', `${v.round}:${v.current}`).since, 1400) : 1;
  return stack(
    [
      screen(ctx, 'play', 8, [
        topBar(ctx, turnT),
        timerBar(ctx),
        panel([
          playerLine(ctx, opp, ctx.nameOf(opp.playerId), turnT),
          expeditionRow(ctx, opp),
          pilesRow(ctx, { discardTarget: sel?.color ?? null, onDiscard: sel ? () => send({ type: 'DISCARD', cardId: sel.id }) : undefined }),
          row({ height: 22, radius: 11, padding: [0, 10, 0, 10], bg: 'rgba(0,0,0,0.25)' }, [
            row({ flex: 1, offsetX: -14 * (1 - easeOutCubic(lastT)), opacity: 0.3 + 0.7 * easeOutCubic(lastT) }, [text(lastText, { size: 12, color: lastT < 1 ? INK : MUTED, maxLines: 1, flex: 1 })]),
          ]),
          expeditionRow(ctx, me, { highlight: canPlaySel ? sel!.color : null, onPress: canPlaySel ? (c) => c === sel!.color && send({ type: 'PLAY', cardId: sel!.id }) : undefined }),
          playerLine(ctx, me, `我（${ctx.nameOf(me.playerId)}）`, turnT),
        ]),
        handRow(ctx, sortHand(v.me?.hand ?? []), sel, playing),
        spacer(1),
        commandBar(ctx),
        actionArea(ctx, me),
      ]),
      turnBanner(bannerT),
    ],
    { flex: 1 },
  );
}

// ---- 结算 -----------------------------------------------------------------

/** 入场序列：第 i 个区块延迟 i × 120ms 自下而上淡入 */
const stagger = (ctx: Ctx, since: number, i: number): BoxStyle => enter(ctx.fx.t(since, 480, 150 + i * 120), 28);

function roundTable(ctx: Ctx, round: LostCitiesPlayerView['history'][number], since: number, first: number): UINode {
  const v = ctx.view;
  return column(
    { gap: 8 },
    v.players.map((p, i) => {
      const cols = round.columns[p.playerId]!;
      const score = round.scores[p.playerId]!;
      return panel(
        [
          row({}, [
            text(p.playerId === v.me?.playerId ? `我（${ctx.nameOf(p.playerId)}）` : ctx.nameOf(p.playerId), { size: 14, weight: 'bold', flex: 1, maxLines: 1, color: INK }),
            text(`${signed(score)} 分`, { size: 17, weight: 'bold', color: GOLD, glow: GOLD_GLOW }),
          ]),
          row(
            { gap: 5 },
            COLORS.map((c, j) => {
              const t = ctx.fx.t(since, 360, 300 + (first + i) * 120 + j * 60);
              return column(
                {
                  flex: 1,
                  gap: 2,
                  radius: 8,
                  padding: [5, 2, 5, 2],
                  gradient: { colors: [rgba(base(c), cols[c].count ? 0.32 : 0.1), 'rgba(0,0,0,0.25)'] },
                  borderColor: rgba(base(c), cols[c].count ? 0.55 : 0.2),
                  borderWidth: 1,
                  scale: 0.7 + 0.3 * easeOutBack(t),
                  opacity: easeOutCubic(t),
                },
                [
                  text(COLOR_ICON[c], { size: 12, align: 'center' }),
                  text(cols[c].count ? signed(cols[c].score) : '—', { size: 13, weight: 'bold', align: 'center', color: cols[c].score < 0 ? '#ff8a7a' : cols[c].count ? '#7ee2a8' : MUTED }),
                  cols[c].count ? text(`${cols[c].count}张${cols[c].wagers ? ` ×${cols[c].wagers + 1}` : ''}`, { size: 10, align: 'center', color: MUTED }) : null,
                ],
              );
            }),
          ),
        ],
        { padding: 12, ...stagger(ctx, since, first + i) },
      );
    }),
  );
}

function scoreboard(ctx: Ctx, style: BoxStyle = {}): UINode {
  const v = ctx.view;
  return panel(
    [
      row({}, [
        text('轮次', { size: 12, color: MUTED, width: 56 }),
        ...v.players.map((p) => text(ctx.nameOf(p.playerId), { size: 12, color: MUTED, flex: 1, align: 'right', maxLines: 1 })),
      ]),
      ...v.history.map((r) =>
        row({}, [
          text(`第 ${r.round} 轮`, { size: 13, width: 56, color: INK }),
          ...v.players.map((p) => text(signed(r.scores[p.playerId]!), { size: 13, flex: 1, align: 'right', color: r.scores[p.playerId]! < 0 ? '#ff8a7a' : INK })),
        ]),
      ),
      column({ height: 1, bg: PANEL_BORDER }, []),
      row({}, [
        text('累计', { size: 14, weight: 'bold', width: 56, color: INK }),
        ...v.players.map((p) => text(String(v.result?.totals[p.playerId] ?? p.total), { size: 16, weight: 'bold', flex: 1, align: 'right', color: GOLD, glow: GOLD_GLOW })),
      ]),
    ],
    { padding: 14, ...style },
  );
}

function roundEndScreen(ctx: Ctx): UINode {
  const v = ctx.view;
  const round = v.history[v.history.length - 1]!;
  const secs = ctx.remainingMs !== null ? Math.ceil(ctx.remainingMs / 1000) : null;
  const since = ctx.track('round-end', round.round).since;
  const titleT = ctx.fx.t(since, 600);
  return screen(ctx, 'round-end', 10, [
    column({ gap: 2, scale: 0.4 + 0.6 * easeOutBack(titleT), opacity: easeOutCubic(titleT) }, [
      text('🧭', { size: 30, align: 'center' }),
      text(`第 ${round.round} 轮结算`, { size: 24, weight: 'bold', align: 'center', color: GOLD, glow: GOLD_GLOW }),
    ]),
    hintText('抽牌堆已抽完，本轮结束。手牌不计分。'),
    roundTable(ctx, round, since, 0),
    scoreboard(ctx, stagger(ctx, since, 2)),
    spacer(1),
    commandBar(ctx),
    hintText(`${secs !== null ? `${secs} 秒后自动开始下一轮 · ` : ''}已确认 ${v.nextReadyCount}/2`),
    goldButton(ctx, v.submitted ? '等待对手确认' : `开始第 ${round.round + 1} 轮`, v.submitted ? undefined : () => submit(ctx, { type: 'NEXT_ROUND' }), { height: 52 }),
  ]);
}

function resultScreen(ctx: Ctx): UINode {
  const v = ctx.view;
  const r = v.result!;
  const myId = v.me?.playerId;
  const won = r.winner !== null && r.winner === myId;
  const title = r.winner === null ? '平局' : won ? '你赢了！' : '你输了';
  const detail = r.resigned ? `${r.resigned === myId ? '你' : ctx.nameOf(r.resigned)}认输` : r.winner ? `${ctx.nameOf(r.winner)} 以累计分获胜` : '双方累计分相同';
  const accent = r.winner === null ? INK : won ? GOLD : '#ff8a7a';
  const lastRound = v.history[v.history.length - 1];
  const since = ctx.track('result', title).since;
  const heroT = ctx.fx.t(since, 700);
  const iconT = ctx.fx.t(since, 800, 120);
  const titleT = ctx.fx.t(since, 600, 300);
  return screen(ctx, 'result', 10, [
    spacer(0.2),
    column(
      {
        align: 'center',
        gap: 4,
        padding: [18, 12, 18, 12],
        radius: 20,
        gradient: { colors: won ? ['#3b321a', '#172126', '#0d1418'] : PANEL_GRADIENT },
        borderColor: won ? GOLD : PANEL_BORDER,
        borderWidth: won ? 1.5 : 1,
        shadow: { color: won ? GOLD_GLOW : DROP, blur: (won ? 24 : 12) * (1 + 1.5 * (1 - easeOutCubic(heroT))) },
        ...enter(heroT, 20),
      },
      [
        column({ scale: 0.2 + 0.8 * easeOutBack(iconT), opacity: easeOutCubic(iconT), offsetY: -18 * Math.sin(Math.PI * iconT) }, [
          text(r.winner === null ? '🤝' : won ? '🏆' : '🗺️', { size: 44, align: 'center' }),
        ]),
        column({ scale: 1.6 - 0.6 * easeOutCubic(titleT), opacity: easeOutCubic(titleT) }, [
          text(title, { size: 32, weight: 'bold', align: 'center', color: accent, glow: r.winner === null ? undefined : won ? GOLD_GLOW : 'rgba(255,138,122,0.6)' }),
        ]),
        text(detail, { size: 14, color: MUTED, align: 'center' }),
      ],
    ),
    scoreboard(ctx, stagger(ctx, since, 2)),
    lastRound && !r.resigned ? roundTable(ctx, lastRound, since, 3) : null,
    spacer(1),
    hintText(ctx.isHost ? '房主可返回房间开始新一场' : '等待房主开始新一场'),
    spacer(0.6),
  ]);
}

export const lostCitiesPresentation: GamePresentation = {
  render(raw) {
    const { fx, flush } = createFx(raw);
    const ctx = { ...(raw as GameSceneContext & { view: LostCitiesPlayerView }), fx };
    const v = ctx.view;
    const node = v.result ? resultScreen(ctx) : v.phase === 'round-end' ? roundEndScreen(ctx) : boardScreen(ctx);
    flush();
    return node;
  },
};
