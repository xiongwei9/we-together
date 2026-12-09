import { ROOM_CODE, type RoomCreation, type SavedSession } from '@we/multiplayer';

export function createHostedRoomApi(socketUrl: URL): (input: RoomCreation) => Promise<SavedSession> {
  const url = new URL(socketUrl);
  url.protocol = socketUrl.protocol === 'wss:' ? 'https:' : 'http:';
  url.pathname = `${url.pathname.replace(/\/$/, '')}/rooms`;

  return async (input) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      const error = (await response.json().catch(() => null)) as { code?: unknown } | null;
      throw new Error(typeof error?.code === 'string' ? error.code : '无法创建联网房间');
    }
    const saved = (await response.json()) as Partial<SavedSession> | null;
    if (!saved || typeof saved.hostAddress !== 'string' || !ROOM_CODE.test(saved.hostAddress) || saved.endpoint?.kind !== 'relay' || saved.endpoint.peer !== saved.hostAddress ||
      typeof saved.roomId !== 'string' || typeof saved.playerId !== 'string' || typeof saved.credential !== 'string' || typeof saved.nickname !== 'string') {
      throw new Error('服务器返回了无效的房间信息');
    }
    return saved as SavedSession;
  };
}
