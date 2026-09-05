/** 审计信封保留事件类型和载荷，运行时经组合层恢复公开事件形状。 */
export interface QueuedEvent {
  readonly type: string
  readonly payload: unknown
}
