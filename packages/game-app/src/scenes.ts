import { button, card, column, list, modal, pressable, row, scroll, spacer, stack, text, theme, type UINode } from '@we/framework';
import { ERROR_TEXT, ROOM_CODE, type ClientState, type DiscoveredRoom, type RoomPlayer, type RoomView, type RuleOption, type SavedSession } from '@we/multiplayer';
import { displayNickname } from './nicknames';

/** 公共场景：AppHome（主题 + 游戏选择）/ GameHome / Join / Lobby / Paused / Closed / About（设计 §12） */

export interface AppModel {
  /** app 首页展示的主题 */
  app: { title: string; tagline: string };
  /** 已注册的游戏 */
  games: readonly { id: string; title: string; icon: string; summary: string; description: string }[];
  /** 当前游戏（游戏首页、加入页使用） */
  selectedGame: string;
  /** 本机昵称：启动时从预设昵称池自动分配，不可修改 */
  nickname: string;
  /** apps：app 首页（多游戏）；home：游戏首页；join：局域网房间列表；manual：广播不可用时手动输入地址；about：关于与隐私 */
  route: 'apps' | 'home' | 'join' | 'manual' | 'about';
  /** 入口决定的联机方式：局域网（同一 Wi-Fi，微信）或联网（服务器中继、房间号加入，Web） */
  network: 'lan' | 'online';
  form: { address: string; password: string };
  /** 大厅中显示房间规则页（房主开房后默认打开） */
  showRules: boolean;
  rooms: readonly DiscoveredRoom[];
  searching: boolean;
  busy: string | null;
  bootError: string | null;
  saved: SavedSession | null;
  client: ClientState;
  hostInfo: { address: string | null; password: string | null } | null;
  hostedRooms: boolean;
  /** 正在等待的文本输入（标题与提示），用于在画面顶部显示 */
  inputting: { title: string; hint: string | null } | null;
}

export interface AppActions {
  selectGame(gameId: string): void;
  openAppHome(): void;
  openAbout(): void;
  closeAbout(): void;
  createRoom(): void;
  openJoin(): void;
  cancelJoin(): void;
  joinDiscovered(room: DiscoveredRoom): void;
  openManual(): void;
  editAddress(): void;
  editPassword(): void;
  submitManualJoin(): void;
  resumeSaved(): void;
  discardSaved(): void;
  setReady(ready: boolean): void;
  setRule(key: string, value: string): void;
  openRules(): void;
  closeRules(): void;
  startMatch(): void;
  leaveRoom(): void;
  reconnect(): void;
  backHome(): void;
  backToLobby(): void;
  resumeGame(): void;
  endMatch(): void;
}

export const errorText = (code: string | null | undefined): string => (code ? (ERROR_TEXT[code] ?? code) : '');

/** 他人昵称来自网络、不可信：一律经 displayNickname 过滤后显示 */
export const playerName = (p: RoomPlayer): string => `${p.seat}号 ${displayNickname(p.nickname)}`;

/** 游戏标题按 gameId 取本地注册的标题，不显示房主发来的文本 */
const gameTitleOf = (m: AppModel, gameId: string): string => m.games.find((g) => g.id === gameId)?.title ?? '';

/** 页面根容器：内容超出一屏时可上下滚动；key 区分页面，切换页面后从顶部开始 */
function screen(key: string, safe: { top: number; bottom: number }, children: (UINode | null | false)[]): UINode {
  return scroll(key, { flex: 1, padding: [safe.top + 16, 20, safe.bottom + 20, 20], gap: 14 }, children);
}

function header(title: string, subtitle?: string): UINode {
  return column({ gap: 4 }, [
    text(title, { size: 26, weight: 'bold', color: theme.primary }),
    subtitle ? text(subtitle, { size: 13, color: theme.muted }) : null,
  ]);
}

function field(label: string, value: string, placeholder: string, onPress: () => void): UINode {
  // 标签与输入框整体可点击
  return pressable(
    column({ gap: 6, radius: 10 }, [
      text(label, { size: 13, color: theme.muted }),
      row({ height: 50, bg: theme.surfaceAlt, radius: 10, padding: [0, 14, 0, 14], borderColor: theme.border, borderWidth: 1 }, [
        text(value || placeholder, { size: 17, color: value ? theme.text : theme.muted, flex: 1, maxLines: 1 }),
        text('修改', { size: 14, color: theme.primary }),
      ]),
    ]),
    onPress,
  );
}

