export type ProfileStats = {
  completedLevels: number;
  totalStars: number;
  threeStarLevels: number;
  collectedCount: number;
  maxCombo: number;
  dailyStreak: number;
  dailyCompleted: number;
  totalFound: number;
  perfectLevels: number;
};

export type AchievementDef = {
  id: string;
  title: string;
  desc: string;
  metric: keyof ProfileStats;
  target: number;
};

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-clear', title: '初出茅庐', desc: '通关第 1 个关卡', metric: 'completedLevels', target: 1 },
  { id: 'star-10', title: '小有名气', desc: '累计获得 10 颗星', metric: 'totalStars', target: 10 },
  { id: 'star-3x5', title: '三星达人', desc: '5 个关卡拿到 3 星', metric: 'threeStarLevels', target: 5 },
  { id: 'combo-5', title: '连击高手', desc: '单局连续答对 5 个字', metric: 'maxCombo', target: 5 },
  { id: 'combo-10', title: '行云流水', desc: '单局连续答对 10 个字', metric: 'maxCombo', target: 10 },
  { id: 'collect-30', title: '字库学徒', desc: '字库收录 30 个字', metric: 'collectedCount', target: 30 },
  { id: 'collect-100', title: '字库达人', desc: '字库收录 100 个字', metric: 'collectedCount', target: 100 },
  { id: 'collect-160', title: '字海拾贝', desc: '字库收录 160 个字', metric: 'collectedCount', target: 160 },
  { id: 'daily-3', title: '三日之约', desc: '连续 3 天完成每日一题', metric: 'dailyStreak', target: 3 },
  { id: 'daily-7', title: '一周全勤', desc: '连续 7 天完成每日一题', metric: 'dailyStreak', target: 7 },
  { id: 'nohint-3', title: '裸眼识丁', desc: '不靠提示通关 3 个关卡', metric: 'perfectLevels', target: 3 },
  { id: 'found-200', title: '寻字二百', desc: '累计找出 200 个字', metric: 'totalFound', target: 200 },
];

export type AchievementState = AchievementDef & { unlocked: boolean; progress: number };

export function evaluateAchievements(stats: ProfileStats, unlocked: Record<string, number>): AchievementState[] {
  return ACHIEVEMENTS.map((def) => {
    const value = stats[def.metric];
    return {
      ...def,
      unlocked: unlocked[def.id] !== undefined || value >= def.target,
      progress: Math.min(value, def.target),
    };
  });
}
