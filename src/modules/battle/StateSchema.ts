/** Battle 只保存已结算战报与播放位置；战斗参与者是本场临时状态。 */
export type DamageType = "physical" | "magical"
export type BattleElement = "金" | "木" | "水" | "火" | "土"
/** 战斗被动技能（兼容雷劫化形 on_opponent_action 与试炼塔首领 on_self_action 机制）。 */
export type BattlePassive =
  | {
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly trigger: "on_opponent_action"
      readonly element: BattleElement
      readonly fixedDamage: number
      /** 若为 true，伤害乘 computeElementalMultiplier(passiveOwnerStats, targetStats, element, config)，允许玩家堆叠对应属抗反制首领领域。 */
      readonly scaleWithTargetResist?: boolean
      /** 若承受者当前无护盾（shieldBase <= 0），伤害乘该倍率（> 0），奖励护盾流构筑。 */
      readonly unshieldedMultiplier?: number
    }
  | {
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly trigger: "on_self_action"
      /** 每隔多少次自身行动触发一次（正整数，默认 1）。 */
      readonly everyActions?: number
      /** 仅当自身当前气血 <= maxHp * hpBelowRatio 时可触发（(0, 1]，如 0.5 半血二阶段觉醒）。 */
      readonly hpBelowRatio?: number
      /** 本场战斗最多触发次数（正整数，如 1 表示单次二阶段涅槃）。 */
      readonly maxTriggers?: number
      /** 触发时赋予自身的增益（走 applyBuff，零 RNG）。 */
      readonly selfBuff?: BuffDefinition
      /** 触发时展开的护盾（走 addShields，零 RNG）。 */
      readonly selfShield?: ShieldSource
      /** 触发时回复自身最大气血比例（(0, 1]，记录 resource 事实 reason="被动回春"，零 RNG）。 */
      readonly selfHealRatio?: number
    }
/** 7 类常规兵器（对应 35 门无属性兵器武技，每类各 5 门）。 */
export const CONVENTIONAL_WEAPON_TYPES = ["剑", "刀", "枪", "锤", "鞭", "鼎", "印"] as const
export type ConventionalWeaponType = (typeof CONVENTIONAL_WEAPON_TYPES)[number]
/** 全部 8 类武器（含法术与属强特化的「异质」类型，如异火、玄水、灵木、煞金、息壤）。 */
export const WEAPON_TYPES = [...CONVENTIONAL_WEAPON_TYPES, "异质"] as const
export type WeaponType = (typeof WEAPON_TYPES)[number]
/** 武技双分类：无属性兵器武技（随主修心法化五行）/ 有属性心法武技（固定五行）。 */
export type MartialArtKind = "unattributed" | "attributed"
export interface BattleStats {
  maxHp: number; maxQi: number
  physicalAttack: number; magicalAttack: number
  physicalDefense: number; magicalDefense: number
  physicalPenetration: number; magicalPenetration: number
  speed: number; hit: number; evasion: number; critical: number; criticalDamage: number
  qiRecovery: number; qiRecoveryFlat: number; qiRecoveryEfficiency: number; qiRecoveryPercent: number
  shieldPower: number; cultivationSpeed: number
  /** 五行属性强化（仿 DNF 属强，允许为负） */
  woodBoost: number; fireBoost: number; earthBoost: number; metalBoost: number; waterBoost: number
  /** 五行属性抗性（仿 DNF 属抗，允许为负） */
  woodResist: number; fireResist: number; earthResist: number; metalResist: number; waterResist: number
}
export type StatName = keyof BattleStats
export interface StatModifier { readonly stat: StatName; readonly kind: "flat" | "percent"; readonly value: number }
export interface BuffDefinition {
  readonly id: string; readonly name: string
  readonly modifiers: readonly StatModifier[]
  readonly duration: number
  readonly reapply: "refresh" | "stack" | "ignore"
  readonly maxStacks: number
}
export interface ActiveBuff {
  definition: BuffDefinition; stacks: number; remaining: number
  /** 获得时承受者已开始的行动编号；当次行动结束不扣。 */
  appliedAtAction: number
  world?: boolean
}
export interface ShieldSource {
  readonly id: string; readonly category: "active" | "technique" | "talent" | "equipment"
  readonly amount: number; readonly maxHpRatio?: number
  readonly cooldownActions: number; readonly cooldownSeasons: number
  readonly worldRecoveryByRealm?: Readonly<Record<string, number>>
  /** 新盾默认下次自身行动开始清空；开场默认第二次。 */
  readonly retainActions?: number
}
export type SelfEffect =
  | { readonly type: "buff"; readonly buff: BuffDefinition }
  | { readonly type: "heal"; readonly flat: number; readonly maxHpRatio: number }
  | { readonly type: "shield"; readonly source: ShieldSource }
export type EnemyEffect =
  | { readonly type: "buff"; readonly chance: number; readonly buff: BuffDefinition }
  | { readonly type: "interrupt"; readonly chance: number }