/** 入口页底部的「关于与隐私」入口 */
function aboutLink(a: AppActions): UINode {
  return row({ justify: 'center' }, [button('关于与隐私', { onPress: a.openAbout, variant: 'ghost', height: 28, size: 12 })]);
}

/** 已保存的房间会话恢复入口（app 首页与游戏首页共用） */
function savedCard(m: AppModel, a: AppActions, busy: boolean): UINode | null {
  if (!m.saved) return null;
  return card(
    [
      text(`上次的房间（${m.saved.hostAddress}）`, { size: 14, color: theme.muted }),
      row({ gap: 10 }, [
        button('恢复连接', { onPress: busy ? undefined : a.resumeSaved, flex: 1 }),
        button('放弃', { onPress: a.discardSaved, variant: 'secondary', width: 90 }),
      ]),
    ],
    { borderColor: theme.primary },
  );
}

/** app 首页：展示 app 主题与可玩的游戏，点选后进入该游戏的首页 */
export function renderAppHome(m: AppModel, a: AppActions, safe: { top: number; bottom: number }): UINode {
  const busy = m.busy !== null;
  return screen('apps', safe, [
    spacer(0.5),
    text('🎲', { size: 56, align: 'center' }),
    text(m.app.title, { size: 32, weight: 'bold', align: 'center', color: theme.primary }),
    text(m.app.tagline, { size: 14, align: 'center', color: theme.muted }),
    spacer(0.5),
    savedCard(m, a, busy),
    text('选择游戏', { size: 14, color: theme.muted }),
    list(m.games, (g) =>
      pressable(
        row({ height: 76, bg: theme.surface, radius: 14, padding: [0, 16, 0, 16], gap: 14, borderColor: theme.border, borderWidth: 1 }, [
          text(g.icon, { size: 34 }),
          column({ flex: 1, gap: 4 }, [
            text(g.title, { size: 19, weight: 'bold', maxLines: 1 }),
            g.summary ? text(g.summary, { size: 13, color: theme.muted, maxLines: 1 }) : null,
          ]),
          text('›', { size: 24, color: theme.primary }),
        ]),
        busy ? undefined : () => a.selectGame(g.id),
        { pressedBg: theme.surfaceAlt },
      ),
    ),
    m.busy ? text(m.busy, { align: 'center', color: theme.muted }) : null,
    m.bootError ? text(`网络不可用：${m.bootError}`, { align: 'center', color: theme.danger, size: 14 }) : null,
    m.client.error && m.client.phase !== 'in-room' ? text(errorText(m.client.error), { align: 'center', color: theme.danger }) : null,
    spacer(1),
    text(m.network === 'online' ? '联网对局：输入房间号加入，不需要同一 Wi-Fi。' : '局域网联机，无需服务器。所有玩家需连接同一 Wi-Fi。', {
      size: 12,
      color: theme.muted,
      align: 'center',
    }),
    aboutLink(a),
  ]);
}

/** 游戏首页：昵称、创建房间、加入房间（联网时输入房间号） */
export function renderHome(m: AppModel, a: AppActions, safe: { top: number; bottom: number }): UINode {
  const busy = m.busy !== null;
  const game = m.games.find((g) => g.id === m.selectedGame) ?? m.games[0]!;
  const online = m.network === 'online';
  return screen('home', safe, [
    m.games.length > 1 ? row({}, [button('‹ 全部游戏', { onPress: busy ? undefined : a.openAppHome, variant: 'ghost', height: 36, size: 15 }), spacer(1)]) : null,
    spacer(0.4),
    text(game.icon, { size: 56, align: 'center' }),
    text(game.title, { size: 30, weight: 'bold', align: 'center', color: theme.primary }),
    game.description ? text(game.description, { size: 14, align: 'center', color: theme.muted }) : null,
    spacer(0.4),
    savedCard(m, a, busy),
    button('创建房间', { onPress: busy || m.bootError ? undefined : a.createRoom, height: 56 }),
    button(online ? '输入房间号加入' : '加入房间', { onPress: busy || m.bootError ? undefined : a.openJoin, variant: 'secondary', height: 56 }),
    m.busy ? text(m.busy, { align: 'center', color: theme.muted }) : null,
    m.bootError ? text(`网络不可用：${m.bootError}`, { align: 'center', color: theme.danger, size: 14 }) : null,
    m.client.error && m.client.phase !== 'in-room' ? text(errorText(m.client.error), { align: 'center', color: theme.danger }) : null,
    spacer(1),
    text(online ? '不需要同一 Wi-Fi。房主创建房间后，把 6 位房间号告诉其他玩家。' : '所有玩家需连接同一局域网（Wi-Fi）。房主设备保持亮屏。', {
      size: 12,
      color: theme.muted,
      align: 'center',
    }),
    // 只注册一个游戏时游戏首页即入口页
    m.games.length === 1 ? aboutLink(a) : null,
  ]);
}

