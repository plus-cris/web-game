import type { GameState } from "../../engine/GameState.ts"
import type { AdvanceTimeCommand, GameCommand } from "../../engine/GameCommand.ts"
import type { DomainEvent } from "../../engine/DomainEvent.ts"
import { applyEvent } from "./applyEvent.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { executeTimeSystem } from "./TimeSystem.ts"
import { resolveTick } from "./TickResolver.ts"
import { LIFE_EVENT_POOLS } from "../../data/life-events.ts"
import type { LifeEventPoolDefinition } from "../../systems/life-events/LifeEventPoolDefinition.ts"
import { CULTIVATION_CONFIG } from "../../data/cultivation.ts"
import type { CultivationConfig, MajorBreakthroughStrategy } from "../../systems/cultivation/cultivation.types.ts"
import {
  planBreakthrough,
  probabilityMajorBreakthrough,
} from "../../systems/cultivation/BreakthroughSystem.ts"
import { validateCultivationConfig } from "../../systems/cultivation/validateCultivationConfig.ts"
import type { GlobalModifierRuntimeOptions } from "../../systems/cultivation/globalModifiers.ts"
import { validateLifeEventPools } from "../../systems/life-events/validateLifeEventPools.ts"
import { validateTechniqueTable } from "../../systems/techniques/validateTechniqueTable.ts"
import { TECHNIQUE_TABLE } from "../../data/techniques.ts"
import type { ResourcesConfig } from "../../engine/resources/resource.types.ts"
import { RESOURCE_CONFIG } from "../../data/resources.ts"
import { validateResourcesConfig } from "../../engine/resources/validateResourcesConfig.ts"

export interface DispatchResult {
  state: GameState
  events: DomainEvent[]
}

/**
 * 修炼子系统注入项：配置必填，判定策略可选（默认配置成功率判定）。
 * v0.15：modifiers 为全局修为修正的派生选项（含功法表注入），
 * 缺省按正式功法规则从 GameState 派生（无主修 ⇒ 中性 10000 BPS；
 * 有主修 ⇒ 功法五行 + 功法速度上限 + 功法加成）；测试可注入完整快照
 * （如中性 ×1）锁定与倍率无关的行为。
 */
export interface CultivationRuntimeOptions {
  config: CultivationConfig
  strategy?: MajorBreakthroughStrategy
  modifiers?: GlobalModifierRuntimeOptions
}

/**
 * GameEngine 只做 orchestration，不含任何修炼 / 剧情规则。
 *
 * 单年周期（amount 次循环，每轮）：
 *   TimeSystem → TimeAdvanced → applyEvent
 *   → TickResolver 按 order 结算全部 EventPool（sequential resolution）
 *
 * 突破命令：BreakthroughSystem 产出事件 → applyEvent 落地。
 * 达到 exp 阈值不会自动突破，时间系统也不产生修为——突破只由
 * cultivation.breakthrough 命令驱动。
 *
 * RNG 状态的读写只在 dispatch 首尾发生一次：入口从 state.rng 重建
 * RandomSource，出口把消耗后的状态写回新 GameState（AGENTS.md §3b）。
 * 被拒绝的命令零消耗：直接原引用返回旧 state。
 *
 * v0.5 终局：tick 内 character.died 落地后 resolveTick 返回 terminated，
 * 本命令的剩余 tick 立即作废；此后一切推进类命令统一 GAME_ALREADY_ENDED。
 * 引擎不自行判断 age >= lifespan——寿命规则完全由 terminal 事件池表达。
 *
 * v0.9 资源：resources 配置构造时注入并校验（非法即抛），经
 * resolveTick → LifeEventResolver → resolveEffect 决定 resource.change
 * 的上下限截断；initialState 的资源初值则来自 createInitialState 的配置。
 *
 * v0.14 修为倍率：cultivation.modifiers 派生选项（缺省按正式功法规则
 * 从 GameState 派生）经同一链路透传，LifeEventResolver 在每个
 * Effect 结算前派生快照，cultivation.add 统一在 resolveEffect 结算——
 * 修为增长速度变化会移动大境界突破的 RNG 消耗年份，事件流随之漂移
 * 属预期，不做随机补齐。
 */
export class GameEngine {
  private state: GameState
  private readonly pools: readonly LifeEventPoolDefinition[]
  private readonly cultivationConfig: CultivationConfig
  private readonly cultivationStrategy: MajorBreakthroughStrategy
  private readonly modifierOptions: GlobalModifierRuntimeOptions
  private readonly resources: ResourcesConfig
  /** 构造时校验一次并缓存；非法配置下突破命令统一返回 CONFIG_INVALID */
  private readonly cultivationConfigErrors: readonly string[]

