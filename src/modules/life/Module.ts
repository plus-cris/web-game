import { emitEvent } from "../../core/index.ts"
import type { GameModule, ModuleBus } from "../../core/index.ts"
import { LIFE_CONFIG } from "../../data/life.ts"
import { calculateInitialLifespan } from "../../systems/life/calculateInitialLifespan.ts"
import type { LifeConfig } from "../../systems/life/life.types.ts"
import { BusRandomSource } from "../rng/index.ts"
import { lifeDie, lifeInitialize, lifeSettleInitialLifespan } from "./Command.ts"
import { characterDied } from "./Events.ts"
import { lifeEndgameBlockerQuery, lifeStateQuery } from "./Query.ts"
import type { LifeState } from "./StateSchema.ts"
import { createLifeState } from "./StateSchema.ts"

/**
 * Life Module：生命状态的唯一 Owner。
 *
 * 职责边界：
 * - 唯一拥有 LifeState（status / naturalLifespan / lifespanLimit / death）；
 * - settle_initial_lifespan：投胎链寿元结算（恰好 1 次 rng.int，
 *   直接复用旧纯函数 + BusRandomSource 桥接，零漂移）；
 * - initialize：开局一次写入已结算寿元；
 * - die：唯一死亡落地点——整体写入 status/death 并发布 character.died
 *   公开事实（payload 键序与旧事件一致）；已死亡时再调用属编程错误；
 * - 不判定「何时死」——寿命触发规则由 terminal 事件池（life-events）
 *   表达，本模块只接受并落地死亡事实（与旧引擎分工一致）；
 * - 不修改其他模块 State、不重复持久化派生值。
 *
 * 迁移期说明：calculateInitialLifespan 暂从 systems/life/ 引用，
 * 切片 5 物理搬移时归位。
 */
export interface LifeModuleOptions {
  /** 覆盖默认生命内容表（测试注入小寿元参数加速终局） */
  readonly life?: LifeConfig
}

export class LifeModule implements GameModule {
  private state: LifeState | null = null
  private readonly config: LifeConfig

  constructor(options: LifeModuleOptions = {}) {
    this.config = options.life ?? LIFE_CONFIG
  }

  /** 存档恢复：用既有生命状态原样回填 */
  restore(state: LifeState): void {
    this.state = Object.freeze({ ...state, death: state.death === null ? null : Object.freeze({ ...state.death }) })
  }

  /** 只读导出当前 slice（未初始化时为 null） */
  getState(): LifeState | null {
    return this.state
  }

  register(bus: ModuleBus): void {
    bus.registerCommand(lifeSettleInitialLifespan, ({ constitution }) =>
      calculateInitialLifespan(constitution, new BusRandomSource(bus), this.config),
    )
    bus.registerCommand(lifeInitialize, ({ naturalLifespan }) => {
      if (this.state !== null) {
        throw new RangeError("life.initialize 不允许重复初始化")
      }
      this.state = Object.freeze(createLifeState(naturalLifespan))
    })
    bus.registerCommand(lifeDie, (payload) => {
      const current = this.requireState()
      if (current.status === "dead") {
        throw new RangeError("life.die 不允许重复死亡（终局已落地）")
      }
      this.state = Object.freeze({
        ...current,
        status: "dead",
        death: Object.freeze({
          cause: payload.cause,
          age: payload.age,
          atYear: payload.atYear,
        }),
      })
      bus.publishEvent(
        emitEvent(characterDied, {
          characterId: payload.characterId,
          cause: payload.cause,
          age: payload.age,
          atYear: payload.atYear,
        }),
      )
    })
    bus.registerQuery(lifeStateQuery, () => this.requireState())
    bus.registerQuery(lifeEndgameBlockerQuery, () => {
      const state = this.requireState()
      if (state.status !== "dead") return null
      // 文本模板与旧 GameEngine 终局封锁逐字一致
      return {
        code: "GAME_ALREADY_ENDED" as const,
        reason: `角色已于第 ${state.death?.atYear ?? "?"} 年死亡（${state.death?.cause ?? "unknown"}），本局已结束`,
      }
    })
  }

  private requireState(): LifeState {
    if (this.state === null) {
      throw new RangeError("Life 尚未初始化（缺 life.initialize 或 restore）")
    }
    return this.state
  }
}
