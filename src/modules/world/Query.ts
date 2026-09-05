import { defineQuery } from "../../core/contracts/query.ts"
import type { WorldState } from "./StateSchema.ts"

/**
 * World Module 只读查询。
 *
 * world.state：本局世界事实（两个 ID）。cultivation 结算加成时
 * 查本状态 + 注入的数据表；派生加成不持久化、不重复存储。
 *
 * Query 不修改 State、不消费 RNG、不产生 Event。
 */
export const worldStateQuery = defineQuery<"world.state", void, WorldState>("world.state")