function roomCard(m: AppModel, r: DiscoveredRoom, a: AppActions, disabled: boolean): UINode {
  const full = r.players >= r.capacity;
  const joinable = r.status === 'lobby' && !full;
  const state = r.status !== 'lobby' ? '游戏中' : full ? '已满' : '等待加入';
  return pressable(
    column({ bg: theme.surface, radius: 12, padding: [12, 14, 12, 14], gap: 4, borderColor: joinable ? theme.border : '#2a2738', borderWidth: 1, opacity: joinable ? 1 : 0.5 }, [
      row({ gap: 8 }, [
        text(`${displayNickname(r.hostName)} 的房间`, { size: 17, weight: 'bold', flex: 1, maxLines: 1 }),
        r.hasPassword ? text('🔒 需密码', { size: 13, color: theme.primary }) : null,
      ]),
      text(`${gameTitleOf(m, r.gameId)} · ${r.players}/${r.capacity} 人 · ${state}`, { size: 13, color: theme.muted }),
    ]),
    joinable && !disabled ? () => a.joinDiscovered(r) : undefined,
  );
}

export function renderJoin(m: AppModel, a: AppActions, safe: { top: number; bottom: number }): UINode {
  const joining = m.client.phase === 'joining';
  return screen('join', safe, [
    header('加入房间', `${m.games.find((g) => g.id === m.selectedGame)?.title ?? ''} · ${m.searching ? '正在搜索同一 Wi-Fi 下的房间…' : '已停止搜索'}`),
    m.rooms.length
      ? list(m.rooms, (r) => roomCard(m, r, a, joining || !m.nickname))
      : card([
          text('暂未发现房间', { size: 16, align: 'center' }),
          text('请确认与房主连接同一 Wi-Fi；公共 Wi-Fi 可能隔离设备，可改用手机热点或手动输入地址。', { size: 13, color: theme.muted, align: 'center' }),
        ]),
    joining ? text('连接中…', { align: 'center', color: theme.muted }) : null,
    m.client.error ? text(errorText(m.client.error), { color: theme.danger, align: 'center' }) : null,
    spacer(1),
    button('手动输入地址', { onPress: a.openManual, variant: 'secondary' }),
    button('返回', { onPress: a.cancelJoin, variant: 'ghost' }),
  ]);
}

/** 手动加入：局域网按地址（广播搜不到时）；联网按房间号 */
export function renderManualJoin(m: AppModel, a: AppActions, safe: { top: number; bottom: number }): UINode {
  const joining = m.client.phase === 'joining';
  const online = m.network === 'online';
  const busy = joining || m.busy !== null;
  return screen('manual', safe, [
    online ? header('输入房间号', '向房主索取 6 位房间号') : header('手动加入', '局域网搜索不到时，向房主索取地址'),
    online ? field('房间号', m.form.address, '6 位数字', a.editAddress) : field('房间地址', m.form.address, '例如 192.168.1.10:20000', a.editAddress),
    field('房间密码（可选）', m.form.password ? '•'.repeat(m.form.password.length) : '', '无密码可不填', a.editPassword),
    m.busy ? text(m.busy, { align: 'center', color: theme.muted }) : null,
    m.client.error ? text(errorText(m.client.error), { color: theme.danger }) : null,
    spacer(1),
    button(joining ? '连接中…' : online ? '加入' : '连接', { onPress: busy || !m.form.address || !m.nickname ? undefined : a.submitManualJoin, height: 56 }),
    button('返回', { onPress: online ? a.cancelJoin : a.openJoin, variant: 'ghost' }),
  ]);
}

