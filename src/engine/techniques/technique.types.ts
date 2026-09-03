import type { Element } from "../CharacterProfile.ts"

/**
 * 功法领域的引擎类型（v0.15）。
 *
 * 功法定义（静态内容，data 表约束取值域）与功法持有状态
 * （GameState.player.acquired.techniques，随事件结算改变）分离：
 * 状态只存 ID，名称 / 五行 / 品级 / BPS 加成一律查注入的功法表——
 * 数据表调参后存档不失配。依赖方向与 CharacterProfile 相同：
 * data 表与 systems 指向本文件，禁止第二套定义。
 *
 * 全部为纯数据：可 JSON 序列化、structured-clone friendly、无函数。
 * 领域值直接使用中文（v0.8 起的 ID 命名约定）——功法 ID 即中文全名。
 */

/** 功法 ID：数据驱动字符串，生产内容直接用中文全名（如 "青木引气诀"） */
export type TechniqueId = string

/** 功法品级：v0.15 仅凡品；更高品级随内容迭代在联合中扩展 */
export type TechniqueGrade = "凡品"

/** TechniqueGrade 的全量常量表：校验与展示的唯一迭代源 */
export const TECHNIQUE_GRADES = ["凡品"] as const satisfies readonly TechniqueGrade[]

/**
 * 功法静态定义（内容表行）：grade 本版仅作分类展示，不参与倍率结算。
 * BPS 口径与修炼效率一致：整数，10000 = ×1。
 */
export interface TechniqueDefinition {
  readonly id: TechniqueId
  readonly name: string
  readonly grade: TechniqueGrade
  readonly element: Element
  /** 修炼速度加成（BPS）：经 otherSpeedBonusBps 通道进入倍率并受上限截断 */
  readonly cultivationSpeedBonusBps: number
  /** 功法自带的修炼速度上限（BPS）：亲和 / 世界加成在此基础上叠算 */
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

/**
 * 功法持有状态（v0.15）：只存 ID，不缓存名称 / 品级 / 五行 / 派生倍率。
 * 首次学会自动设为主修（activeTechniqueId）；后续学习只入 known 列表、
 * 不覆盖主修；v0.15 无切换主修命令。knownTechniqueIds 无重复（落地幂等）。
 */
export interface TechniqueState {
  readonly knownTechniqueIds: readonly TechniqueId[]
  readonly activeTechniqueId: TechniqueId | null
}
