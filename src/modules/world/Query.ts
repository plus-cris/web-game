import { WORLD_CONFIG } from "../../data/module/world/index.ts"
import type { WorldTablesConfig } from "./Config.ts"
import { defineQuery } from "../../core/index.ts"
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

/** 默认世界参数只读查询；返回的数据在定义处深冻结。 */
export function queryWorldTables(): WorldTablesConfig { return WORLD_CONFIG }
