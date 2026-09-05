import type { Query } from "../contracts/index.ts"
import type { RuntimeStatus } from "./StateSchema.ts"

export interface RuntimeQueries<TSnapshot> {
  /** 返回与 Owner 状态隔离的只读数据副本。 */
  query<TType extends string, TPayload, TResult>(query: Query<TType, TPayload, TResult>): TResult
  getSnapshot(): TSnapshot
  getStatus(): RuntimeStatus
}
