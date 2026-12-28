/** 世界持久状态的唯一 Owner：World；只保存两个 ID，修炼加成由 Cultivation 派生。 */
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
export const QI_CONCENTRATION_IDS = Object.freeze([
  "灵气枯竭",
  "灵气稀薄",
  "灵气平常",
  "灵气浓郁",
  "灵气极盛",
] as const satisfies readonly QiConcentrationId[])

/** WorldBackgroundId 的全量常量表 */
export const WORLD_BACKGROUND_IDS = Object.freeze([
  "传承断绝",
  "散修为主",
  "百宗并立",
  "道法昌盛",
  "黄金大世",
] as const satisfies readonly WorldBackgroundId[])

/**
 * 一局游戏的世界事实：只持久化两个 ID，由 ID 反查数据表得到的
 * 加成属于派生值——不随状态存储，避免数据表调参后存档失配。
 */
export interface WorldState {
  readonly qiConcentrationId: QiConcentrationId
  readonly backgroundId: WorldBackgroundId
}

/** 接受运行期存档，校验成功后复制并冻结；失败不影响 Owner 原状态。 */
export function createWorldState(state: unknown): WorldState {
  if (state === null || typeof state !== "object" || Array.isArray(state)
    || !("qiConcentrationId" in state) || !("backgroundId" in state)) {
    throw new RangeError("世界存档必须包含灵气浓度与世界背景 ID")
  }
  const qiConcentrationId = QI_CONCENTRATION_IDS.find(id => id === state.qiConcentrationId)
  const backgroundId = WORLD_BACKGROUND_IDS.find(id => id === state.backgroundId)
  if (qiConcentrationId === undefined || backgroundId === undefined) {
    throw new RangeError("世界存档含未知灵气浓度或世界背景 ID")
  }
  return Object.freeze({ qiConcentrationId, backgroundId })
}