export interface BattleMove {
  readonly id: string; readonly name: string; readonly weight: number
  readonly qiCost: number; readonly cooldown: number; readonly charge: number
  /** 武技双分类：unattributed 为无属性兵器武技（须持对应兵器），attributed 为有属性心法武技（须主修对应五行心法）。 */
  readonly artKind?: MartialArtKind
  /** 武技所需兵器类型（仅无属性兵器武技使用；省略表示无兵器限制）。 */
  readonly weaponType?: WeaponType
  /** 武技固定五行属性（仅有属性心法武技使用；无属性武技伤害属性跟随主修心法）。 */
  readonly element?: BattleElement
  readonly styleTag?: string
  readonly description?: string
  readonly segments: readonly { readonly type: DamageType; readonly multiplier: number }[]
  readonly selfEffects: readonly SelfEffect[]; readonly enemyEffects: readonly EnemyEffect[]
}
export interface FighterInput {
  readonly id: string; readonly name: string; readonly stats: BattleStats
  readonly hp: number; readonly qi: number
  /** 参战者主修五行属性（无属性武技与普攻的伤害属性自动跟随此属性）。 */
  readonly element?: BattleElement
  readonly modifiers?: readonly StatModifier[]
  readonly buffs?: readonly ActiveBuff[]
  readonly moves: readonly BattleMove[]
  readonly shields?: readonly ShieldSource[]
  readonly passives?: readonly BattlePassive[]
}
export interface BattleConfig {
  readonly actionLimit: number; readonly distance: number
  readonly defenseK: number; readonly hitK: number; readonly criticalK: number
  /** DNF 式属强缩放常数（默认 220，即每 +22 净属强增伤 +10%）。 */
  readonly elementK?: number
  /** 高属抗时的最低伤害倍率保底（默认 0.1，防负伤害与 0 伤害死锁）。 */
  readonly elementMinMultiplier?: number
}
export type BattleOutcome = "victory" | "defeat" | "draw"
export interface ResourceSnapshot { readonly hp: number; readonly qi: number; readonly shield: number }
export type BattleFact =
  | { readonly type: "action"; readonly actor: string; readonly number: number; readonly time: number; readonly distance: number }
  | { readonly type: "move"; readonly actor: string; readonly target: string; readonly move: string; readonly phase: "prepare" | "wait" | "release" }
  | { readonly type: "hit"; readonly actor: string; readonly target: string; readonly hit: boolean; readonly critical: boolean }
  | { readonly type: "buff"; readonly actor: string; readonly target: string; readonly buff: string; readonly stacks: number; readonly change: "apply" | "expire" }
  | { readonly type: "interrupt"; readonly actor: string; readonly target: string; readonly cancelled: boolean }
  | { readonly type: "resource"; readonly actor: string; readonly reason: string; readonly before: ResourceSnapshot; readonly after: ResourceSnapshot }
  | { readonly type: "shield"; readonly actor: string; readonly sources: readonly string[]; readonly baseAdded: number; readonly actual: number; readonly expiresAtAction: number }
  | { readonly type: "damage"; readonly actor: string; readonly target: string; readonly segment: number; readonly damageType: DamageType; readonly element?: BattleElement; readonly damage: number; readonly absorbed: number; readonly hpLost: number; readonly overkill: number; readonly after: ResourceSnapshot }
  | { readonly type: "passive_damage"; readonly actor: string; readonly target: string; readonly passive: string; readonly element: BattleElement; readonly damage: number; readonly absorbed: number; readonly hpLost: number; readonly overkill: number; readonly after: ResourceSnapshot }
  | { readonly type: "death"; readonly actor: string }
export interface FighterTurnBuffSnapshot {
  readonly id: string
  readonly name: string
  readonly stacks: number
  readonly remaining: number
  readonly world?: boolean
  readonly modifiers: readonly StatModifier[]
}
export interface FighterTurnState {
  readonly id: string
  readonly name: string
  readonly hp: number
  readonly qi: number
  readonly shield: number
  readonly distance: number
  readonly stats: BattleStats
  readonly buffs: readonly FighterTurnBuffSnapshot[]
  readonly passives?: readonly BattlePassive[]
}
export interface BattleTurnSnapshot {
  /** 0 = 开场初始态（含开场被动护盾与常驻/世界 Buff）；1..N = 第 k 回合（行动）结束后的双方实时战斗面板 */
  readonly turn: number
  readonly factStartIndex: number
  readonly factEndIndex: number
  readonly actorId: string | null
  readonly time: number
  readonly distanceMax: number
  readonly player: FighterTurnState
  readonly enemy: FighterTurnState
}
export interface BattleReport {
  readonly participants: Readonly<Record<string, string>>
  readonly outcome: BattleOutcome; readonly actions: number; readonly elapsed: number
  readonly player: ResourceSnapshot; readonly enemy: ResourceSnapshot
  readonly facts: readonly BattleFact[]
  readonly snapshots?: readonly BattleTurnSnapshot[]
}
export interface BattleState { readonly report: BattleReport | null; readonly visible: number }
export const emptyBattleState = (): BattleState => ({ report: null, visible: 0 })
