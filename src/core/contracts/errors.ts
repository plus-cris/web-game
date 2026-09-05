/**
 * CoreBus 错误类型（核心层通用基础设施）。
 *
 * 总线对结构性错误（无 handler / 重复注册 / 空订阅操作）显式抛错，
 * 对 Handler 自身的业务错误不做任何包装或吞没——原样向上传播，
 * 保证调用方能在确定性调用栈内定位失败点。
 */

export class BusError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "BusError"
  }
}

export class QuerySideEffectError extends BusError {
  constructor() {
    super("Query 执行期间禁止派发命令、发布事件或修改总线注册")
    this.name = "QuerySideEffectError"
  }
}

export class EngineReentrancyError extends BusError {
  constructor() {
    super("引擎正在处理消息，不能重入 Runtime 或时间推进")
    this.name = "EngineReentrancyError"
  }
}

export class MissingCommandHandlerError extends BusError {
  constructor(type: string) {
    super(`命令「${type}」没有注册 Handler`)
    this.name = "MissingCommandHandlerError"
  }
}

export class DuplicateCommandHandlerError extends BusError {
  constructor(type: string) {
    super(`命令「${type}」重复注册 Handler（一个 Command 只允许一个 Owner Handler）`)
    this.name = "DuplicateCommandHandlerError"
  }
}

export class MissingQueryHandlerError extends BusError {
  constructor(type: string) {
    super(`查询「${type}」没有注册 Handler`)
    this.name = "MissingQueryHandlerError"
  }
}

export class DuplicateQueryHandlerError extends BusError {
  constructor(type: string) {
    super(`查询「${type}」重复注册 Handler（一个 Query 只允许一个 Handler）`)
    this.name = "DuplicateQueryHandlerError"
  }
}

export class DuplicateEventSubscriptionError extends BusError {
  constructor(type: string) {
    super(`事件「${type}」重复注册同一订阅函数`)
    this.name = "DuplicateEventSubscriptionError"
  }
}
