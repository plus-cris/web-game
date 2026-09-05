/** 命令只注册一个 Owner Handler；业务拒绝通过结果或拒绝事件表达。 */
export interface CommandHandler<TPayload, TResult> {
  (payload: TPayload): TResult
}
