import { describe, expect, it } from 'vitest';
import { createGameInstance, type GameInstance } from '@we/game-app';
import { lostCitiesGame } from '@we/lost-cities';
import { createHeadlessWorld, createSeededRandom } from '@we/testing';
import { werewolfGame } from '@we/werewolf';
import { werewolfRules } from '@we/werewolf/rules';
import webPkg from '../apps/web/package.json';
import wechatPkg from '../apps/wechat/package.json';
import frameworkPkg from '../packages/framework/package.json';
import gameAppPkg from '../packages/game-app/package.json';
import multiplayerPkg from '../packages/multiplayer/package.json';
import platformPkg from '../packages/platform/package.json';
import lostCitiesPkg from '../games/lost-cities/package.json';
import werewolfPkg from '../games/werewolf/package.json';
import { createFakePlatform, type FakePlatform } from './fake-platform';

/** 上线合规约束的回归测试，背景见 docs/COMPLIANCE.md */

type Device = { inst: GameInstance; platform: FakePlatform };

const texts = (d: Device): string[] => d.inst.debug!.ui()!.texts();

function click(d: Device, label: string): void {
  const items = d.inst.debug!.ui()!.pressables();
  const hit = items.filter((p) => !p.disabled && p.label.includes(label)).at(-1);
  if (!hit) throw new Error(`no pressable "${label}": ${items.map((p) => `[${p.label}]`).join(' ')}`);
  d.platform.tap(hit.x + hit.w / 2, hit.y + hit.h / 2);
}

describe('上线合规', () => {
  it('游戏名称与介绍不含「狼人杀」等他人商标、设计者或发行商，也不含「杀」字', () => {
    for (const g of [werewolfGame, lostCitiesGame]) {
      for (const t of [g.rules.title, g.summary ?? '', g.description ?? '']) expect(t).not.toMatch(/杀|Knizia|KOSMOS/i);
    }
  });

  it('正式入口及其打包的包只依赖本仓库的 @we/* 包，不引入第三方运行时代码', () => {
    for (const pkg of [webPkg, wechatPkg, frameworkPkg, gameAppPkg, multiplayerPkg, platformPkg, lostCitiesPkg, werewolfPkg]) {
      const deps = Object.keys((pkg as { dependencies?: Record<string, string> }).dependencies ?? {});
      expect(deps.filter((d) => !d.startsWith('@we/')), pkg.name).toEqual([]);
    }
  });

  it('昵称只能来自昵称池：忽略非法初始昵称和旧版保存的自由昵称，界面没有昵称输入；首页可打开关于与隐私', async () => {
    const world = createHeadlessWorld({ seed: 41, networkId: 'compliance-net' });
    const platform = createFakePlatform({ clock: world.clock, random: createSeededRandom(4101) });
    await platform.storage.set('nickname', '自由输入的昵称');
    const d: Device = {
      inst: createGameInstance({
        instanceId: 'p1',
        platform,
        transport: world.network.createTransport('p1'),
        games: [werewolfGame, lostCitiesGame],
        debug: true,
        defaultNickname: '任意文本',
      }),
      platform,
    };
    const starting = d.inst.start();
    await world.run(100);
    await starting;

    const nick = (await platform.storage.get('nickname')) ?? '';
    expect(nick).not.toBe('自由输入的昵称');
    expect(nick).not.toBe('任意文本');
    expect(nick).not.toBe('');
    click(d, '关于与隐私');
    await world.run(50);
    expect(texts(d)).toContain('隐私说明');
    click(d, '返回');
    await world.run(50);
    expect(texts(d)).toContain('选择游戏');
    // 游戏首页没有昵称输入框；开房只询问房间密码，房间内使用分配的昵称
    click(d, '月夜狼踪');
    await world.run(50);
    expect(texts(d)).not.toContain('我的昵称');
    expect(d.inst.debug!.ui()!.pressables().some((p) => p.label.includes('修改'))).toBe(false);
    const asked: string[] = [];
    platform.promptText = async (opts) => {
      asked.push(opts.title);
      return '';
    };
    click(d, '创建房间');
    await world.run(300);
    expect(asked).toEqual(['房间密码（可选，留空则不设密码）']);
    expect(d.inst.getStatus().client.room?.players[0]?.nickname).toBe(nick);
    await d.inst.dispose();
  });

  it('不显示网络发来的非法昵称：改过的客户端发来的房主昵称在房间列表和大厅中显示为「玩家」', async () => {
    const world = createHeadlessWorld({ seed: 43, networkId: 'compliance-net-2' });
    const hostDev = await world.createDevice('h');
    await world.createHost(hostDev, werewolfRules, { nickname: '不当昵称' });
    const platform = createFakePlatform({ clock: world.clock, random: createSeededRandom(4301) });
    const d: Device = {
      inst: createGameInstance({ instanceId: 'p2', platform, transport: world.network.createTransport('p2'), games: [werewolfGame], debug: true }),
      platform,
    };
    const starting = d.inst.start();
    await world.run(100);
    await starting;
    click(d, '加入房间');
    await world.run(1500);
    expect(d.inst.getStatus().rooms[0]?.hostName).toBe('不当昵称');
    expect(texts(d)).toContain('玩家 的房间');
    expect(texts(d).some((t) => t.includes('不当昵称'))).toBe(false);
    void d.inst.actions.joinDiscovered(d.inst.getStatus().rooms[0]!.key);
    await world.run(1500);
    expect(d.inst.getStatus().client.phase).toBe('in-room');
    expect(texts(d).some((t) => t.includes('不当昵称'))).toBe(false);
    expect(texts(d)).toContain('玩家');
    await d.inst.dispose();
  });
});