function linkBanner(m: AppModel, a: AppActions): UINode | null {
  const c = m.client;
  if (c.link === 'ok') return null;
  const peer = m.hostedRooms ? '服务器' : '房主';
  if (c.link === 'suspect')
    return row({ bg: '#4a3a12', radius: 10, padding: 10 }, [text(`网络不稳定，正在等待${peer}响应…`, { size: 14, color: theme.primary })]);
  return column({ bg: '#4a1d1b', radius: 10, padding: 12, gap: 8 }, [
    text(c.error ? `与${peer}失去连接（${errorText(c.error)}）` : `与${peer}失去连接`, { size: 15, color: '#ffb4ae' }),
    row({ gap: 10 }, [
      button('重新连接', { onPress: a.reconnect, flex: 1, height: 40, size: 15 }),
      button('离开', { onPress: a.leaveRoom, variant: 'secondary', width: 80, height: 40, size: 15 }),
    ]),
  ]);
}

const choiceLabel = (r: RuleOption): string => r.choices.find((c) => c.value === r.value)?.label ?? r.value;

function seatTile(p: RoomPlayer | null, seat: number, mine: boolean): UINode {
  return column(
    {
      flex: 1,
      height: 56,
      bg: mine ? theme.surfaceAlt : theme.surface,
      radius: 10,
      padding: [6, 8, 6, 8],
      gap: 2,
      justify: 'center',
      borderColor: mine ? theme.primary : theme.border,
      borderWidth: 1,
    },
    [
      row({ gap: 4 }, [
        text(`${seat}号`, { size: 12, color: theme.muted }),
        p?.isHost ? text('房主', { size: 11, color: theme.primary }) : null,
        spacer(1),
        p ? text(!p.connected ? '离线' : p.ready ? '已准备' : '未准备', { size: 11, color: !p.connected ? theme.danger : p.ready ? theme.success : theme.muted }) : null,
      ]),
      text(p ? displayNickname(p.nickname) : '空位', { size: 15, color: p ? theme.text : theme.muted, maxLines: 1 }),
    ],
  );
}

export function renderLobby(m: AppModel, a: AppActions, safe: { top: number; bottom: number }): UINode {
  const c = m.client;
  const room = c.room!;
  const me = room.players.find((p) => p.playerId === c.playerId);
  const isHost = room.hostId === c.playerId;
  const seats: (RoomPlayer | null)[] = Array.from({ length: room.capacity.max }, (_, i) => room.players.find((p) => p.seat === i + 1) ?? null);
  const allReady = room.players.length >= room.capacity.min && room.players.every((p) => p.ready && p.connected);
  const pendingStart = c.commands.some((cmd) => cmd.label === 'start' && cmd.status === 'pending');
  const grid: UINode[] = [];
  for (let i = 0; i < seats.length; i += 3) {
    grid.push(row({ gap: 8 }, [0, 1, 2].map((k) => (i + k < seats.length ? seatTile(seats[i + k]!, i + k + 1, seats[i + k]?.playerId === c.playerId) : spacer(1)))));
  }
  // 联网房间：显示 6 位房间号（托管房间号或房主的中继编号），所有人都显示以便转告
  const roomCode = c.hostAddress && ROOM_CODE.test(c.hostAddress) ? c.hostAddress : null;
  return screen('lobby', safe, [
    header(gameTitleOf(m, room.gameId), `${roomCode ? `联网房间号 ${roomCode}` : `房间 ${room.roomId.slice(-6)}`} · ${room.players.length}/${room.capacity.max} 人`),
    linkBanner(m, a),
    m.hostInfo
      ? card(
          [
            m.network === 'online' && m.hostInfo.address
              ? row({ justify: 'space-between' }, [
                  text('房间号', { color: theme.muted }),
                  text(m.hostInfo.address, { size: 26, weight: 'bold', color: theme.primary }),
                ])
              : null,
            row({ justify: 'space-between' }, [
              text('房间密码', { color: theme.muted }),
              m.hostInfo.password
                ? text(m.hostInfo.password, { size: 22, weight: 'bold', color: theme.primary })
                : text('未设置', { size: 16, color: theme.muted }),
            ]),
            text(
              m.network === 'online'
                ? '其他玩家在游戏首页点「输入房间号加入」'
                : m.hostInfo.address
                  ? `同一 Wi-Fi 下在「加入房间」即可看到；搜索不到时手动输入 ${m.hostInfo.address}`
                  : '同一 Wi-Fi 下的玩家在「加入房间」中即可看到本房间',
              { size: 12, color: theme.muted },
            ),
          ],
          { gap: 6, padding: 12 },
        )
      : null,
    room.rules.length
      ? pressable(
          column({ bg: theme.surface, radius: 12, padding: 12, gap: 4, borderColor: theme.border, borderWidth: 1 }, [
            row({}, [text('房间规则', { size: 14, color: theme.muted, flex: 1 }), text(isHost ? '修改 ›' : '查看 ›', { size: 14, color: theme.primary })]),
            text(room.rules.map(choiceLabel).join(' · '), { size: 13, maxLines: 3 }),
          ]),
          a.openRules,
        )
      : null,
    column({ gap: 8 }, grid),
    spacer(1),
    isHost
      ? button(pendingStart ? '开始中…' : allReady ? '开始游戏' : `等待全员准备（需 ${room.capacity.min} 人）`, {
          onPress: allReady && !pendingStart ? a.startMatch : undefined,
          height: 56,
        })
      : button(me?.ready ? '取消准备' : '准备', { onPress: () => a.setReady(!me?.ready), height: 56, variant: me?.ready ? 'secondary' : 'primary' }),
    button(isHost ? '解散房间' : '退出房间', { onPress: a.leaveRoom, variant: 'ghost' }),
  ]);
}

