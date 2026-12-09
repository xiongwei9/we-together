import type { GamePluginDefinition } from '@we/game-app';
import { chooseBotAction } from './rules/bot';
import { lostCitiesRules } from './rules/plugin';
import type { LostCitiesPlayerView } from './rules/types';
import { lostCitiesPresentation } from './scenes/presentation';

/** 静态注册：Host 使用规则插件，Client 使用表现插件 */
export const lostCitiesGame: GamePluginDefinition = {
  rules: lostCitiesRules,
  presentation: lostCitiesPresentation,
  icon: '🗺️',
  summary: '2 人 · 策略卡牌',
  description: '双人探险主题策略卡牌：经营五条探险路线，权衡投资与风险，三轮累计得分高者获胜。',
  bot: (view, rng) => chooseBotAction(view as LostCitiesPlayerView, rng),
};
