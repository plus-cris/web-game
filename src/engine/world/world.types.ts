/**
 * 世界领域的引擎类型（v0.13）。
 *
 * 世界事实（灵气浓度 / 世界背景）属于一局游戏（GameState 根级 world），
 * 不属于角色先天命格：投胎链一次抽取、终身不变、随存档序列化。
 * 依赖方向与 CharacterProfile 相同——systems 生成它们、data 表约束
 * 取值域与数值、simulator 统计它们，一律指向本文件，禁止第二套定义。
 *
 * 全部为纯数据：可 JSON 序列化、structured-clone friendly、无函数。
 * 领域值直接使用中文（v0.8 起的 ID 命名约定）。
 */

/** 灵气浓度 ID：本局天地灵气的丰沛程度 */
export type QiConcentrationId =
  | "灵气枯竭"
  | "灵气稀薄"
  | "灵气平常"
  | "灵气浓郁"
  | "灵气极盛"

/** 世界背景 ID：本界修行文明的兴衰格局 */
export type WorldBackgroundId =
  | "传承断绝"
  | "散修为主"
  | "百宗并立"
  | "道法昌盛"
  | "黄金大世"

/** QiConcentrationId 的全量常量表：初始化、校验与统计的唯一迭代源 */
export const QI_CONCENTRATION_IDS = [
  "灵气枯竭",
  "灵气稀薄",
  "灵气平常",
  "灵气浓郁",
  "灵气极盛",
] as const satisfies readonly QiConcentrationId[]

/** WorldBackgroundId 的全量常量表 */
export const WORLD_BACKGROUND_IDS = [
  "传承断绝",
  "散修为主",
  "百宗并立",
  "道法昌盛",
  "黄金大世",
] as const satisfies readonly WorldBackgroundId[]

/**
 * 单项世界参数：weight 供投胎加权抽取，两项 BPS 加成供修炼效率结算。
 * 数值口径：整数 BPS，10000 BPS = 100%。
 */
export interface WorldParameterDefinition {
  /** 加权抽取权重（正有限数；0 表示该档不在本表出现） */
  weight: number
  /** 功法修炼速度加成（BPS） */
  speedBonusBps: number
  /** 功法修炼速度上限加成（BPS） */
  speedCapBonusBps: number
}

export type QiConcentrationTable = Record<QiConcentrationId, WorldParameterDefinition>

export type WorldBackgroundTable = Record<WorldBackgroundId, WorldParameterDefinition>

/** 世界参数内容表形状：两张维度表独立配置、互不嵌套 */
export interface WorldTablesConfig {
  qiConcentration: QiConcentrationTable
  background: WorldBackgroundTable
}

/**
 * 一局游戏的世界事实：只持久化两个 ID，由 ID 反查数据表得到的
 * 加成属于派生值——不随状态存储，避免数据表调参后存档失配。
 */
export interface WorldState {
  readonly qiConcentrationId: QiConcentrationId
  readonly backgroundId: WorldBackgroundId
}
