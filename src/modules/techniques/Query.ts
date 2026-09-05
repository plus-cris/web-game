import { defineQuery } from "../../core/contracts/query.ts"
import type { TechniqueState } from "./StateSchema.ts"

/**
 * Techniques Module 只读查询。
 *
 * - state：完整持有状态（knownTechniqueIds / activeTechniqueId）——
 *   条件判定（technique.active / technique.none）与倍率结算
 *   （查表取加成）从这里读取，不得缓存副本。
 *
 * Query 不修改 State、不消费 RNG、不产生 Event。
 */
export const techniquesStateQuery = defineQuery<
  "techniques.state",
  void,
  TechniqueState
>("techniques.state")
