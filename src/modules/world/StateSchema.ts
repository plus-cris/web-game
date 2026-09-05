import type {
  QiConcentrationId,
  WorldBackgroundId,
  WorldState,
} from "../../engine/world/world.types.ts"

/**
 * World Module 的持久 State Slice（唯一 Owner：modules/world）。
 *
 * 一局游戏的世界事实：投胎链一次抽取、整局不变、随存档序列化。
 * 只持久化两个 ID——由 ID 反查数据表得到的加成属于派生值
 * （cultivation 结算时查注入表），不随状态存储。
 *
 * 迁移期说明：类型暂从 engine/world/world.types.ts 引用
 * （data/world.ts 同源），切片 5 物理搬移时归位到本模块。
 */
export type { QiConcentrationId, WorldBackgroundId, WorldState }
