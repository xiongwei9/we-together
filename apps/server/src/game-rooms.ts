import { randomBytes, randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { lostCitiesRules } from '@we/lost-cities/rules';
import {
  createDeviceNet, createHostAuthority, createIdFactory, createReliableNode, parseRoomCreation,
  type AnyGamePlugin, type HostAuthority, type Packet, type Transport,
} from '@we/multiplayer';
import type { Clock } from '@we/platform';
import { werewolfRules } from '@we/werewolf/rules';
import { createRelayHub, type HubOptions, type HubStats, type PeerSocket } from './hub.js';

const clock: Clock = {
  now: () => performance.now(),
  setTimeout(fn, ms) {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
};
const rules: readonly AnyGamePlugin[] = [lostCitiesRules, werewolfRules];
const MAX_ROOMS = 1000;

export interface GameRoomOptions {
  /** 所有玩家均无活动超过该时长时回收房间 */
  idleTimeoutMs: number;
  /** 房主开房后一直未连接时的回收时长 */
  unboundTimeoutMs: number;
  /** 房主连接后离开，大厅或结算阶段的关闭时长 */
  ownerAwayMs: number;
  /** 每个来源 IP 每分钟可开房次数，也是突发上限 */
  createPerMinute: number;
}

export function registerGameRooms(app: FastifyInstance, hubOptions: HubOptions, options: GameRoomOptions): { stats(): HubStats & { rooms: number } } {
  const rooms = new Map<string, { receive(packet: Packet): void; dispose(): void }>();
  const createBuckets = new Map<string, { tokens: number; refilledAt: number }>();
  let closing = false;

  /** 按来源 IP 的令牌桶；部署在反向代理后需开启 trustProxy，否则所有请求共用代理地址 */
  const allowCreate = (ip: string): boolean => {
    const now = hubOptions.now();
    const bucket = createBuckets.get(ip) ?? { tokens: options.createPerMinute, refilledAt: now };
    bucket.tokens = Math.min(options.createPerMinute, bucket.tokens + ((now - bucket.refilledAt) / 60_000) * options.createPerMinute);
    bucket.refilledAt = now;
    createBuckets.set(ip, bucket);
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  };

  const hub = createRelayHub({
    ...hubOptions,
    newId: () => randomBytes(16).toString('hex'),
    onRoomDatagram(roomCode, from, payload) {
      const room = rooms.get(roomCode);
      if (!room) return false;
      room.receive({ from: { kind: 'relay', peer: from }, payload });
      return true;
    },
  });
  const sweeper = setInterval(() => {
    hub.sweep();
    // 已回满的令牌桶与新建等价，可以删除
    const now = hubOptions.now();
    for (const [ip, bucket] of createBuckets) {
      if (bucket.tokens + ((now - bucket.refilledAt) / 60_000) * options.createPerMinute >= options.createPerMinute) createBuckets.delete(ip);
    }
  }, 10_000);
  sweeper.unref();
  app.addHook('preClose', async () => {
    closing = true;
    clearInterval(sweeper);
    for (const room of [...rooms.values()]) room.dispose();
  });

  app.post('/game/rooms', { bodyLimit: 4096 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (closing) return reply.code(503).send({ code: 'SERVER_UNAVAILABLE' });
    const input = parseRoomCreation(request.body);
    if (!input) return reply.code(400).send({ code: 'PROTOCOL' });
    const plugin = rules.find((game) => game.id === input.gameId);
    if (!plugin) return reply.code(400).send({ code: 'WRONG_GAME' });
    let config: unknown = plugin.defaultConfig;
    for (const [key, value] of Object.entries(input.rules)) {
      config = plugin.setRuleOption(config, key, value);
      if (config === null) return reply.code(400).send({ code: 'BAD_RULE' });
    }
    if (!plugin.validateConfig(config).ok) return reply.code(400).send({ code: 'BAD_RULE' });
    if (!allowCreate(request.ip)) return reply.code(429).send({ code: 'RATE_LIMITED' });
    if (rooms.size >= MAX_ROOMS) return reply.code(503).send({ code: 'SERVER_FULL' });
    let code = String(randomInt(100_000, 1_000_000));
    while (rooms.has(code)) code = String(randomInt(100_000, 1_000_000));

    const handlers = new Set<(packet: Packet) => void>();
    const endpoint = { kind: 'relay', peer: code } as const;
    const transport: Transport = {
      start: async () => endpoint,
      stop: async () => handlers.clear(),
      async send(to, bytes) {
        if (to.kind === 'relay') hub.sendFromRoom(code, to.peer, bytes);
      },
      broadcast: async () => undefined,
      onPacket(handler) {
        handlers.add(handler);
        return () => handlers.delete(handler);
      },
      onError: () => () => undefined,
    };
    // 开房期间也保留编号，避免并发创建选用同一个地址。
    const random = { bytes: async (length: number) => randomBytes(length) };
    let host: HostAuthority | undefined;
    let net: ReturnType<typeof createDeviceNet> | undefined;
    let reliable: ReturnType<typeof createReliableNode> | undefined;
    const room = {
      receive: (packet: Packet) => handlers.forEach((handler) => handler(packet)),
      dispose() {
        if (rooms.get(code) === room) rooms.delete(code);
        const authority = host;
        host = undefined;
        authority?.dispose();
        net?.dispose();
        reliable?.dispose();
      },
    };
    rooms.set(code, room);
    try {
      const ids = await createIdFactory(random);
      reliable = createReliableNode({ transport, clock, nextMessageId: () => ids.next('m') });
      net = createDeviceNet({ reliable, clock });
      host = await createHostAuthority({
        net, clock, random, ids, plugin, config, address: code, password: input.password,
        hosted: { ownerNickname: input.nickname, idleTimeoutMs: options.idleTimeoutMs, unboundTimeoutMs: options.unboundTimeoutMs, ownerAwayMs: options.ownerAwayMs },
      });
      // 开房期间服务端开始关闭，房间已被回收
      if (rooms.get(code) !== room) {
        room.dispose();
        return reply.code(503).send({ code: 'SERVER_UNAVAILABLE' });
      }
      host.onClosed(room.dispose);
      return reply.code(201).send({
        hostAddress: code, endpoint, roomId: host.roomId, ...host.ownerSession, nickname: input.nickname,
      });
    } catch (error) {
      room.dispose();
      throw error;
    }
  });

  app.get('/game', { websocket: true }, (socket, request) => {
    const query = request.query as { id?: unknown; token?: unknown };
    const claim = typeof query.id === 'string' && typeof query.token === 'string' ? { id: query.id, token: query.token } : undefined;
    const peer: PeerSocket = {
      sendText: (message) => socket.send(message),
      sendBinary: (bytes) => socket.send(bytes),
      close: (code, reason) => socket.close(code, reason),
    };
    const assigned = hub.connect(peer, claim);
    if (!assigned) {
      socket.close(1013, 'server full');
      return;
    }
    socket.on('message', (data, isBinary) => {
      if (!isBinary || !hub.owns(assigned.id, peer)) return;
      const bytes = Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);
      hub.receive(assigned.id, bytes);
    });
    socket.on('close', () => hub.disconnect(assigned.id, peer));
    socket.on('error', () => hub.disconnect(assigned.id, peer));
  });

  return { stats: () => ({ ...hub.stats(), rooms: rooms.size }) };
}
