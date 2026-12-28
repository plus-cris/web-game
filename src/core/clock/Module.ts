import type { CoreBus } from "../bus/index.ts"
import { emitEvent, commandRejected, EngineReentrancyError } from "../contracts/index.ts"
import { advanceTicksCommand } from "./Command.ts"
import type { AdvanceTicksPayload, AdvanceTicksResult } from "./Command.ts"
import { timeAdvanced, seasonAdvanced, tickCompleted, tickInterrupted, tickStarted } from "./Events.ts"
import { calendarFromTicks, elapsedSeasons } from "./Calendar.ts"
import { currentYearQuery, currentTimeQuery } from "./Query.ts"
import type { ClockState } from "./StateSchema.ts"
import { createClockState } from "./StateSchema.ts"

/**
 * Clock Module（Core 生命周期 Owner）。
 *
 * 职责边界：
 * - 唯一拥有并推进 ClockState（ticks）；
 * - 驱动 Tick 生命周期消息（started / completed / interrupted）；
 * - 跨年发布 time.advanced，跨季发布 time.season_advanced，由订阅的 Module 自行
 *   落地各自的 State（Character 的 age、LifeEvents 的季度结算）；
 * - 中断判断经注入谓词（组合层把「终局」游戏规则查询包装注入），
 *   本模块不识别任何具体游戏消息；
 * - 不含游戏数值、不消费 RNG、不修改其他 Module 的 State。
 *
 * 中断语义：谓词在「本 Tick 全部消息处理完毕」之后求值——终局
 * 事实（如角色死亡）发生在本 Tick 内的消息处理中，中断的是
 * 「剩余 Tick」。
 */
export interface ClockModuleOptions {
  /**
   * 命令门控：返回非 null 时整个推进命令被拒绝（终局封锁语义——
   * 优先于 amount 自身校验，与旧引擎「终局封锁优先于一切命令
   * 自身校验」口径一致）。由 Composition Root 注入（通常包装
   * life 模块的终局查询）。
   */
  readonly blocked?: () => AdvanceBlockReason | null
  /**
   * 中断谓词：返回 true 时停止剩余 Tick。
   * 由 Composition Root 注入（通常包装 life 模块的终局查询）。
   */
  readonly interrupted?: () => boolean
  /** 拒绝事件的命令载体还原（把总线命令透传为外部命令形状） */
  readonly commandCarrier?: (payload: AdvanceTicksPayload) => unknown
}

/** 推进命令被门控拒绝的描述（稳定错误码 + 人类可读原因） */
export interface AdvanceBlockReason {
  readonly code: string
  readonly reason: string
}

export class ClockModule {
  private state: ClockState
  private advancing = false
  private readonly blocked: () => AdvanceBlockReason | null
  private readonly interrupted: () => boolean
  private readonly commandCarrier: (payload: AdvanceTicksPayload) => unknown

  constructor(options: ClockModuleOptions = {}) {
    this.state = createClockState()
    this.blocked = options.blocked ?? (() => null)
    this.interrupted = options.interrupted ?? (() => false)
    this.commandCarrier = options.commandCarrier ?? ((payload) => payload)
  }

  /** 用既有状态恢复（存档回填） */
  restore(state: ClockState): void {
    if (this.advancing) throw new EngineReentrancyError()
    if (!Number.isSafeInteger(state.ticks) || state.ticks < 0) {
      throw new RangeError("时钟存档的 ticks 必须是非负安全整数")
    }
    this.state = Object.freeze({ ticks: state.ticks })
  }

  /** 只读导出当前 slice（快照组合用；返回冻结副本语义的引用） */
  getState(): ClockState {
    return this.state
  }

  register(bus: CoreBus): void {
    bus.registerCommand(advanceTicksCommand, (payload) => this.advance(bus, payload))
    bus.registerQuery(currentYearQuery, () => ({ year: calendarFromTicks(this.state.ticks).year }))
    bus.registerQuery(currentTimeQuery, () => calendarFromTicks(this.state.ticks))
  }

  private advance(bus: CoreBus, payload: AdvanceTicksPayload): AdvanceTicksResult {
    if (this.advancing || bus.isDraining()) throw new EngineReentrancyError()
    this.advancing = true
    try {
      return this.advanceSequentially(bus, payload)
    } finally {
      this.advancing = false
    }
  }

  private advanceSequentially(bus: CoreBus, payload: AdvanceTicksPayload): AdvanceTicksResult {
    // 终局封锁优先于 amount 自身校验（与旧引擎同口径）
    const block = this.blocked()
    if (block !== null) {
      bus.publishEvent(
        emitEvent(commandRejected, {
          command: this.commandCarrier(payload),
          reason: block.reason,
          code: block.code,
        }),
      )
      return { executedTicks: 0, interrupted: false }
    }

    const { amount } = payload
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      bus.publishEvent(
        emitEvent(commandRejected, {
          command: this.commandCarrier(payload),
          reason: `time.advance 的 amount 必须为正整数，收到 ${amount}`,
        }),
      )
      return { executedTicks: 0, interrupted: false }
    }

    if (!Number.isSafeInteger(this.state.ticks + amount)) {
      bus.publishEvent(emitEvent(commandRejected, {
        command: this.commandCarrier(payload),
        reason: "时间推进超出安全整数范围",
      }))
      return { executedTicks: 0, interrupted: false }
    }

    for (let tickIndex = 0; tickIndex < amount; tickIndex++) {
      bus.publishEvent(emitEvent(tickStarted, { tickIndex }))

      // 先落地累计 Tick；跨年先增长年龄，再结算本季事件（含寿尽判断）。
      const from = calendarFromTicks(this.state.ticks).year
      const fromSeason = elapsedSeasons(this.state.ticks)
      this.state = Object.freeze({ ticks: this.state.ticks + 1 })
      const to = calendarFromTicks(this.state.ticks).year
      if (to !== from) bus.publishEvent(emitEvent(timeAdvanced, { from, to }))
      const toSeason = elapsedSeasons(this.state.ticks)
      if (toSeason !== fromSeason) bus.publishEvent(emitEvent(seasonAdvanced, { from: fromSeason, to: toSeason }))

      if (this.interrupted()) {
        bus.publishEvent(
          emitEvent(tickInterrupted, { tickIndex, executedTicks: tickIndex + 1, remainingTicks: amount - tickIndex - 1 }),
        )
        return { executedTicks: tickIndex + 1, interrupted: true }
      }
      bus.publishEvent(emitEvent(tickCompleted, { tickIndex }))
      // completed 的订阅者也可能触发中断，必须在下一 Tick 开始前检查。
      if (this.interrupted()) {
        bus.publishEvent(
          emitEvent(tickInterrupted, { tickIndex, executedTicks: tickIndex + 1, remainingTicks: amount - tickIndex - 1 }),
        )
        return { executedTicks: tickIndex + 1, interrupted: true }
      }
    }

    return { executedTicks: amount, interrupted: false }
  }
}
