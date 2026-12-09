import type { RandomSource } from '@we/platform';

/**
 * 预设昵称池：首次启动时随机分配并保存，界面不提供修改。
 * 游戏内不出现任何玩家自由输入的文本，免去内容安全审核（见 docs/COMPLIANCE.md）。
 * 新增词条前确认不含他人商标、品牌、真实人名及不当用语。
 */
const NICKNAMES: readonly string[] = [
  '月下独行',
  '夜猫子',
  '星河旅人',
  '晚风知意',
  '半糖去冰',
  '柠檬汽水',
  '芝士奶盖',
  '云朵棉花糖',
  '摸鱼大师',
  '早睡冠军',
  '熬夜选手',
  '慢半拍',
  '橘子海',
  '薄荷绿',
  '雾里看花',
  '山间小鹿',
  '北极熊',
  '企鹅不怕冷',
  '一只咸鱼',
  '佛系玩家',
  '戏精本精',
  '演技派',
  '老实人',
  '金牌预言',
  '神秘路人',
  '吃瓜群众',
  '冷静分析',
  '直觉超准',
  '逻辑鬼才',
  '不说谎',
  '听我解释',
  '先听发言',
  '跟票侠',
  '警徽守护',
  '昨晚睡得好',
  '天亮请睁眼',
  '月亮不睡',
  '星星点灯',
  '小火锅',
  '烤红薯',
  '糖炒栗子',
  '奶茶续命',
  '咖啡不加糖',
  '可乐加冰',
  '豆浆油条',
  '番茄炒蛋',
  '小笼包',
  '饺子馅',
  '小白兔',
  '橘猫胖胖',
  '柴犬阿福',
  '仓鼠跑轮',
  '刺猬抱抱',
  '海獭漂漂',
  '松鼠囤货',
  '树懒慢慢',
  '纸飞机',
  '风筝线',
  '旧书签',
  '小板凳',
  '回形针',
  '铅笔头',
  '晴天娃娃',
  '雨后彩虹',
];

/** 兜底名「玩家」或「玩家N」：模拟器与测试使用，也是不在池中的昵称的显示替代 */
const FALLBACK = /^玩家\d{0,2}$/;

/** 昵称是否允许显示：只接受预设昵称池中的词条和兜底名 */
export const isAllowedNickname = (nick: string): boolean => FALLBACK.test(nick) || NICKNAMES.includes(nick);

/**
 * 显示用昵称：网络 payload 不可信，改过的客户端可能发来任意昵称，不在池中的一律显示为「玩家」。
 * 所有界面显示他人昵称（座位、对局、局域网房间列表）都必须经过这里。
 */
export const displayNickname = (nick: string): string => (isAllowedNickname(nick) ? nick : '玩家');

/** 从昵称池随机取一个 */
export async function pickNickname(random: RandomSource): Promise<string> {
  const b = await random.bytes(2);
  return NICKNAMES[((b[0]! << 8) | b[1]!) % NICKNAMES.length]!;
}
