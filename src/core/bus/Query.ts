/** Query Handler 可组合其他查询，不得写状态、消费 RNG 或产生事件。 */
export interface QueryHandler<TPayload, TResult> {
  (payload: TPayload): TResult
}
