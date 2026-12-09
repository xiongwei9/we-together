import type { GamePluginDefinition } from '@we/game-app';
import { chooseBotAction } from './rules/bot';
import { werewolfRules } from './rules/plugin';
import type { WerewolfPlayerView } from './rules/types';
import { werewolfPresentation } from './scenes/presentation';

/** 静态注册：Host 使用规则插件，Client 使用表现插件 */
export const werewolfGame: GamePluginDefinition = {
  rules: werewolfRules,
  presentation: werewolfPresentation,
  icon: '🐺',
  summary: '6 / 9 人 · 身份推理',
  description: '狼人题材的阵营对抗推理游戏：夜晚暗中行动，白天轮流发言、投票放逐，找出隐藏在身边的狼人。',
  bot: (view, rng) => chooseBotAction(view as WerewolfPlayerView, rng),
};
