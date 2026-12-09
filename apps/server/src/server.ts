import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { createRelayHub, type PeerSocket } from './hub.js';
import { registerGameRooms, type GameRoomOptions } from './game-rooms.js';

/** 联网服务的运行选项，涵盖 Web 托管房间和模拟器中继。 */
export interface ServerOptions {
  logger?: boolean;
  /** 断线后编号（房间号）保留时间 */
  reserveMs?: number;
  maxPeers?: number;
  ratePerSecond?: number;
  rateBurst?: number;
  /** 单帧上限：可靠层数据报 ≤ 1200 字节，留出余量 */
  maxFrameBytes?: number;
  /** 测试注入：编号生成 */
  newId?: () => string;
  /** 部署在反向代理后时信任 X-Forwarded-For，开房限流按真实来源 IP 计算 */
  trustProxy?: boolean | string;
  /** Web 托管房间的回收时长与开房限流 */
  gameRooms?: Partial<GameRoomOptions>;
}

export async function buildServer(options: ServerOptions = {}): Promise<FastifyInstance> {
  // 日志中去掉查询串：重连 URL 带有令牌
  const app = Fastify({
    trustProxy: options.trustProxy ?? false,
    logger: options.logger ? { serializers: { req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url.split('?')[0] }) } } : false,
  });
  const maxFrameBytes = options.maxFrameBytes ?? 4096;
  await app.register(websocket, { options: { maxPayload: maxFrameBytes } });

  const hubOptions = {
    now: () => Date.now(),
    reserveMs: options.reserveMs ?? 60_000,
    maxPeers: options.maxPeers ?? 5_000,
    ratePerSecond: options.ratePerSecond ?? 200,
    rateBurst: options.rateBurst ?? 400,
    newId: options.newId,
  };
  // /relay 与 /game 各自使用一个 hub，连接上限与限速分别计算
  const hub = createRelayHub(hubOptions);
  const gameRooms = registerGameRooms(app, hubOptions, {
    idleTimeoutMs: 30 * 60_000,
    unboundTimeoutMs: 2 * 60_000,
    ownerAwayMs: 10 * 60_000,
    createPerMinute: 10,
    ...options.gameRooms,
  });
  const sweeper = setInterval(() => hub.sweep(), 10_000);
  sweeper.unref();
  app.addHook('onClose', async () => clearInterval(sweeper));

  app.get('/health', async () => ({ ok: true, ...hub.stats(), game: gameRooms.stats() }));

  app.get('/relay', { websocket: true }, (socket, request) => {
    const query = request.query as { id?: unknown; token?: unknown };
    const claim = typeof query.id === 'string' && typeof query.token === 'string' ? { id: query.id, token: query.token } : undefined;
    const peer: PeerSocket = {
      sendText: (text) => socket.send(text),
      sendBinary: (bytes) => socket.send(bytes),
      close: (code, reason) => socket.close(code, reason),
    };
    const assigned = hub.connect(peer, claim);
    if (!assigned) {
      socket.close(1013, 'server full');
      return;
    }
    socket.on('message', (data, isBinary) => {
      // 只转发二进制帧；客户端文本帧没有用途，忽略
      if (!isBinary) return;
      const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);
      hub.receive(assigned.id, new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
    });
    socket.on('close', () => hub.disconnect(assigned.id, peer));
    socket.on('error', () => hub.disconnect(assigned.id, peer));
  });

  return app;
}
