import type { RandomSource } from "../rng/index.ts"
import { weightedPick } from "../rng/index.ts"
import { WORLD_CONFIG } from "../../data/module/world/index.ts"
import {
  QI_CONCENTRATION_IDS,
  WORLD_BACKGROUND_IDS,
} from "./StateSchema.ts"
import type {
  QiConcentrationId,
  WorldBackgroundId,
  WorldState,
} from "./StateSchema.ts"
import type { WorldTablesConfig } from "./Config.ts"
import { createWorldState } from "./StateSchema.ts"
import { validateWorldTables } from "./validateWorldTables.ts"

/**
 * 从单张表加权抽取一个 ID。weightedPick 对 weight <= 0 的项不参与候选，
 * 因此「全表零权重」与「空表」同样返回 null——validate 已保证至少一个
 * 正权重候选，null 只可能是两处契约不一致，显式抛错而非静默吞掉。
 */
function pickTableId<TId extends string>(
  label: string,
  table: Record<TId, { weight: number }>,
  ids: readonly TId[],
  rng: RandomSource,
): TId {
  const entries = ids.map((id) => ({ id, weight: table[id].weight }))
  const picked = weightedPick(entries, (entry) => entry.weight, rng)
  if (picked === null) {
    throw new RangeError(`${label}表无正权重候选，与 validateWorldTables 契约不一致`)
  }
  return picked.id
}

/**
 * 世界生成（v0.13）：灵气浓度、世界背景两个维度独立抽取。
 *
 * 随机流契约：固定顺序——先灵气浓度、后世界背景，各恰好一次
 * rng.next()（经 weightedPick），总计恰好两次；两维度互不构成
 * 条件依赖（第二次抽取不读第一次结果）。generateGameSetup
 * 在投胎与寿元结算之后调用本函数，「同 seed ⇒ 同世界」由调用顺序保证。
 */
export function generateWorld(
  rng: RandomSource,
  tables: WorldTablesConfig = WORLD_CONFIG,
): WorldState {
  const errors = validateWorldTables(tables)
  if (errors.length > 0) {
    throw new RangeError(`世界参数配置非法：${errors.join("；")}`)
  }

  const qiConcentrationId: QiConcentrationId = pickTableId(
    "灵气浓度",
    tables.qiConcentration,
    QI_CONCENTRATION_IDS,
    rng,
  )
  const backgroundId: WorldBackgroundId = pickTableId(
    "世界背景",
    tables.background,
    WORLD_BACKGROUND_IDS,
    rng,
  )
  return createWorldState({ qiConcentrationId, backgroundId })
}
