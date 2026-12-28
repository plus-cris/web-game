import type { BuffDefinition, ShieldSource, StatModifier } from "../battle/index.ts"
import type { Element } from "../character/index.ts"

/**
 * Techniques 的内容契约（v0.15）。
 *
 * 功法定义（静态内容，data 表约束取值域）与功法持有状态
 * （GameState.player.acquired.techniques，随事件结算改变）分离：
 * 状态只存 ID，名称 / 五行 / 品级 / BPS 加成一律查注入的功法表——
 * 数据表调参后存档不失配。依赖方向与 CharacterProfile 相同：
 * 数据表与消费者经模块公开出口访问本契约，禁止第二套定义。
 *
 * 全部为纯数据：可 JSON 序列化、structured-clone friendly、无函数。
 * 领域值直接使用中文（v0.8 起的 ID 命名约定）——功法 ID 即中文全名。
 */

/** 功法 ID：数据驱动字符串，生产内容直接用中文全名（如 "青木引气诀"） */
export type TechniqueId = string

/** 功法品级：采用「天地玄黄凡」五级体系；心法与境界无关，任何境界均可学习并主修。 */
export type TechniqueGrade = "凡" | "黄" | "玄" | "地" | "天"

/** TechniqueGrade 的全量常量表：校验与展示的唯一迭代源 */
export const TECHNIQUE_GRADES = ["凡", "黄", "玄", "地", "天"] as const satisfies readonly TechniqueGrade[]

/**
 * 功法静态定义（内容表行）：grade 本版仅作分类展示，不参与倍率结算。
 * BPS 口径与修炼效率一致：整数，10000 = ×1。
 */
export interface TechniqueDefinition {
  readonly id: TechniqueId
  readonly name: string
  readonly grade: TechniqueGrade
  readonly element: Element
  /** 五行特化方向与流派标签（展示用） */
  readonly specialty?: string
  /** 心法剧情与机制简介（展示用） */
  readonly description?: string
  /** 修炼速度加成（BPS）：经 otherSpeedBonusBps 通道进入倍率并受上限截断 */
  readonly cultivationSpeedBonusBps: number
  /** 功法自带的修炼速度上限（BPS）：亲和 / 世界加成在此基础上叠算 */
  readonly artCapacity?: number
  readonly battleModifiers?: readonly StatModifier[]
  readonly passiveShields?: readonly ShieldSource[]
  readonly activeSkill?: { readonly durationTicks: number; readonly cooldownTicks: number; readonly buff: BuffDefinition }
  readonly baseSpeedCapBps: number
}

/** 主灵根 → 初始功法映射表形状：五行完备性由 satisfies 锁定 */
export type MainRootTechniqueMap = Readonly<Record<Element, TechniqueId>>

/**
 * 功法内容表（运行时注入形状）：功法定义 + 主灵根映射。
 * 两部分绑定注入——校验函数需要交叉验证映射引用与五行一致性。
 */
export interface TechniqueTableConfig {
  readonly techniques: readonly TechniqueDefinition[]
  readonly mainRootTechniqueByElement: MainRootTechniqueMap
}

