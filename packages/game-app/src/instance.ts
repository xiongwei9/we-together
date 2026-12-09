import { createUiApp, type Scene, type UiApp, type UINode } from '@we/framework';
import type { Platform, TextInputOptions, Unsubscribe } from '@we/platform';
import {
  createDeviceNet,
  createHostAuthority,
  createIdFactory,
  createPlayerClient,
  createReliableNode,
  createRoomBrowser,
  defaultAddressCodec,
  MAX_PASSWORD,
  ROOM_CODE,
  type AddressCodec,
  type ClientState,
  type DeviceNet,
  type DiscoveredRoom,
  type Endpoint,
  type HostAuthority,
  type IdFactory,
  type PlayerClient,
  type ReliableNode,
  type RoomAction,
  type RoomBrowser,
  type RoomCreation,
  type SavedSession,
  type Transport,
} from '@we/multiplayer';
import type { GamePluginDefinition, GameSceneContext } from './contract';
import { displayNickname, isAllowedNickname, pickNickname } from './nicknames';
import {
  errorText,
  playerName,
  renderAbout,
  renderAppHome,
  renderClosed,
  renderHome,
  renderJoin,
  renderLobby,
  renderManualJoin,
  renderRules,
  withInputHint,
  wrapGame,
  type AppActions,
  type AppModel,
} from './scenes';

/**
 * 可重入的游戏实例工厂（设计 §13.3）：微信入口创建一次，Web 模拟器创建 N 次。
 * 不访问 document / wx；所有依赖显式注入，没有模块级可变单例。
 */

interface GameInstanceOptions {
  instanceId: string;
  platform: Platform;
  /**
   * 联机方式由入口决定，app 内不可切换（默认局域网）：
   * - lan：局域网（微信 UDP / 模拟器内存网络），广播发现房间
   * - online：联网，凭 6 位房间号加入服务端托管房间或中继房间
   */
  network?: 'lan' | 'online';
  /** 与 network 对应的 Transport：局域网 UDP / 内存网络，或 createRelayTransport */
  transport: Transport;
  /** Web：由服务端创建房间并返回房主的恢复会话。 */
  createHostedRoom?: (creation: RoomCreation) => Promise<SavedSession>;
  /**
   * 已注册的游戏。多于一个时启动进入 app 首页（主题 + 游戏选择），选择游戏后进入该游戏的首页；
   * 只有一个时直接进入该游戏的首页
   */
  games: readonly GamePluginDefinition[];
  /** app 首页展示的主题 */
  app?: { title: string; tagline?: string };
  address?: AddressCodec;
  /** 按 gameId 覆盖游戏配置（例如模拟器缩短计时） */
  gameConfigs?: Readonly<Record<string, unknown>>;
  /** 仅模拟器：开启 Host Inspector / Debug Port */
  debug?: boolean;
  /** 初始昵称（模拟器与测试）；须为昵称池词条或「玩家N」，否则忽略。不提供且本机没有保存过合法昵称时，从昵称池随机分配 */
  defaultNickname?: string;
  /** 期望座位号（例如 Web 模拟器实例 pN 坐 N 号）；被占用时由 Host 分配最小空位 */
  seatHint?: number;
}

export interface InstanceStatus {
  started: boolean;
  bootError: string | null;
  endpoint: Endpoint | null;
  isHost: boolean;
  /** 联网时 address 为房间号 */
  hostInfo: { address: string | null; password: string | null } | null;
  /** 入口决定的联机方式 */
  network: 'lan' | 'online';
  /** 局域网发现的房间（仅在「加入房间」页搜索时更新） */
  rooms: readonly DiscoveredRoom[];
  /** 当前所在游戏（游戏首页、加入页或房间内）；在 app 首页为 null */
  gameId: string | null;
  client: ClientState;
  visible: boolean;
  muted: boolean;
}

