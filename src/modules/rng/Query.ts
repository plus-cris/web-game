import { defineQuery } from "../../core/contracts/query.ts"
import type { RngState } from "./StateSchema.ts"

/**
 * 只读查询：导出当前 RNG 内部状态（存档序列化 / 确定性验证用）。
 * 只读——不推进随机流；取随机数必须走 Command。
 */
export const rngStateQuery = defineQuery<"rng.state", void, RngState>("rng.state")
