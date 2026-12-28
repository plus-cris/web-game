import type { BattleConfig, BattleStats, FighterInput } from "../../../modules/battle/index.ts"

/** 首版可调假设，不代表平衡完成。世界时间和战斗内部时间互不换算。 */
export const BATTLE_CONFIG: BattleConfig = {
  actionLimit: 200,
  distance: 10000,
  defenseK: 100,
  hitK: 100,
  criticalK: 400,
  elementK: 220,
  elementMinMultiplier: 0.1,
}
/** 角色先天五行亲和度 → 属强 / 属抗转化系数（单一数据源；低于基准 220 的弱势五行天生为负值）。 */
export const AFFINITY_ELEMENT_CONVERSION = {
  baseline: 220,
  boostPerPoint: 0.08,
  resistPerPoint: 0.06,
} as const
export const BASE_BATTLE_STATS: BattleStats = {
  maxHp: 100, maxQi: 30, physicalAttack: 12, magicalAttack: 10,
  physicalDefense: 8, magicalDefense: 6, physicalPenetration: 0, magicalPenetration: 0,
  speed: 100, hit: 100, evasion: 0, critical: 0, criticalDamage: 1.5,
  qiRecovery: 3, qiRecoveryFlat: 0, qiRecoveryEfficiency: 0, qiRecoveryPercent: 0,
  shieldPower: 1, cultivationSpeed: 0,
  woodBoost: 0, fireBoost: 0, earthBoost: 0, metalBoost: 0, waterBoost: 0,
  woodResist: 0, fireResist: 0, earthResist: 0, metalResist: 0, waterResist: 0,
}
/** 每个小阶段直接列值；修为进度和五项先天属性不参与。 */
export const REALM_BATTLE_STATS: Readonly<Record<string, BattleStats>> = {
  "凡人:根基": { ...BASE_BATTLE_STATS },
  "炼气:初期": { ...BASE_BATTLE_STATS, maxHp: 150, maxQi: 60, physicalAttack: 20, magicalAttack: 24, physicalDefense: 14, magicalDefense: 16, qiRecovery: 5 },
  "炼气:中期": { ...BASE_BATTLE_STATS, maxHp: 210, maxQi: 90, physicalAttack: 30, magicalAttack: 38, physicalDefense: 22, magicalDefense: 26, qiRecovery: 7 },
  "炼气:后期": { ...BASE_BATTLE_STATS, maxHp: 280, maxQi: 130, physicalAttack: 44, magicalAttack: 56, physicalDefense: 32, magicalDefense: 38, qiRecovery: 10 },
  "炼气:大圆满": { ...BASE_BATTLE_STATS, maxHp: 360, maxQi: 180, physicalAttack: 60, magicalAttack: 78, physicalDefense: 46, magicalDefense: 54, qiRecovery: 14 },
  "筑基:初期": { ...BASE_BATTLE_STATS, maxHp: 620, maxQi: 300, physicalAttack: 98, magicalAttack: 126, physicalDefense: 76, magicalDefense: 88, speed: 108, hit: 112, evasion: 10, critical: 16, qiRecovery: 20 },
  "筑基:中期": { ...BASE_BATTLE_STATS, maxHp: 820, maxQi: 400, physicalAttack: 130, magicalAttack: 168, physicalDefense: 102, magicalDefense: 118, speed: 112, hit: 118, evasion: 16, critical: 22, qiRecovery: 25 },
  "筑基:后期": { ...BASE_BATTLE_STATS, maxHp: 1080, maxQi: 520, physicalAttack: 170, magicalAttack: 220, physicalDefense: 134, magicalDefense: 154, speed: 116, hit: 124, evasion: 22, critical: 28, qiRecovery: 31 },
  "筑基:大圆满": { ...BASE_BATTLE_STATS, maxHp: 1400, maxQi: 680, physicalAttack: 220, magicalAttack: 285, physicalDefense: 172, magicalDefense: 198, speed: 120, hit: 132, evasion: 28, critical: 36, qiRecovery: 38 },
  "金丹:初期": { ...BASE_BATTLE_STATS, maxHp: 2200, maxQi: 1050, physicalAttack: 330, magicalAttack: 420, physicalDefense: 255, magicalDefense: 295, speed: 130, hit: 145, evasion: 36, critical: 48, criticalDamage: 1.6, qiRecovery: 52 },
  "金丹:中期": { ...BASE_BATTLE_STATS, maxHp: 2900, maxQi: 1400, physicalAttack: 430, magicalAttack: 550, physicalDefense: 335, magicalDefense: 385, speed: 136, hit: 155, evasion: 44, critical: 58, criticalDamage: 1.65, qiRecovery: 64 },
  "金丹:后期": { ...BASE_BATTLE_STATS, maxHp: 3800, maxQi: 1850, physicalAttack: 560, magicalAttack: 715, physicalDefense: 435, magicalDefense: 500, speed: 142, hit: 165, evasion: 54, critical: 70, criticalDamage: 1.7, qiRecovery: 78 },
  "金丹:大圆满": { ...BASE_BATTLE_STATS, maxHp: 5000, maxQi: 2400, physicalAttack: 720, magicalAttack: 920, physicalDefense: 560, magicalDefense: 640, speed: 148, hit: 178, evasion: 64, critical: 84, criticalDamage: 1.75, qiRecovery: 96 },
  "元婴:初期": { ...BASE_BATTLE_STATS, maxHp: 7800, maxQi: 3600, physicalAttack: 1080, magicalAttack: 1380, physicalDefense: 830, magicalDefense: 950, speed: 160, hit: 195, evasion: 80, critical: 105, criticalDamage: 1.8, qiRecovery: 130 },
  "元婴:中期": { ...BASE_BATTLE_STATS, maxHp: 10400, maxQi: 4800, physicalAttack: 1420, magicalAttack: 1820, physicalDefense: 1100, magicalDefense: 1260, speed: 168, hit: 210, evasion: 95, critical: 125, criticalDamage: 1.85, qiRecovery: 160 },
  "元婴:后期": { ...BASE_BATTLE_STATS, maxHp: 13800, maxQi: 6400, physicalAttack: 1860, magicalAttack: 2380, physicalDefense: 1440, magicalDefense: 1650, speed: 176, hit: 228, evasion: 112, critical: 148, criticalDamage: 1.9, qiRecovery: 195 },
  "元婴:大圆满": { ...BASE_BATTLE_STATS, maxHp: 18500, maxQi: 8500, physicalAttack: 2450, magicalAttack: 3150, physicalDefense: 1900, magicalDefense: 2180, speed: 186, hit: 250, evasion: 132, critical: 176, criticalDamage: 2.0, qiRecovery: 240 },
}
export const ENEMY_TEMPLATES: Readonly<Record<string, FighterInput>> = {
  "山道野狼": {
    id: "enemy",
    name: "山道野狼",
    stats: { ...BASE_BATTLE_STATS, maxHp: 40, maxQi: 0, physicalAttack: 7, physicalDefense: 3, magicalDefense: 2, speed: 90, hit: 40, qiRecovery: 0, woodBoost: 6, woodResist: 8, fireResist: -12, earthResist: 5 },
    hp: 40,
    qi: 0,
    moves: [],
  },
  "荒村恶匪": {
    id: "enemy",
    name: "荒村恶匪",
    stats: { ...BASE_BATTLE_STATS, maxHp: 48, maxQi: 0, physicalAttack: 8, physicalDefense: 4, magicalDefense: 3, speed: 94, hit: 55, qiRecovery: 0, metalBoost: 8, metalResist: 5, fireResist: -8, waterResist: -5 },
    hp: 48,
    qi: 0,
    moves: [
      { id: "横扫砍击", name: "横扫砍击", weight: 3, qiCost: 0, cooldown: 2, charge: 0, segments: [{ type: "physical", multiplier: 1.25 }], selfEffects: [], enemyEffects: [] },
    ],
  },
  "赤斑妖蛇": {
    id: "enemy",
    name: "赤斑妖蛇",
    element: "火",
    stats: { ...BASE_BATTLE_STATS, maxHp: 85, maxQi: 30, physicalAttack: 11, magicalAttack: 10, physicalDefense: 8, magicalDefense: 8, speed: 102, hit: 95, evasion: 8, qiRecovery: 3, fireBoost: 12, woodBoost: 8, fireResist: 15, woodResist: 10, waterResist: -15 },
    hp: 85,
    qi: 30,
    moves: [
      { id: "毒牙突袭", name: "毒牙突袭", element: "木", weight: 4, qiCost: 6, cooldown: 2, charge: 0, segments: [{ type: "physical", multiplier: 0.9 }, { type: "magical", multiplier: 0.65 }], selfEffects: [], enemyEffects: [] },
    ],
  },
  "青鬃狼妖": {
    id: "enemy",
    name: "青鬃狼妖",
    element: "木",
    stats: { ...BASE_BATTLE_STATS, maxHp: 155, maxQi: 50, physicalAttack: 22, magicalAttack: 18, physicalDefense: 14, magicalDefense: 14, speed: 102, hit: 98, qiRecovery: 5, woodBoost: 16, woodResist: 20, metalResist: -16, fireResist: -12 },
    hp: 155,
    qi: 50,
    moves: [
      { id: "裂风爪", name: "裂风爪", element: "木", weight: 4, qiCost: 8, cooldown: 1, charge: 0, segments: [{ type: "physical", multiplier: 0.8 }, { type: "physical", multiplier: 0.8 }], selfEffects: [], enemyEffects: [] },
      { id: "狂嚎蓄势", name: "狂嚎蓄势", weight: 2, qiCost: 10, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "buff", buff: { id: "狼妖狂意", name: "狼妖狂意", modifiers: [{ stat: "physicalAttack", kind: "percent", value: 0.2 }], duration: 3, reapply: "refresh", maxStacks: 1 } }], enemyEffects: [] },
    ],
  },
  "劫道散修": {
    id: "enemy",
    name: "劫道散修",
    element: "水",
    stats: { ...BASE_BATTLE_STATS, maxHp: 200, maxQi: 95, physicalAttack: 24, magicalAttack: 35, physicalDefense: 19, magicalDefense: 24, speed: 104, hit: 102, qiRecovery: 8, waterBoost: 18, woodBoost: 10, waterResist: 18, earthResist: -18, fireResist: -8 },
    hp: 200,
    qi: 95,
    moves: [
      { id: "阴风刃", name: "阴风刃", element: "水", weight: 4, qiCost: 12, cooldown: 1, charge: 0, segments: [{ type: "magical", multiplier: 1.45 }], selfEffects: [], enemyEffects: [] },
      { id: "灵光盾", name: "灵光盾", weight: 2, qiCost: 10, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "shield", source: { id: "灵光盾", category: "active", amount: 28, maxHpRatio: 0.08, cooldownActions: 0, cooldownSeasons: 1 } }], enemyEffects: [] },
    ],
  },
  "古冢守碑傀": {
    id: "enemy",
    name: "古冢守碑傀",
    element: "土",
    stats: { ...BASE_BATTLE_STATS, maxHp: 280, maxQi: 110, physicalAttack: 42, magicalAttack: 30, physicalDefense: 36, magicalDefense: 34, speed: 92, hit: 100, qiRecovery: 9, earthBoost: 24, metalBoost: 12, earthResist: 30, woodResist: -22, waterResist: -10 },
    hp: 280,
    qi: 110,
    moves: [
      { id: "镇碑重拳", name: "镇碑重拳", element: "土", weight: 4, qiCost: 12, cooldown: 2, charge: 1, segments: [{ type: "physical", multiplier: 2.0 }], selfEffects: [], enemyEffects: [] },
      { id: "石甲护体", name: "石甲护体", weight: 3, qiCost: 12, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "shield", source: { id: "石甲护体", category: "active", amount: 45, maxHpRatio: 0.12, cooldownActions: 0, cooldownSeasons: 1 } }], enemyEffects: [] },
    ],
  },
  "黑市影杀手": {
    id: "enemy",
    name: "黑市影杀手",
    element: "金",
    stats: { ...BASE_BATTLE_STATS, maxHp: 460, maxQi: 220, physicalAttack: 74, magicalAttack: 58, physicalDefense: 52, magicalDefense: 56, speed: 118, hit: 114, evasion: 14, critical: 24, qiRecovery: 15, metalBoost: 28, metalResist: 16, waterResist: 14, fireResist: -20 },
    hp: 460,
    qi: 220,
    moves: [
      { id: "影袭连刺", name: "影袭连刺", element: "金", weight: 5, qiCost: 18, cooldown: 1, charge: 0, segments: [{ type: "physical", multiplier: 0.85 }, { type: "physical", multiplier: 0.85 }, { type: "physical", multiplier: 0.6 }], selfEffects: [], enemyEffects: [] },
    ],
  },
  "血煞巡山使": {
    id: "enemy",
    name: "血煞巡山使",
    element: "火",
    stats: { ...BASE_BATTLE_STATS, maxHp: 640, maxQi: 320, physicalAttack: 88, magicalAttack: 122, physicalDefense: 78, magicalDefense: 86, speed: 112, hit: 118, critical: 20, qiRecovery: 21, fireBoost: 34, fireResist: 28, earthResist: 10, waterResist: -24 },
    hp: 640,
    qi: 320,
    moves: [
      { id: "血煞掌", name: "血煞掌", element: "火", weight: 4, qiCost: 22, cooldown: 1, charge: 0, segments: [{ type: "magical", multiplier: 1.55 }], selfEffects: [], enemyEffects: [] },
      { id: "嗜血汲气", name: "嗜血汲气", element: "火", weight: 2, qiCost: 16, cooldown: 3, charge: 0, segments: [{ type: "magical", multiplier: 0.9 }], selfEffects: [{ type: "heal", flat: 20, maxHpRatio: 0.1 }], enemyEffects: [] },
    ],
  },
  "古墟夺宝客": {
    id: "enemy",
    name: "古墟夺宝客",
    element: "金",
    stats: { ...BASE_BATTLE_STATS, maxHp: 840, maxQi: 420, physicalAttack: 128, magicalAttack: 160, physicalDefense: 102, magicalDefense: 114, speed: 116, hit: 124, evasion: 18, critical: 26, qiRecovery: 26, metalBoost: 36, waterBoost: 22, metalResist: 26, woodResist: 14, fireResist: -22 },
    hp: 840,
    qi: 420,
    moves: [
      { id: "飞剑连斩", name: "飞剑连斩", element: "金", weight: 4, qiCost: 26, cooldown: 1, charge: 0, segments: [{ type: "physical", multiplier: 0.85 }, { type: "magical", multiplier: 1.05 }], selfEffects: [], enemyEffects: [] },
      { id: "护身灵罩", name: "护身灵罩", weight: 2, qiCost: 22, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "shield", source: { id: "护身灵罩", category: "active", amount: 110, maxHpRatio: 0.1, cooldownActions: 0, cooldownSeasons: 1 } }], enemyEffects: [] },
    ],
  },
  "荒原赤瞳妖将": {
    id: "enemy",
    name: "荒原赤瞳妖将",
    element: "火",
    stats: { ...BASE_BATTLE_STATS, maxHp: 1120, maxQi: 560, physicalAttack: 172, magicalAttack: 186, physicalDefense: 138, magicalDefense: 148, speed: 118, hit: 130, evasion: 22, critical: 32, qiRecovery: 33, fireBoost: 44, earthBoost: 28, fireResist: 36, woodResist: 18, waterResist: -28 },
    hp: 1120,
    qi: 560,
    moves: [
      { id: "妖罡裂地", name: "妖罡裂地", element: "土", weight: 4, qiCost: 30, cooldown: 2, charge: 0, segments: [{ type: "physical", multiplier: 1.75 }], selfEffects: [], enemyEffects: [{ type: "interrupt", chance: 0.65 }] },
      { id: "怒血狂化", name: "怒血狂化", weight: 2, qiCost: 24, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "buff", buff: { id: "赤瞳妖怒", name: "赤瞳妖怒", modifiers: [{ stat: "physicalAttack", kind: "percent", value: 0.25 }, { stat: "critical", kind: "flat", value: 20 }], duration: 3, reapply: "refresh", maxStacks: 1 } }], enemyEffects: [] },
    ],
  },
  "古墓千年旱魃": {
    id: "enemy",
    name: "古墓千年旱魃",
    element: "火",
    stats: { ...BASE_BATTLE_STATS, maxHp: 2050, maxQi: 900, physicalAttack: 295, magicalAttack: 340, physicalDefense: 235, magicalDefense: 255, speed: 126, hit: 142, evasion: 28, critical: 42, criticalDamage: 1.6, qiRecovery: 45, fireBoost: 64, earthBoost: 36, fireResist: 58, woodResist: 28, waterResist: -38 },
    hp: 2050,
    qi: 900,
    moves: [
      { id: "赤地焦炎", name: "赤地焦炎", element: "火", weight: 4, qiCost: 42, cooldown: 2, charge: 0, segments: [{ type: "magical", multiplier: 0.95 }, { type: "magical", multiplier: 0.95 }], selfEffects: [], enemyEffects: [] },
      { id: "尸煞护体", name: "尸煞护体", weight: 2, qiCost: 35, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "shield", source: { id: "尸煞护体", category: "active", amount: 240, maxHpRatio: 0.12, cooldownActions: 0, cooldownSeasons: 1 } }], enemyEffects: [] },
    ],
  },
  "血煞堂追魂长老": {
    id: "enemy",
    name: "血煞堂追魂长老",
    element: "火",
    stats: { ...BASE_BATTLE_STATS, maxHp: 2680, maxQi: 1250, physicalAttack: 375, magicalAttack: 490, physicalDefense: 300, magicalDefense: 340, speed: 136, hit: 152, evasion: 38, critical: 55, criticalDamage: 1.65, qiRecovery: 58, fireBoost: 72, fireResist: 48, metalResist: 24, woodResist: -12, waterResist: -34 },
    hp: 2680,
    qi: 1250,
    moves: [
      { id: "血魂夺命印", name: "血魂夺命印", element: "火", weight: 4, qiCost: 52, cooldown: 2, charge: 0, segments: [{ type: "magical", multiplier: 1.85 }], selfEffects: [], enemyEffects: [{ type: "interrupt", chance: 0.8 }] },
      { id: "血盾", name: "血盾", weight: 2, qiCost: 40, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "shield", source: { id: "血煞血盾", category: "active", amount: 300, maxHpRatio: 0.1, cooldownActions: 0, cooldownSeasons: 1 } }, { type: "heal", flat: 80, maxHpRatio: 0.08 }], enemyEffects: [] },
    ],
  },
  "域外天魔探子": {
    id: "enemy",
    name: "域外天魔探子",
    element: "水",
    stats: { ...BASE_BATTLE_STATS, maxHp: 4600, maxQi: 2150, physicalAttack: 640, magicalAttack: 830, physicalDefense: 500, magicalDefense: 580, speed: 148, hit: 174, evasion: 58, critical: 78, criticalDamage: 1.75, qiRecovery: 88, waterBoost: 82, metalBoost: 48, waterResist: 54, fireResist: -20, earthResist: -36 },
    hp: 4600,
    qi: 2150,
    moves: [
      { id: "蚀魂魔音", name: "蚀魂魔音", element: "水", weight: 4, qiCost: 75, cooldown: 2, charge: 0, segments: [{ type: "magical", multiplier: 1.0 }, { type: "magical", multiplier: 1.0 }], selfEffects: [], enemyEffects: [{ type: "interrupt", chance: 0.7 }] },
      { id: "虚影折跃", name: "虚影折跃", weight: 2, qiCost: 55, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "buff", buff: { id: "天魔虚影", name: "天魔虚影", modifiers: [{ stat: "evasion", kind: "flat", value: 30 }, { stat: "critical", kind: "flat", value: 25 }], duration: 3, reapply: "refresh", maxStacks: 1 } }], enemyEffects: [] },
    ],
  },
  "太虚赤雷凶兽": {
    id: "enemy",
    name: "太虚赤雷凶兽",
    element: "火",
    stats: { ...BASE_BATTLE_STATS, maxHp: 9600, maxQi: 4300, physicalAttack: 1320, magicalAttack: 1620, physicalDefense: 980, magicalDefense: 1120, speed: 165, hit: 204, evasion: 84, critical: 115, criticalDamage: 1.85, qiRecovery: 145, fireBoost: 108, metalBoost: 86, fireResist: 76, metalResist: 60, woodResist: -18, waterResist: -42 },
    hp: 9600,
    qi: 4300,
    moves: [
      { id: "太虚雷咆", name: "太虚雷咆", element: "火", weight: 4, qiCost: 120, cooldown: 2, charge: 0, segments: [{ type: "magical", multiplier: 1.15 }, { type: "magical", multiplier: 1.15 }], selfEffects: [], enemyEffects: [] },
      { id: "兽王崩岳", name: "兽王崩岳", element: "土", weight: 3, qiCost: 100, cooldown: 2, charge: 1, segments: [{ type: "physical", multiplier: 2.35 }], selfEffects: [], enemyEffects: [{ type: "interrupt", chance: 0.85 }] },
    ],
  },
  "魔渊真君投影": {
    id: "enemy",
    name: "魔渊真君投影",
    element: "火",
    stats: { ...BASE_BATTLE_STATS, maxHp: 17200, maxQi: 7800, physicalAttack: 2280, magicalAttack: 2920, physicalDefense: 1720, magicalDefense: 1980, speed: 184, hit: 242, evasion: 118, critical: 165, criticalDamage: 2.0, qiRecovery: 215, woodBoost: 82, fireBoost: 132, earthBoost: 88, metalBoost: 96, waterBoost: 110, woodResist: -28, fireResist: 80, earthResist: 58, metalResist: 64, waterResist: 72 },
    hp: 17200,
    qi: 7800,
    moves: [
      { id: "魔渊灭世掌", name: "魔渊灭世掌", element: "火", weight: 4, qiCost: 180, cooldown: 2, charge: 0, segments: [{ type: "physical", multiplier: 1.3 }, { type: "magical", multiplier: 1.3 }], selfEffects: [], enemyEffects: [] },
      { id: "九幽魔障", name: "九幽魔障", weight: 2, qiCost: 140, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "shield", source: { id: "九幽魔障", category: "active", amount: 1800, maxHpRatio: 0.14, cooldownActions: 0, cooldownSeasons: 1 } }], enemyEffects: [] },
      { id: "天魔断脉", name: "天魔断脉", element: "水", weight: 2, qiCost: 160, cooldown: 3, charge: 0, segments: [{ type: "magical", multiplier: 1.6 }], selfEffects: [], enemyEffects: [{ type: "interrupt", chance: 1 }] },
    ],
  },
}