/** 与 UI 按钮相同的玩家操作 API；模拟器批量操作也只能通过这里 */
interface GameActions {
  /**
   * password 为 undefined 时弹出可选密码输入；传空串表示不设密码。
   * rules：开房时的规则取值（key → value），之后房主仍可在大厅修改
   */
  createRoom(options?: { password?: string; rules?: Record<string, string> }): Promise<boolean>;
  searchRooms(): void;
  stopSearch(): void;
  /** app 首页选择游戏，进入该游戏的首页（多游戏时） */
  selectGame(gameId: string): void;
  /** 从游戏首页返回 app 首页（多游戏时） */
  openAppHome(): void;
  /** 加入局域网发现的房间；需要密码且未提供时弹出输入 */
  joinDiscovered(roomKey: string, options?: { password?: string }): Promise<boolean>;
  /** 兜底：按地址手动加入 */
  joinRoom(address: string, password?: string): Promise<boolean>;
  resumeSaved(): Promise<boolean>;
  setReady(ready: boolean): void;
  /** 房主在大厅修改一项规则 */
  setRule(key: string, value: string): void;
  startMatch(): void;
  sendGameAction(action: unknown): string | null;
  leaveRoom(): void;
  roomCommand(action: RoomAction): void;
}

export interface GameInstance {
  readonly instanceId: string;
  readonly actions: GameActions;
  start(): Promise<void>;
  setVisible(visible: boolean): void;
  setMuted(muted: boolean): void;
  getStatus(): InstanceStatus;
  subscribe(fn: () => void): Unsubscribe;
  /** 仅 debug：Host 完整状态的只读副本入口、指定夹具、UI 可点击区域 */
  readonly debug: {
    host(): HostAuthority | null;
    ui(): UiApp | null;
    game(): GamePluginDefinition;
  } | null;
  dispose(): Promise<void>;
}

const NICK_KEY = 'nickname';