/** 房间规则：房主可逐项点击切换取值，其他玩家只读；修改后其他玩家需重新准备 */
export function renderRules(m: AppModel, a: AppActions, safe: { top: number; bottom: number }): UINode {
  const room = m.client.room!;
  const isHost = room.hostId === m.client.playerId;
  const next = (r: RuleOption): string => {
    const i = r.choices.findIndex((c) => c.value === r.value);
    return r.choices[(i + 1) % r.choices.length]!.value;
  };
  return screen('rules', safe, [
    header('房间规则', isHost ? '点击任一项切换；开局后规则锁定' : '由房主设置，开局后锁定'),
    linkBanner(m, a),
    list(room.rules, (r) =>
      pressable(
        row({ height: 52, bg: theme.surface, radius: 10, padding: [0, 14, 0, 14], gap: 10, borderColor: theme.border, borderWidth: 1 }, [
          text(r.label, { size: 15, color: theme.muted, width: 80 }),
          text(choiceLabel(r), { size: 16, flex: 1, maxLines: 1 }),
          isHost ? text('切换', { size: 14, color: theme.primary }) : null,
        ]),
        isHost ? () => a.setRule(r.key, next(r)) : undefined,
      ),
    ),
    isHost ? text('修改规则后，其他玩家需要重新准备。', { size: 12, color: theme.muted }) : null,
    spacer(1),
    button('完成', { onPress: a.closeRules, height: 56 }),
  ]);
}

export function renderClosed(m: AppModel, a: AppActions, safe: { top: number; bottom: number }): UINode {
  const reason: Record<string, string> = {
    'host-left': '房主已离开',
    'host-closed': '房主解散了房间',
    'host-disposed': '房主设备已退出',
    'room-expired': '房间长时间无人连接，已关闭',
  };
  return screen('closed', safe, [
    spacer(1),
    text('房间已关闭', { size: 26, weight: 'bold', align: 'center' }),
    text(reason[m.client.error ?? ''] ?? errorText(m.client.error), { align: 'center', color: theme.muted }),
    spacer(1),
    button('返回首页', { onPress: a.backHome, height: 56 }),
  ]);
}