/** 4 阶大境界「雷劫化形」敌人模板：均携带对手每次行动触发固定金属性伤害的被动技能。 */
export const TRIBULATION_ENEMIES: Readonly<Record<string, FighterInput>> = {
  "炼气雷劫化形": {
    id: "enemy",
    name: "炼气雷劫化形",
    element: "金",
    stats: { ...BASE_BATTLE_STATS, maxHp: 62, maxQi: 24, physicalAttack: 7, magicalAttack: 8, physicalDefense: 4, magicalDefense: 4, speed: 92, hit: 85, qiRecovery: 3, metalBoost: 14, metalResist: 20, woodResist: 12, fireResist: -14 },
    hp: 62,
    qi: 24,
    passives: [
      { id: "初劫金芒", name: "初劫金芒", trigger: "on_opponent_action", element: "金", fixedDamage: 2 },
    ],
    moves: [
      { id: "引气雷弧", name: "引气雷弧", element: "金", weight: 3, qiCost: 8, cooldown: 2, charge: 0, segments: [{ type: "magical", multiplier: 1.2 }], selfEffects: [], enemyEffects: [] },
    ],
  },
  "筑基雷劫化形": {
    id: "enemy",
    name: "筑基雷劫化形",
    element: "金",
    stats: { ...BASE_BATTLE_STATS, maxHp: 290, maxQi: 140, physicalAttack: 40, magicalAttack: 52, physicalDefense: 30, magicalDefense: 34, speed: 98, hit: 98, evasion: 4, critical: 8, qiRecovery: 10, metalBoost: 36, metalResist: 38, woodResist: 22, fireResist: -22 },
    hp: 290,
    qi: 140,
    passives: [
      { id: "庚金天罚", name: "庚金天罚", trigger: "on_opponent_action", element: "金", fixedDamage: 12 },
    ],
    moves: [
      { id: "玄雷裂空", name: "玄雷裂空", element: "金", weight: 4, qiCost: 20, cooldown: 1, charge: 0, segments: [{ type: "magical", multiplier: 1.35 }], selfEffects: [], enemyEffects: [] },
      { id: "劫云护障", name: "劫云护障", weight: 2, qiCost: 18, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "shield", source: { id: "劫云护障", category: "active", amount: 36, maxHpRatio: 0.08, cooldownActions: 0, cooldownSeasons: 1 } }], enemyEffects: [] },
    ],
  },
  "金丹雷劫化形": {
    id: "enemy",
    name: "金丹雷劫化形",
    element: "金",
    stats: { ...BASE_BATTLE_STATS, maxHp: 1180, maxQi: 560, physicalAttack: 165, magicalAttack: 215, physicalDefense: 120, magicalDefense: 140, speed: 116, hit: 124, evasion: 14, critical: 22, qiRecovery: 28, metalBoost: 66, metalResist: 62, woodResist: 34, fireResist: -32 },
    hp: 1180,
    qi: 560,
    passives: [
      { id: "紫霄金劫", name: "紫霄金劫", trigger: "on_opponent_action", element: "金", fixedDamage: 48 },
    ],
    moves: [
      { id: "九天金雷", name: "九天金雷", element: "金", weight: 4, qiCost: 55, cooldown: 1, charge: 0, segments: [{ type: "magical", multiplier: 0.85 }, { type: "magical", multiplier: 0.85 }], selfEffects: [], enemyEffects: [] },
      { id: "雷威震慑", name: "雷威震慑", element: "金", weight: 3, qiCost: 45, cooldown: 2, charge: 0, segments: [{ type: "physical", multiplier: 1.35 }], selfEffects: [], enemyEffects: [{ type: "interrupt", chance: 0.7 }] },
      { id: "劫雷金甲", name: "劫雷金甲", weight: 2, qiCost: 50, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "shield", source: { id: "劫雷金甲", category: "active", amount: 140, maxHpRatio: 0.08, cooldownActions: 0, cooldownSeasons: 1 } }], enemyEffects: [] },
    ],
  },
  "元婴雷劫化形": {
    id: "enemy",
    name: "元婴雷劫化形",
    element: "金",
    stats: { ...BASE_BATTLE_STATS, maxHp: 4400, maxQi: 2000, physicalAttack: 540, magicalAttack: 710, physicalDefense: 410, magicalDefense: 470, speed: 144, hit: 168, evasion: 42, critical: 56, criticalDamage: 1.7, qiRecovery: 72, metalBoost: 115, metalResist: 88, woodResist: 48, fireResist: -42 },
    hp: 4400,
    qi: 2000,
    passives: [
      { id: "九霄太白神雷", name: "九霄太白神雷", trigger: "on_opponent_action", element: "金", fixedDamage: 175 },
    ],
    moves: [
      { id: "太白灭世雷", name: "太白灭世雷", element: "金", weight: 4, qiCost: 180, cooldown: 1, charge: 0, segments: [{ type: "physical", multiplier: 0.95 }, { type: "magical", multiplier: 1.15 }], selfEffects: [], enemyEffects: [] },
      { id: "天劫断脉", name: "天劫断脉", element: "金", weight: 3, qiCost: 150, cooldown: 2, charge: 0, segments: [{ type: "magical", multiplier: 1.5 }], selfEffects: [], enemyEffects: [{ type: "interrupt", chance: 0.85 }] },
      { id: "劫源雷域", name: "劫源雷域", weight: 2, qiCost: 160, cooldown: 3, charge: 0, segments: [], selfEffects: [{ type: "shield", source: { id: "劫源雷域", category: "active", amount: 520, maxHpRatio: 0.1, cooldownActions: 0, cooldownSeasons: 1 } }, { type: "buff", buff: { id: "劫雷威压", name: "劫雷威压", modifiers: [{ stat: "magicalAttack", kind: "percent", value: 0.18 }], duration: 3, reapply: "refresh", maxStacks: 1 } }], enemyEffects: [] },
    ],
  },
}

/** 目标大境界 → 对应雷劫化形敌人 ID。 */
export const TRIBULATION_ENEMY_BY_TARGET_STAGE: Readonly<Record<string, string>> = {
  "炼气": "炼气雷劫化形",
  "筑基": "筑基雷劫化形",
  "金丹": "金丹雷劫化形",
  "元婴": "元婴雷劫化形",
}

export const REPORT_PLAYBACK = {
  delayMilliseconds: 25,
  autoCloseMilliseconds: 15_000,
} as const
