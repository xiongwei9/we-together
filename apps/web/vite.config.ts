import { defineConfig } from 'vite';

/**
 * Web 客户端（真实玩家使用，非模拟器）：单个 app 实例占满页面，只支持联网模式。
 * 开发和预览时将 `/game` 和 `/game/rooms` 代理到 `pnpm dev:server`。
 * dev 与 preview 监听所有网卡，局域网内其他设备可通过本机 IP 访问。
 */
const gameProxy = { '/game': { target: 'http://localhost:8787', ws: true } };

export default defineConfig({
  build: { outDir: '../../dist/web', emptyOutDir: true, target: 'es2020' },
  server: { host: true, port: 5174, proxy: gameProxy },
  preview: { host: true, port: 4174, proxy: gameProxy },
});