/** 关于与隐私：说明收集与传输的数据、内容范围及素材来源；内容变化时同步 docs/COMPLIANCE.md */
export function renderAbout(m: AppModel, a: AppActions, safe: { top: number; bottom: number }): UINode {
  const online = m.network === 'online';
  const section = (title: string, lines: string[]): UINode =>
    card([text(title, { size: 16, weight: 'bold' }), ...lines.map((l) => text(`· ${l}`, { size: 13, color: theme.muted }))], { gap: 6, padding: 14 });
  return screen('about', safe, [
    header('关于与隐私', m.app.title),
    section('游戏', m.games.map((g) => g.title)),
    section('隐私说明', [
      '无需注册或登录，不收集手机号、位置、通讯录、相册等个人信息。',
      '昵称从预设词库随机生成，不能自由输入；仅保存在本机，加入房间时显示给同房间玩家。',
      m.hostedRooms
        ? '联网服务器在运行内存中保存房间和对局，用于校验操作、结算和恢复连接。房间关闭或服务器重启时清除。'
        : online
        ? '对局数据经联网服务器转发给同房间玩家；服务器只做转发，不解析、不保存对局内容。'
        : '对局数据只在同一 Wi-Fi 下的设备之间直接传输，不经过服务器；为建立连接会读取本机局域网 IP 地址。',
      '本机仅保存昵称和未结束房间的恢复信息，删除本游戏的本地数据即可清除。',
    ]),
    section('内容说明', [
      '游戏内没有文字或语音聊天，发言在线下面对面进行。',
      '免费游戏，无充值、无广告、无排行奖励。',
    ]),
    section('版权说明', [
      '界面、文字和规则说明均为自行制作；未使用第三方美术、音效或字体素材，图标为系统表情符号。',
    ]),
    spacer(1),
    button('返回', { onPress: a.closeAbout, height: 52, variant: 'secondary' }),
  ]);
}

/** 游戏场景外壳：连接提示 + 暂停弹窗 */
export function wrapGame(game: UINode, m: AppModel, a: AppActions, room: RoomView): UINode {
  const c = m.client;
  const paused = c.snapshot?.paused ?? null;
  const isHost = room.hostId === c.playerId;
  const banner = linkBanner(m, a);
  let pauseModal: UINode | null = null;
  if (paused && room.status === 'playing') {
    const names = paused.disconnected
      .map((id) => room.players.find((p) => p.playerId === id))
      .filter((p): p is RoomPlayer => !!p)
      .map(playerName);
    pauseModal = modal(
      card([
        text('游戏暂停', { size: 22, weight: 'bold', align: 'center' }),
        names.length ? text(`等待 ${names.join('、')} 重新连接`, { align: 'center', color: theme.muted }) : null,
        paused.reasons.includes('host-hidden') ? text('房主设备曾切到后台，需房主手动继续', { align: 'center', color: theme.muted }) : null,
        isHost && paused.reasons.includes('host-hidden') && !names.length ? button('继续游戏', { onPress: a.resumeGame }) : null,
        isHost ? button('结束本局', { onPress: a.endMatch, variant: 'danger' }) : null,
        !isHost ? text('计时已暂停，请稍候', { align: 'center', size: 13, color: theme.muted }) : null,
      ]),
    );
  }
  const finishedBar =
    room.status === 'finished'
      ? {
          kind: 'box' as const,
          dir: 'column' as const,
          absolute: true,
          style: { justify: 'end' as const, padding: [0, 16, 16, 16] as [number, number, number, number] },
          children: [
            isHost
              ? row({ gap: 10 }, [
                  button('返回房间，再来一局', { onPress: a.backToLobby, flex: 1, height: 52 }),
                  button('解散', { onPress: a.leaveRoom, variant: 'secondary', width: 80, height: 52 }),
                ])
              : button('离开房间', { onPress: a.leaveRoom, variant: 'secondary', height: 48 }),
          ],
        }
      : null;
  return stack(
    [
      game,
      finishedBar,
      banner ? { kind: 'box', dir: 'column', absolute: true, style: { padding: [8, 12, 0, 12] }, children: [banner] } : null,
      pauseModal,
    ],
    { flex: 1 },
  );
}

/**
 * 文本输入提示：等待输入期间在画面顶部显示标题与提示。
 * 微信原生键盘只有贴在键盘上的输入栏，没有标题，玩家靠这里知道在输入什么；不拦截点击与滚动。
 */
export function withInputHint(node: UINode, m: AppModel, safe: { top: number }): UINode {
  const input = m.inputting;
  if (!input) return node;
  return stack(
    [
      node,
      {
        kind: 'box',
        dir: 'column',
        absolute: true,
        style: { padding: [safe.top + 8, 12, 0, 12] },
        children: [
          column({ bg: 'rgba(20,18,28,0.96)', radius: 12, padding: [10, 14, 10, 14], gap: 4, borderColor: theme.primary, borderWidth: 1 }, [
            text(`✏️ ${input.title}`, { size: 16, weight: 'bold', color: theme.primary }),
            input.hint ? text(input.hint, { size: 13, color: theme.muted }) : null,
          ]),
        ],
      },
    ],
    { flex: 1 },
  );
}