  constructor(
    initialState: GameState,
    pools: readonly LifeEventPoolDefinition[] = LIFE_EVENT_POOLS,
    cultivation: CultivationRuntimeOptions = { config: CULTIVATION_CONFIG },
    resources: ResourcesConfig = RESOURCE_CONFIG,
  ) {
    const lifeEventPoolErrors = validateLifeEventPools(pools)
    if (lifeEventPoolErrors.length > 0) {
      throw new RangeError(`人生事件配置非法：${lifeEventPoolErrors.join("；")}`)
    }
    const resourceConfigErrors = validateResourcesConfig(resources)
    if (resourceConfigErrors.length > 0) {
      throw new RangeError(`资源配置非法：${resourceConfigErrors.join("；")}`)
    }
    // v0.15 功法表经 modifiers 透传（不新增裸构造参数）；即使注入了
    // cultivationGain 快照也校验表——非法配置一律构造期失败，不留运行期盲区
    const modifierOptions = cultivation.modifiers ?? {}
    const techniqueTableErrors = validateTechniqueTable(
      modifierOptions.techniques ?? TECHNIQUE_TABLE,
    )
    if (techniqueTableErrors.length > 0) {
      throw new RangeError(`功法表非法：${techniqueTableErrors.join("；")}`)
    }
    this.state = initialState
    this.pools = pools
    this.cultivationConfig = cultivation.config
    this.cultivationStrategy = cultivation.strategy ?? probabilityMajorBreakthrough
    this.modifierOptions = modifierOptions
    this.resources = resources
    this.cultivationConfigErrors = validateCultivationConfig(cultivation.config)
  }

  get currentState(): GameState {
    return this.state
  }

  dispatch(command: GameCommand): DispatchResult {
    // 终局封锁优先于一切命令自身校验：角色死亡后本局结束，
    // 原引用返回旧 state、零事件池、零 RNG
    if (this.state.player.life.status === "dead") {
      return {
        state: this.state,
        events: [
          {
            type: "command.rejected",
            command,
            code: "GAME_ALREADY_ENDED",
            reason: `角色已于第 ${this.state.player.life.death?.atYear ?? "?"} 年死亡（${this.state.player.life.death?.cause ?? "unknown"}），本局已结束`,
          },
        ],
      }
    }

    switch (command.type) {
      case "time.advance":
        return this.advanceTime(command)
      case "cultivation.breakthrough":
        return this.breakthrough(command)
    }
  }

  private advanceTime(command: AdvanceTimeCommand): DispatchResult {
    if (!Number.isInteger(command.amount) || command.amount <= 0) {
      return {
        state: this.state,
        events: [
          {
            type: "command.rejected",
            command,
            reason: `time.advance 的 amount 必须为正整数，收到 ${command.amount}`,
          },
        ],
      }
    }

    const rng = new SeededRandom(this.state.rng.state)
    let state = this.state
    const events: DomainEvent[] = []

    for (let tick = 0; tick < command.amount; tick++) {
      for (const event of executeTimeSystem(state, { type: "time.advance", amount: 1 })) {
        state = applyEvent(state, event)
        events.push(event)
      }

      const tickResult = resolveTick(state, this.pools, rng, {
        resources: this.resources,
        modifiers: this.modifierOptions,
      })
      state = tickResult.state
      events.push(...tickResult.events)
      if (tickResult.terminated) {
        break // 角色死亡：剩余 tick 作废，RNG 只写回实际消耗后的状态
      }
    }

    state = { ...state, rng: { state: rng.getState() } }
    this.state = state
    return { state, events }
  }

  private breakthrough(command: Extract<GameCommand, { type: "cultivation.breakthrough" }>): DispatchResult {
    if (this.cultivationConfigErrors.length > 0) {
      return {
        state: this.state,
        events: [
          {
            type: "command.rejected",
            command,
            code: "CULTIVATION_CONFIG_INVALID",
            reason: `修炼配置非法：${this.cultivationConfigErrors.join("；")}`,
          },
        ],
      }
    }

    const rng = new SeededRandom(this.state.rng.state)
    const events = planBreakthrough({
      state: this.state,
      config: this.cultivationConfig,
      strategy: this.cultivationStrategy,
      rng,
      command,
    })

    // 拒绝路径零消耗 RNG，原引用返回（含 state.rng 完全不动）
    const first = events[0]
    if (events.length === 1 && first !== undefined && first.type === "command.rejected") {
      return { state: this.state, events }
    }

    let state = this.state
    for (const event of events) {
      state = applyEvent(state, event)
    }
    // phase 突破写回相同 rng 值（零消耗）；stage 突破写回 strategy 消耗后的状态
    state = { ...state, rng: { state: rng.getState() } }
    this.state = state
    return { state, events }
  }
}
