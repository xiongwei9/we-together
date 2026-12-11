import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createGameInstance, type GameInstance, type GamePluginDefinition } from '@we/game-app';
import { lostCitiesGame } from '@we/lost-cities';
import type { LostCitiesPlayerView } from '@we/lost-cities/rules';
import { createRelayTransport, type RelayConnect } from '@we/multiplayer';
import type { Clock } from '@we/platform';
import { createSeededRandom, createSeededRng } from '@we/testing';
import { werewolfGame } from '@we/werewolf';
import type { WerewolfPlayerView } from '@we/werewolf/rules';
import { createFakePlatform, type FakePlatform } from '../../../tests/fake-platform';
import { createHostedRoomApi } from '../../web/src/rooms';
import { buildServer, type ServerOptions } from '../src/server.js';

/** 联网需要真实 I/O：使用真实时钟 */
const clock: Clock = {
  now: () => performance.now(),
  setTimeout(fn, ms) {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
};

const nodeConnect: RelayConnect = (url, h) => {
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => h.open();
  ws.onmessage = (ev) => h.message(typeof ev.data === 'string' ? ev.data : new Uint8Array(ev.data as ArrayBuffer));
  ws.onclose = () => h.close();
  return { send: (d) => ws.send(d), close: () => ws.close() };
};

type Device = { inst: GameInstance; platform: FakePlatform };

function click(d: Device, label: string | RegExp): void {
  const items = d.inst.debug!.ui()!.pressables();
  const match = items.filter((p) => !p.disabled && (typeof label === 'string' ? p.label.includes(label) : label.test(p.label)));
  const target = match[match.length - 1];
  if (!target) throw new Error(`no pressable "${String(label)}" on ${d.inst.instanceId}: ${items.map((p) => `[${p.label}${p.disabled ? '×' : ''}]`).join(' ')}`);
  d.platform.tap(target.x + target.w / 2, target.y + target.h / 2);
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** 等待条件成立，再等几帧让 Canvas UI 按新状态重新布局 */
const waitFor = async (cond: () => boolean, ms = 10_000): Promise<void> => {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error('timeout');
    await sleep(10);
  }
  await sleep(50);
};

let app: FastifyInstance | null = null;
const devices: Device[] = [];

afterEach(async () => {
  for (const d of devices.splice(0)) await d.inst.dispose();
  await app?.close();
  app = null;
});

describe('app 联网模式（Web 入口：Canvas UI + 真实中继服务器）', () => {
  it('房主开房得到房间号，另一台输入房间号加入并完成一局；启动时不连接服务器', async () => {
    app = await buildServer();
    await app.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.address();
    if (!address || typeof address === 'string') throw new Error('no address');
    const url = `ws://127.0.0.1:${address.port}/relay`;
    for (const i of [1, 2]) {
      const platform = createFakePlatform({ clock, random: createSeededRandom(500 + i) });
      const inst = createGameInstance({
        instanceId: `p${i}`,
        platform,
        network: 'online',
        transport: createRelayTransport({ url, connect: nodeConnect, clock }),
        games: [lostCitiesGame],
        debug: true,
        defaultNickname: `玩家${i}`,
      });
      devices.push({ inst, platform });
    }
    await Promise.all(devices.map((d) => d.inst.start()));
    const [host, guest] = devices as [Device, Device];
    const texts = (d: Device): string[] => d.inst.debug!.ui()!.texts();
    const view = (d: Device): LostCitiesPlayerView | null => (d.inst.getStatus().client.snapshot?.view as LostCitiesPlayerView) ?? null;
    await sleep(50);
    const health = async (): Promise<{ online: number }> => (await (await fetch(`http://127.0.0.1:${address.port}/health`)).json()) as { online: number };
    // 第一次开房 / 加入时才连接服务器
    expect((await health()).online).toBe(0);
    expect(host.inst.getStatus().network).toBe('online');

    // 房主：创建房间（不设密码）→ 大厅显示 6 位房间号
    host.platform.prompts.push('');
    click(host, '创建房间');
    await waitFor(() => host.inst.getStatus().client.phase === 'in-room');
    const info = host.inst.getStatus().hostInfo!;
    expect(info.address).toMatch(/^\d{6}$/);
    click(host, '完成');
    await sleep(50);
    expect(texts(host)).toContain(info.address!);

    // 玩家：输入房间号加入
    click(guest, '输入房间号加入');
    await sleep(50);
    expect(texts(guest)).toContain('输入房间号');
    guest.platform.prompts.push(info.address!);
    click(guest, /^房间号/);
    await sleep(50);
    click(guest, /^加入$/);
    await waitFor(() => guest.inst.getStatus().client.phase === 'in-room');
    expect(texts(guest).some((t) => t.includes(`联网房间号 ${info.address}`))).toBe(true);

    click(guest, /^准备$/);
    await waitFor(() => !!host.inst.getStatus().client.room?.players.every((p) => p.ready || p.isHost));
    await sleep(50);
    click(host, '开始游戏');
    await waitFor(() => view(host)?.phase === 'play');

    const rng = createSeededRng(9);
    await waitFor(() => {
      for (const d of devices) {
        const v = view(d);
        if (!v || d.inst.getStatus().client.commands.some((c) => c.status === 'pending')) continue;
        const a = lostCitiesGame.bot!(v, rng);
        if (a) d.inst.actions.sendGameAction(a);
      }
      return view(host)?.phase === 'round-end';
    }, 30_000);
    expect(view(guest)?.history).toHaveLength(1);
  }, 40_000);

  it('服务器不可达时照常进入 app，开房失败并提示', async () => {
    const platform = createFakePlatform({ clock, random: createSeededRandom(7) });
    const inst = createGameInstance({
      instanceId: 'p1',
      platform,
      network: 'online',
      transport: createRelayTransport({ url: 'ws://127.0.0.1:1/relay', connect: nodeConnect, clock, connectTimeoutMs: 2000 }),
      games: [lostCitiesGame],
      debug: true,
      defaultNickname: '玩家',
    });
    const d: Device = { inst, platform };
    devices.push(d);
    await inst.start();
    expect(inst.getStatus().bootError).toBeNull();
    expect(await inst.actions.createRoom({ password: '' })).toBe(false);
    expect(inst.getStatus().client.phase).toBe('idle');
    await sleep(50);
    expect(inst.debug!.ui()!.texts().some((t) => t.startsWith('无法连接联网服务器'))).toBe(true);
    // 仍可再次尝试（不会卡在 busy）
    expect(await inst.actions.createRoom({ password: '' })).toBe(false);
  }, 20_000);
});

describe('服务端托管 Web 房间', () => {
  const client = (d: Device) => d.inst.getStatus().client;
  let serverBase = '';
  const gameRooms = async (): Promise<number> =>
    ((await (await fetch(`${serverBase}/health`)).json()) as { game: { rooms: number } }).game.rooms;
  const postRoom = (body: unknown): Promise<Response> =>
    fetch(`${serverBase}/game/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const startHostedGame = async (game: GamePluginDefinition, serverOptions?: ServerOptions) => {
    app = await buildServer(serverOptions);
    await app.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.address();
    if (!address || typeof address === 'string') throw new Error('no address');
    const url = new URL(`ws://127.0.0.1:${address.port}/game`);
    serverBase = `http://127.0.0.1:${address.port}`;
    return async (i: number, storage?: FakePlatform['storage'], connect = nodeConnect): Promise<Device> => {
      const platform = createFakePlatform({ clock, storage, random: createSeededRandom(700 + i) });
      const inst = createGameInstance({
        instanceId: `web${i}`, platform, network: 'online', games: [game], debug: true,
        defaultNickname: `玩家${i}`, transport: createRelayTransport({ url: url.href, connect, clock }),
        createHostedRoom: createHostedRoomApi(url),
      });
      const device = { inst, platform };
      devices.push(device);
      await inst.start();
      return device;
    };
  };

  it('房主关页后保留原对局，凭浏览器存储恢复原座位并完成结算', async () => {
    // 房主离开时限远小于掉线判定与恢复耗时：对局中不应因此关闭房间
    const makeDevice = await startHostedGame(lostCitiesGame, { gameRooms: { ownerAwayMs: 3000 } });
    const view = (d: Device) => client(d).snapshot?.view as LostCitiesPlayerView | undefined;
    const owner = await makeDevice(1);
    const guest = await makeDevice(2);
    expect(await owner.inst.actions.createRoom({ password: '1212' })).toBe(true);
    expect(owner.inst.debug!.host()).toBeNull();
    expect(owner.inst.getStatus().isHost).toBe(true);
    const code = owner.inst.getStatus().hostInfo!.address!;
    expect(code).toMatch(/^\d{6}$/);
    const endpoint = owner.inst.getStatus().endpoint;
    expect(endpoint).toMatchObject({ kind: 'relay', peer: expect.stringMatching(/^[a-f0-9]{32}$/) });
    expect(await guest.inst.actions.joinRoom(code, '0000')).toBe(false);
    expect(client(guest).error).toBe('BAD_PASSWORD');
    expect(await guest.inst.actions.joinRoom(code, '1212')).toBe(true);
    expect(client(guest).ownerPassword).toBeUndefined();

    guest.inst.actions.setReady(true);
    await waitFor(() => client(owner).room?.players.every((p) => p.ready) === true);
    guest.inst.actions.startMatch();
    await waitFor(() => client(guest).commands.some((c) => c.code === 'NOT_HOST'));
    owner.inst.actions.startMatch();
    await waitFor(() => view(owner)?.phase === 'play' && view(guest)?.phase === 'play');
    const first = view(owner)?.pendingAction === 'play' ? owner : guest;
    first.inst.actions.sendGameAction({ type: 'DISCARD', cardId: view(first)!.me!.hand[0]!.id });
    await waitFor(() => view(owner)?.phase === 'draw' && view(guest)?.phase === 'draw');
    const { roomId, matchId } = client(owner).room!;
    const ownerId = client(owner).playerId;
    const ownerView = view(owner);
    expect(view(guest)?.me?.playerId).toBe(client(guest).playerId);
    expect(view(guest)).not.toHaveProperty('seed');

    await owner.inst.dispose();
    await waitFor(() => client(guest).snapshot?.paused?.disconnected.includes(ownerId!) === true, 15_000);
    expect(client(guest).room?.matchId).toBe(matchId);
    const stranger = await makeDevice(3);
    expect(await stranger.inst.actions.joinRoom(code, '1212')).toBe(false);
    expect(client(stranger).error).toBe('GAME_IN_PROGRESS');

    const reopened = await makeDevice(4, owner.platform.storage);
    await waitFor(() => reopened.inst.debug!.ui()!.pressables().some((p) => p.label.includes('恢复连接')));
    click(reopened, '恢复连接');
    await waitFor(() => !!view(reopened) && client(guest).snapshot?.paused === null);
    expect(client(reopened).room).toMatchObject({ roomId, matchId, hostId: ownerId });
    expect(client(reopened).playerId).toBe(ownerId);
    expect(reopened.inst.getStatus().hostInfo).toEqual({ address: code, password: '1212' });
    expect(view(reopened)).toEqual(ownerView);

    guest.inst.actions.sendGameAction({ type: 'RESIGN' });
    await waitFor(() => view(reopened)?.result?.winner === ownerId);
    reopened.inst.actions.leaveRoom();
    await waitFor(() => client(guest).phase === 'closed');
  }, 30_000);

  it('离线时房间被解散，重新打开网页会明确提示失效并清除恢复记录', async () => {
    const makeDevice = await startHostedGame(lostCitiesGame);
    const owner = await makeDevice(1);
    const guest = await makeDevice(2);
    expect(await owner.inst.actions.createRoom({ password: '' })).toBe(true);
    const code = owner.inst.getStatus().hostInfo!.address!;
    expect(await guest.inst.actions.joinRoom(code)).toBe(true);
    const storage = guest.platform.storage;
    await guest.inst.dispose();

    owner.inst.actions.roomCommand({ kind: 'close-room' });
    await waitFor(() => client(owner).phase === 'closed');
    const reopened = await makeDevice(3, storage);
    const ui = reopened.inst.debug!.ui()!;
    await waitFor(() => ui.pressables().some((p) => p.label === '恢复连接'));
    expect(ui.texts()).toContain(`上次的房间（${code}）`);
    click(reopened, '恢复连接');
    await waitFor(() => client(reopened).error === 'ROOM_NOT_FOUND', 2000);
    expect(ui.texts()).toContain('恢复失败：房间已失效，请重新开房或加入其他房间');
    expect(ui.pressables().some((p) => p.label === '恢复连接')).toBe(false);
    expect(await storage.get('hosted-room-session')).toBeNull();
    expect(await reopened.inst.actions.joinRoom(code)).toBe(false);
    expect(client(reopened).error).toBe('ROOM_NOT_FOUND');
  });

  it('房间号下的内部房间 ID 已变化时，旧会话也按房间失效处理', async () => {
    const makeDevice = await startHostedGame(lostCitiesGame);
    const owner = await makeDevice(1);
    expect(await owner.inst.actions.createRoom({ password: '' })).toBe(true);
    const storage = owner.platform.storage;
    const saved = JSON.parse((await storage.get('hosted-room-session'))!);
    await storage.set('hosted-room-session', JSON.stringify({ ...saved, roomId: 'previous-room' }));
    const reopened = await makeDevice(2, storage);
    expect(await reopened.inst.actions.resumeSaved()).toBe(false);
    expect(client(reopened).error).toBe('ROOM_NOT_FOUND');
    expect(await storage.get('hosted-room-session')).toBeNull();
    expect(client(owner).room?.status).toBe('lobby');
  });

  it('暂时投递失败会保留恢复记录，点放弃后才清除', async () => {
    const makeDevice = await startHostedGame(lostCitiesGame);
    const owner = await makeDevice(1);
    expect(await owner.inst.actions.createRoom({ password: '' })).toBe(true);
    const storage = owner.platform.storage;
    await owner.inst.dispose();

    const dropDatagrams: RelayConnect = (url, handlers) => ({ ...nodeConnect(url, handlers), send: () => undefined });
    const reopened = await makeDevice(2, storage, dropDatagrams);
    expect(await reopened.inst.actions.resumeSaved()).toBe(false);
    expect(client(reopened).error).toBe('DELIVERY_FAILED');
    expect(await storage.get('hosted-room-session')).not.toBeNull();
    const ui = reopened.inst.debug!.ui()!;
    await waitFor(() => ui.pressables().some((p) => p.label === '恢复连接' && !p.disabled));
    click(reopened, '放弃');
    await waitFor(() => !ui.pressables().some((p) => p.label === '恢复连接'));
    expect(await storage.get('hosted-room-session')).toBeNull();
  }, 12_000);

  it.each([6, 7, 8, 10, 11, 12] as const)('%i 人局在服务端分配身份并向房主发送公开播报', async (board) => {
    const makeDevice = await startHostedGame(werewolfGame);
    const [owner, ...guests] = await Promise.all(Array.from({ length: board }, (_, i) => makeDevice(i + 1)));
    expect(await owner!.inst.actions.createRoom({ password: '', rules: { invalid: 'on' } })).toBe(false);
    const rules = board === 6 ? undefined : { board: String(board) };
    expect(await owner!.inst.actions.createRoom({ password: '', rules })).toBe(true);
    expect(client(owner!).room?.capacity).toEqual({ min: board, max: board });
    const code = owner!.inst.getStatus().hostInfo!.address!;
    expect(await Promise.all(guests.map((guest) => guest.inst.actions.joinRoom(code)))).toEqual(guests.map(() => true));
    for (const guest of guests) guest.inst.actions.setReady(true);
    await waitFor(() => client(owner!).room?.players.every((p) => p.ready) === true);
    owner!.inst.actions.startMatch();
    await waitFor(() => [owner!, ...guests].every((d) => !!client(d).snapshot) && owner!.platform.announcements.length > 0);
    expect(owner!.platform.announcements).toEqual(['游戏开始，请各自查看身份，确认后天黑。']);
    const roles = [owner!, ...guests].map((d) => (client(d).snapshot!.view as WerewolfPlayerView).me?.role);
    expect(roles.filter((role) => role === 'wolf-king')).toHaveLength(board === 8 || board === 11 ? 1 : 0);
    expect(roles.filter((role) => role === 'idiot')).toHaveLength(board === 10 || board === 12 ? 1 : 0);
    expect(roles.filter((role) => role === 'guard')).toHaveLength(board === 11 ? 1 : 0);
    for (const guest of guests) {
      const view = client(guest).snapshot!.view as WerewolfPlayerView;
      expect(view.phase).toBe('reveal');
      expect(view.rules.board).toBe(board);
      expect(view.rules.sheriff).toBe(board === 12);
      expect(view.me?.role).toBeDefined();
      expect(view).not.toHaveProperty('delaySalt');
      expect(guest.platform.announcements).toEqual([]);
    }
  });

  it('开房后房主一直未连接时，短时间内回收房间', async () => {
    await startHostedGame(lostCitiesGame, { gameRooms: { unboundTimeoutMs: 300 } });
    const response = await postRoom({ gameId: 'lost-cities', nickname: '玩家1', password: '', rules: {} });
    expect(response.status).toBe(201);
    expect(await gameRooms()).toBe(1);
    const start = Date.now();
    while ((await gameRooms()) > 0) {
      if (Date.now() - start > 5000) throw new Error('room not reclaimed');
      await sleep(100);
    }
  });

  it('房主在大厅离开超过时限后关闭房间', async () => {
    const makeDevice = await startHostedGame(lostCitiesGame, { gameRooms: { ownerAwayMs: 3000 } });
    const owner = await makeDevice(1);
    const guest = await makeDevice(2);
    expect(await owner.inst.actions.createRoom({ password: '' })).toBe(true);
    const code = owner.inst.getStatus().hostInfo!.address!;
    expect(await guest.inst.actions.joinRoom(code)).toBe(true);
    await owner.inst.dispose();
    await sleep(1000);
    expect(client(guest).phase).toBe('in-room');
    await waitFor(() => client(guest).phase === 'closed', 10_000);
    expect(client(guest).error).toBe('host-left');
    expect(await gameRooms()).toBe(0);
  }, 30_000);

  it('按来源 IP 限制开房频率，/health 报告托管房间数', async () => {
    await startHostedGame(lostCitiesGame, { gameRooms: { createPerMinute: 2 } });
    const body = { gameId: 'lost-cities', nickname: '玩家1', password: '', rules: {} };
    expect((await postRoom(body)).status).toBe(201);
    expect((await postRoom(body)).status).toBe(201);
    const limited = await postRoom(body);
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ code: 'RATE_LIMITED' });
    expect(await gameRooms()).toBe(2);
  });
});