export function createGameInstance(options: GameInstanceOptions): GameInstance {
  const { instanceId, platform } = options;
  const { transport } = options;
  const network = options.network ?? 'lan';
  const online = network === 'online';
  const createHostedRoom = options.createHostedRoom;
  // 服务端只按规则选项开房，不接受客户端传入的完整配置
  if (createHostedRoom && options.gameConfigs) throw new Error('gameConfigs is not supported with createHostedRoom');
  // 托管房间与本机 Host 的恢复记录格式不同，分开存储
  const sessionKey = createHostedRoom ? 'hosted-room-session' : 'session';
  const codec = options.address ?? defaultAddressCodec;
  const games = options.games;
  if (!games.length) throw new Error('at least one game must be registered');
  const multiGame = games.length > 1;
  const gameById = (id: string | undefined): GamePluginDefinition | undefined => games.find((g) => g.rules.id === id);
  /** 当前游戏首页对应的游戏：创建房间、搜索房间与手动加入时使用 */
  let selected = games[0]!;
  /** 房间内使用房间的游戏，否则使用首页选中的游戏 */
  const currentGame = (): GamePluginDefinition => gameById(model.client.room?.gameId) ?? selected;

  let ui: UiApp | null = null;
  let reliable: ReliableNode | null = null;
  let net: DeviceNet | null = null;
  let ids: IdFactory | null = null;
  let client: PlayerClient | null = null;
  let browser: RoomBrowser | null = null;
  let host: HostAuthority | null = null;
  let endpoint: Endpoint | null = null;
  let started = false;
  let disposed = false;
  let visible = true;
  let muted = false;
  const offs: Unsubscribe[] = [];
  const listeners = new Set<() => void>();
  let local: Record<string, unknown> = {};
  let tickRequested = false;
  let localPhase = '';
  /** 表现层变化追踪（ctx.track）：对局内保留，离开对局时清空；primed 之前出现的值视为旧状态 */
  const tracks = new Map<string, { value: unknown; previous: unknown; since: number }>();
  let tracksPrimed = false;
  const resetTracks = (): void => {
    tracks.clear();
    tracksPrimed = false;
  };

  const emptyClient: ClientState = {
    phase: 'idle',
    error: null,
    hostAddress: null,
    isLocalHost: false,
    playerId: null,
    room: null,
    snapshot: null,
    snapshotAt: 0,
    link: 'ok',
    commands: [],
  };

  const model: AppModel = {
    app: {
      title: options.app?.title ?? 'We Together',
      tagline: options.app?.tagline ?? (online ? '输入房间号，和朋友一起玩' : '同一 Wi-Fi，面对面一起玩'),
    },
    games: games.map((g) => ({ id: g.rules.id, title: g.rules.title, icon: g.icon ?? '🎲', summary: g.summary ?? '', description: g.description ?? '' })),
    selectedGame: selected.rules.id,
    nickname: options.defaultNickname && isAllowedNickname(options.defaultNickname) ? options.defaultNickname : '',
    route: multiGame ? 'apps' : 'home',
    network,
    hostedRooms: createHostedRoom !== undefined,
    form: { address: '', password: '' },
    showRules: false,
    rooms: [],
    searching: false,
    busy: null,
    bootError: null,
    saved: null,
    client: emptyClient,
    hostInfo: null,
    inputting: null,
  };

  const notify = (): void => {
    ui?.invalidate();
    listeners.forEach((fn) => fn());
  };

  const patch = (p: Partial<AppModel>): void => {
    Object.assign(model, p);
    notify();
  };

  // ---- 操作 ---------------------------------------------------------------

  /** 文本输入：等待期间在画面顶部显示正在输入的内容（微信原生键盘只有输入栏，不显示标题与提示） */
  let inputSeq = 0;
  const askText = async (opts: TextInputOptions): Promise<string | null> => {
    const seq = ++inputSeq;
    patch({ inputting: { title: opts.title, hint: opts.placeholder ?? null } });
    try {
      return await platform.promptText(opts);
    } finally {
      // 新的输入会取消旧的：只由最后一次输入清除提示
      if (seq === inputSeq) patch({ inputting: null });
    }
  };

  /** 昵称只能来自预设昵称池（不提供自由输入），启动时已分配；此处兜底 */
  const ensureNickname = async (): Promise<string> => {
    if (!model.nickname) setNickname(await pickNickname(platform.random));
    return model.nickname;
  };

  const setNickname = (nick: string): void => {
    if (!nick) return;
    patch({ nickname: nick });
    platform.storage.set(NICK_KEY, nick).catch(() => undefined);
  };

  const disposeHost = (): void => {
    host?.dispose();
    host = null;
    model.hostInfo = null;
  };

  const createRoom = async (opts: { password?: string; rules?: Record<string, string> } = {}): Promise<boolean> => {
    if (!client || !net || !ids || model.busy) return false;
    const nick = await ensureNickname();
    let password = opts.password;
    if (password === undefined) {
      const placeholder = online ? '不填则任何知道房间号的玩家都可加入' : '不填则任何同一 Wi-Fi 的玩家都可加入';
      const input = await askText({ title: '房间密码（可选，留空则不设密码）', maxLength: MAX_PASSWORD, placeholder });
      if (input === null) return false;
      password = input;
    }
    if (online && !(await ensureOnline())) return false;
    const game = selected;
    if (createHostedRoom) {
      patch({ busy: '正在创建房间…' });
      try {
        const saved = await createHostedRoom({ gameId: game.rules.id, nickname: nick, password: password.trim(), rules: opts.rules ?? {} });
        const ok = await client.resume(saved);
        patch({ busy: null, showRules: ok, saved: ok ? null : await client.loadSavedSession() });
        if (!ok) ui?.toast(`创建失败：${errorText(client.getState().error)}`);
        return ok;
      } catch (e) {
        patch({ busy: null });
        ui?.toast(`创建失败：${errorText(e instanceof Error ? e.message : String(e))}`);
        return false;
      }
    }
    // 由本机运行 Host 时，中继连接的编号即房间号。
    const address = endpoint ? codec.format(endpoint) : null;
    let config: unknown = options.gameConfigs?.[game.rules.id] ?? game.rules.defaultConfig;
    for (const [key, value] of Object.entries(opts.rules ?? {})) {
      config = game.rules.setRuleOption(config, key, value);
      if (config === null) {
        ui?.toast(`规则取值不合法：${key}`);
        return false;
      }
    }
    stopSearch();
    patch({ busy: '正在创建房间…' });
    try {
      disposeHost();
      const h = await createHostAuthority({
        net,
        clock: platform.clock,
        random: platform.random,
        ids,
        plugin: game.rules,
        config,
        address,
        password,
        debug: options.debug,
        onAnnounce: (t) => platform.audio.announce(t),
      });
      host = h;
      h.onClosed(() => {
        if (host === h) platform.keepScreenOn(false);
      });
      platform.keepScreenOn(true);
      model.hostInfo = { address: h.address, password: h.password };
      const ok = await client.join({ link: net.loopbackToHost, hostAddress: h.address ?? '', password: h.password ?? '', nickname: nick, seat: options.seatHint, gameId: game.rules.id });
      if (!ok) disposeHost();
      // 开房后先展示房间规则，房主可以立即自定义
      patch({ busy: null, showRules: ok });
      return ok;
    } catch (e) {
      disposeHost();
      patch({ busy: null });
      ui?.toast(`创建失败：${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  };

  /** 联网：第一次开房 / 加入时才连接中继服务器（启动时不连接，服务器不可达不影响进入 app）；失败时提示并返回 false */
  const ensureOnline = async (): Promise<boolean> => {
    if (endpoint) return true;
    patch({ busy: '正在连接联网服务器…' });
    try {
      endpoint = await transport.start();
      patch({ busy: null });
      return true;
    } catch (e) {
      patch({ busy: null });
      ui?.toast(`无法连接联网服务器：${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  };

  const joinEndpoint = async (ep: Endpoint, gameId: string, password: string): Promise<boolean> => {
    if (!client || !net) return false;
    const nick = await ensureNickname();
    if (online && !(await ensureOnline())) return false;
    disposeHost();
    const ok = await client.join({ link: net.remote(ep), hostAddress: codec.format(ep), password, nickname: nick, seat: options.seatHint, gameId });
    if (ok) {
      stopSearch();
      patch({ route: 'home', saved: null });
    }
    return ok;
  };

  const joinRoom = async (address: string, password = ''): Promise<boolean> => {
    const ep = online && !ROOM_CODE.test(address.trim()) ? null : codec.parse(address);
    if (!ep) {
      ui?.toast(online ? '房间号为 6 位数字' : '房间地址格式不正确');
      return false;
    }
    patch({ form: { address, password } });
    return joinEndpoint(ep, selected.rules.id, password);
  };

  const joinDiscovered = async (roomKey: string, opts: { password?: string } = {}): Promise<boolean> => {
    const room = model.rooms.find((r) => r.key === roomKey);
    if (!room) {
      ui?.toast('房间已不可见，请稍后重试');
      return false;
    }
    let password = opts.password ?? '';
    if (room.hasPassword && opts.password === undefined) {
      const input = await askText({ title: `输入「${displayNickname(room.hostName)} 的房间」密码`, maxLength: MAX_PASSWORD });
      if (input === null) return false;
      password = input;
    }
    return joinEndpoint(room.endpoint, room.gameId, password);
  };

  function searchRooms(): void {
    if (!browser) return;
    browser.start();
    patch({ searching: true });
  }

  function stopSearch(): void {
    if (!browser?.searching) return;
    browser.stop();
    patch({ searching: false });
  }

  const resumeSaved = async (): Promise<boolean> => {
    if (!client || !model.saved || model.busy) return false;
    if (online && !(await ensureOnline())) return false;
    patch({ busy: '正在恢复连接…' });
    const ok = await client.resume(model.saved);
    const error = client.getState().error;
    patch({ busy: null, saved: ok || error === 'ROOM_NOT_FOUND' ? null : await client.loadSavedSession() });
    if (!ok) ui?.toast(`恢复失败：${errorText(error)}`);
    return ok;
  };

  const roomCommand = (action: RoomAction): void => {
    client?.roomCommand(action);
  };

  const leaveRoom = (): void => {
    if (!client) return;
    const wasHost = host !== null;
    if (wasHost) roomCommand({ kind: 'close-room' });
    else client.leave();
    if (wasHost) {
      // 留出时间发送 ROOM_CLOSED（可靠层会继续重发）
      const h = host;
      platform.clock.setTimeout(() => {
        if (host === h) disposeHost();
        client?.leave();
        notify();
      }, 300);
    }
    patch({ route: 'home', showRules: false });
  };

  /** 加入页只列出当前游戏的房间 */
  const visibleRooms = (): readonly DiscoveredRoom[] => (browser?.rooms() ?? []).filter((r) => r.gameId === selected.rules.id);

  /** app 首页选择游戏：进入该游戏的首页 */
  const selectGame = (gameId: string): void => {
    const g = gameById(gameId);
    if (!g || model.busy || model.client.phase === 'in-room') return;
    selected = g;
    patch({ selectedGame: g.rules.id, route: 'home', rooms: visibleRooms() });
  };

  /** 返回 app 首页（仅多游戏） */
  const openAppHome = (): void => {
    if (!multiGame || model.busy || model.client.phase === 'in-room') return;
    stopSearch();
    patch({ route: 'apps' });
  };

  const actions: GameActions = {
    createRoom,
    selectGame,
    openAppHome,
    searchRooms,
    stopSearch,
    joinDiscovered,
    joinRoom,
    resumeSaved,
    setReady: (ready) => roomCommand({ kind: 'ready', ready }),
    setRule: (key, value) => roomCommand({ kind: 'set-rule', key, value }),
    startMatch: () => roomCommand({ kind: 'start' }),
    sendGameAction: (action) => client?.gameCommand(action) ?? null,
    leaveRoom,
    roomCommand,
  };

  const prompt = async (title: string, initial: string, numeric: boolean, maxLength: number): Promise<string | null> =>
    askText({ title, initial, numeric, maxLength });

  const appActions: AppActions = {
    selectGame,
    openAppHome,
    openAbout: () => patch({ route: 'about' }),
    closeAbout: () => patch({ route: multiGame ? 'apps' : 'home' }),
    createRoom: () => void createRoom(),
    openJoin: () => {
      // 联网：输入房间号；局域网：搜索同一 Wi-Fi 下的房间
      if (online) return patch({ route: 'manual' });
      patch({ route: 'join' });
      searchRooms();
    },
    cancelJoin: () => {
      stopSearch();
      patch({ route: 'home' });
    },
    joinDiscovered: (room) => void joinDiscovered(room.key),
    openManual: () => {
      stopSearch();
      patch({ route: 'manual' });
    },
    editAddress: () => {
      void prompt(online ? '房间号（6 位数字）' : '房间地址（IP:端口）', model.form.address, online, online ? 6 : 64).then(
        (v) => v !== null && patch({ form: { ...model.form, address: v.trim() } }),
      );
    },
    editPassword: () =>
      void prompt('房间密码（无密码可留空）', model.form.password, false, MAX_PASSWORD).then(
        (v) => v !== null && patch({ form: { ...model.form, password: v } }),
      ),
    submitManualJoin: () => void joinRoom(model.form.address, model.form.password),
    resumeSaved: () => void resumeSaved(),
    discardSaved: () => {
      platform.storage.remove(sessionKey).catch(() => undefined);
      patch({ saved: null });
    },
    setReady: actions.setReady,
    setRule: actions.setRule,
    openRules: () => patch({ showRules: true }),
    closeRules: () => patch({ showRules: false }),
    startMatch: actions.startMatch,
    leaveRoom,
    reconnect: () =>
      void client?.reconnect().then((ok) => {
        if (!ok) ui?.toast(`重连失败：${errorText(client?.getState().error)}`);
      }),
    backHome: () => {
      disposeHost();
      client?.leave();
      patch({ route: 'home', showRules: false });
    },
    backToLobby: () => roomCommand({ kind: 'back-to-lobby' }),
    resumeGame: () => roomCommand({ kind: 'resume-game' }),
    endMatch: () => roomCommand({ kind: 'end-match' }),
  };

  // ---- 场景 ---------------------------------------------------------------

  const safe = (): { top: number; bottom: number } => {
    const vp = platform.viewport();
    return { top: vp.safeArea.top, bottom: vp.safeArea.bottom };
  };

  const gameContext = (): GameSceneContext | null => {
    const c = model.client;
    const snap = c.snapshot;
    const room = c.room;
    const me = room?.players.find((p) => p.playerId === c.playerId);
    if (!snap || !room || !me || !client) return null;
    if (snap.phaseId !== localPhase) {
      localPhase = snap.phaseId;
      local = {};
    }
    const remainingMs = snap.timer ? (snap.paused ? snap.timer.remainingMs : Math.max(0, snap.timer.remainingMs - (platform.clock.now() - c.snapshotAt))) : null;
    const cl = client;
    return {
      view: snap.view,
      room,
      me,
      isHost: room.hostId === c.playerId,
      phaseId: snap.phaseId,
      remainingMs,
      paused: snap.paused,
      commands: c.commands,
      send: (action) => cl.gameCommand(action),
      retry: (id) => cl.retry(id),
      local,
      setLocal: (p) => {
        local = { ...local, ...p };
        ui?.invalidate();
      },
      nameOf: (id) => {
        const p = room.players.find((x) => x.playerId === id);
        return p ? playerName(p) : '未知玩家';
      },
      safeArea: safe(),
      now: platform.clock.now(),
      keepTicking: () => {
        tickRequested = true;
      },
      animate: () => ui?.animate(),
      track: <T>(key: string, value: T) => {
        const now = platform.clock.now();
        const t = tracks.get(key);
        if (!t) {
          tracks.set(key, { value, previous: undefined, since: tracksPrimed ? now : -Infinity });
        } else if (t.value !== value) {
          t.previous = t.value;
          t.value = value;
          t.since = now;
        }
        const cur = tracks.get(key)!;
        return { since: cur.since, previous: cur.previous as T | undefined };
      },
    };
  };

  const renderRoute = (): UINode => {
    const c = model.client;
    const s = safe();
    if (c.phase === 'closed') return renderClosed(model, appActions, s);
    if (c.phase === 'in-room' && c.room) {
      if (c.room.status === 'lobby') {
        ui?.setTicking(false);
        resetTracks();
        return model.showRules ? renderRules(model, appActions, s) : renderLobby(model, appActions, s);
      }
      const ctx = gameContext();
      if (ctx) {
        tickRequested = false;
        const node = currentGame().presentation.render(ctx);
        tracksPrimed = true;
        ui?.setTicking((ctx.remainingMs !== null && !ctx.paused) || tickRequested);
        return wrapGame(node, model, appActions, c.room);
      }
      return renderLobby(model, appActions, s);
    }
    ui?.setTicking(false);
    resetTracks();
    if (model.route === 'manual') return renderManualJoin(model, appActions, s);
    if (model.route === 'join' || c.phase === 'joining') return renderJoin(model, appActions, s);
    if (model.route === 'about') return renderAbout(model, appActions, s);
    if (model.route === 'apps') return renderAppHome(model, appActions, s);
    return renderHome(model, appActions, s);
  };

  const scene: Scene = {
    id: 'root',
    render: () => withInputHint(renderRoute(), model, safe()),
  };

  // ---- 生命周期 -----------------------------------------------------------

  const applyVisibility = (v: boolean): void => {
    if (v === visible) return;
    visible = v;
    // 离开页面立即隐藏身份卡等私密界面
    local = {};
    ui?.setVisible(v);
    client?.setVisible(v);
    host?.setHostVisible(v);
    if (!v) browser?.stop();
    else if (model.route === 'join' && model.client.phase !== 'in-room') browser?.start();
    notify();
  };

  return {
    instanceId,
    actions,
    async start() {
      if (started || disposed) return;
      started = true;
      ui = createUiApp(platform);
      ui.setScene(scene);
      const savedNick = await platform.storage.get(NICK_KEY).catch(() => null);
      // 旧版本允许自由输入昵称：保存的昵称不在昵称池中时丢弃，重新分配
      if (savedNick && isAllowedNickname(savedNick) && !model.nickname) model.nickname = savedNick;
      // 首次启动：从昵称池随机分配并保存，之后保持不变
      if (!model.nickname) setNickname(await pickNickname(platform.random));
      // 旧版 Web 由房主浏览器运行 Host，其恢复记录已无法使用
      if (createHostedRoom) await platform.storage.remove('session').catch(() => undefined);
      try {
        ids = await createIdFactory(platform.random);
        // 联网在第一次开房 / 加入时才连接（ensureOnline）
        if (!online) endpoint = await transport.start();
      } catch (e) {
        patch({ bootError: e instanceof Error ? e.message : String(e) });
        return;
      }
      if (disposed) return;
      reliable = createReliableNode({ transport, clock: platform.clock, nextMessageId: () => ids!.next('m') });
      net = createDeviceNet({ reliable, clock: platform.clock });
      client = createPlayerClient({
        net, clock: platform.clock, ids, storage: platform.storage, gameId: selected.rules.id, sessionKey,
        ...(createHostedRoom ? { onAnnounce: (text) => platform.audio.announce(text) } : {}),
      });
      if (createHostedRoom && transport.onEndpointUnavailable) {
        offs.push(transport.onEndpointUnavailable((address) => client?.roomUnavailable(address)));
      }
      // 局域网：多个游戏时广播搜索所有游戏的房间，加入页只列出当前游戏的。联网没有房间发现，凭房间号加入
      if (!online) {
        const b = createRoomBrowser({ net, clock: platform.clock, ids, gameId: multiGame ? undefined : selected.rules.id });
        browser = b;
        offs.push(b.subscribe(() => patch({ rooms: visibleRooms(), searching: b.searching })));
      }
      offs.push(
        client.subscribe((s) => {
          const prev = model.client;
          model.client = s;
          // 恢复会话等方式进入其他游戏的房间时，离开后回到该游戏的首页
          const roomGame = gameById(s.room?.gameId);
          if (roomGame && roomGame !== selected) {
            selected = roomGame;
            model.selectedGame = roomGame.rules.id;
          }
          if (createHostedRoom) {
            // 房主不运行 Host，无需保持常亮；只用于展示房间号和密码
            const owner = s.phase === 'in-room' && s.room?.hostId === s.playerId;
            model.hostInfo = owner ? { address: s.hostAddress, password: s.ownerPassword || null } : null;
            if (s.phase === 'closed') model.saved = null;
          } else if (prev.phase !== 'closed' && s.phase === 'closed') disposeHost();
          const last = s.commands[s.commands.length - 1];
          const prevLast = prev.commands.find((c) => c.commandId === last?.commandId);
          if (last && prevLast?.status === 'pending' && (last.status === 'rejected' || last.status === 'failed')) {
            ui?.toast(`操作失败：${errorText(last.code)}`);
          }
          notify();
        }),
        transport.onError((e) => ui?.toast(`网络错误：${e.message}`)),
        platform.onVisibility(applyVisibility),
      );
      patch({ saved: await client.loadSavedSession() });
    },
    setVisible: applyVisibility,
    setMuted(m) {
      muted = m;
      platform.audio.setMuted(m);
      notify();
    },
    getStatus: () => ({
      started,
      bootError: model.bootError,
      endpoint,
      isHost: host !== null || (createHostedRoom !== undefined && model.hostInfo !== null),
      hostInfo: model.hostInfo,
      network: model.network,
      rooms: model.rooms,
      gameId: model.client.room?.gameId ?? (model.route === 'apps' ? null : selected.rules.id),
      client: model.client,
      visible,
      muted,
    }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    debug: options.debug ? { host: () => host, ui: () => ui, game: currentGame } : null,
    async dispose() {
      if (disposed) return;
      disposed = true;
      offs.forEach((off) => off());
      host?.dispose();
      host = null;
      browser?.dispose();
      client?.dispose();
      net?.dispose();
      reliable?.dispose();
      ui?.dispose();
      listeners.clear();
      platform.keepScreenOn(false);
      await transport.stop().catch(() => undefined);
    },
  };
}
