import { buildServer } from './server.js';

/**
 * 入口：PORT（默认 8787）、HOST（默认 0.0.0.0）。
 * TRUST_PROXY：部署在反向代理后时设置，`true` 表示信任所有代理，也可填代理地址（如 `127.0.0.1`）。
 */
const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '0.0.0.0';
const trustProxy = process.env.TRUST_PROXY;

const app = await buildServer({ logger: true, trustProxy: trustProxy === 'true' ? true : trustProxy || undefined });

const shutdown = (): void => {
  app.close().then(
    () => process.exit(0),
    () => process.exit(1),
  );
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port, host });
