import type { GameModule, ModuleBus, Query } from "../../core/index.ts"
import { BusRandomSource } from "../rng/index.ts"
import { CULTIVATION_CONFIG } from "../../data/module/cultivation/index.ts"
import { cultivationAdd, cultivationBreakthrough, cultivationInitialize } from "./Command.ts"
import type { CultivationEvent } from "./Events.ts"
import { cultivationModifiersQuery, cultivationStateQuery } from "./Query.ts"
import type { CultivationExternalContext } from "./Query.ts"
import { applyCultivationEvent } from "./StateSchema.ts"
import type { CultivationState } from "./StateSchema.ts"
import type { CultivationConfig, MajorBreakthroughStrategy } from "./cultivation.types.ts"
import { findNodeByState, planBreakthrough, probabilityMajorBreakthrough } from "./BreakthroughSystem.ts"
import { deriveGlobalModifiers } from "./globalModifiers.ts"
import type { GlobalModifierRuntimeOptions } from "./globalModifiers.ts"
import { settleCultivationGain } from "./settleCultivationGain.ts"
import { validateCultivationConfig } from "./validateCultivationConfig.ts"

function freezeData<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freezeData(child)
    Object.freeze(value)
  }
  return value
}

export interface CultivationModuleOptions {
  readonly context: Query<string, void, CultivationExternalContext>
  readonly config?: CultivationConfig
  readonly modifiers?: GlobalModifierRuntimeOptions
  readonly strategy?: MajorBreakthroughStrategy
}

/** 修炼持久状态唯一 Owner；命令同步落地后发布事实，不订阅自己事件写状态。 */
export class CultivationModule implements GameModule {
  private state: CultivationState | null = null
  private resolving = false
  private readonly config: CultivationConfig
  private readonly options: CultivationModuleOptions

  constructor(options: CultivationModuleOptions) {
    this.options = { ...options, context: { ...options.context }, modifiers: freezeData(structuredClone(options.modifiers)) }
    this.config = freezeData(structuredClone(options.config ?? CULTIVATION_CONFIG))
    const errors = validateCultivationConfig(this.config)
    if (errors.length) throw new RangeError(`修炼配置非法：${errors.join("；")}`)
  }

  restore(state: CultivationState): void {
    if (this.resolving) throw new Error("修炼结算中不能恢复存档")
    if (!Number.isSafeInteger(state.exp) || state.exp < 0 || !findNodeByState(this.config, state)) {
      throw new RangeError("修炼存档非法")
    }
    this.state = Object.freeze({ stage: state.stage, phase: state.phase, exp: state.exp })
  }

  getState(): CultivationState | null { return this.state }

  private requireState(): CultivationState {
    if (this.state === null) throw new RangeError("Cultivation 尚未初始化")
    return this.state
  }

  register(bus: ModuleBus): void {
    const read = () => bus.executeQuery(this.options.context)
    bus.registerQuery(cultivationStateQuery, () => this.requireState())
    bus.registerQuery(cultivationModifiersQuery, () => deriveGlobalModifiers(read(), this.options.modifiers))
    bus.registerCommand(cultivationInitialize, () => {
      if (this.state !== null) throw new RangeError("修炼不允许重复初始化")
      const entry = this.config.nodes.find(node => node.id === this.config.entryNodeId)!
      this.restore({ stage: entry.stage, phase: entry.phase, exp: 0 })
    })
    const resolve = (gain: { readonly baseAmount: number } | null): readonly CultivationEvent[] => {
      if (this.resolving) throw new Error("修炼结算不允许重入")
      this.resolving = true
      try {
        const state = this.requireState()
        const context = read()
        let events: CultivationEvent[]
        if (context.blocker) {
          if (gain !== null) return []
          events = [{ type: "command.rejected", command: { type: "cultivation.breakthrough" }, code: context.blocker.code, reason: context.blocker.reason }]
        } else if (gain !== null) {
          const settlement = settleCultivationGain({ baseAmount: gain.baseAmount, multiplierBps: deriveGlobalModifiers(context, this.options.modifiers).cultivationGain.multiplierBps })
          if (!Number.isSafeInteger(state.exp + settlement.amount)) throw new RangeError("累计修为超出安全整数范围")
          events = [{ type: "cultivation.gained", characterId: context.characterId, ...settlement }]
        } else {
          events = planBreakthrough({ state: { player: { id: context.characterId, cultivation: state } }, config: this.config, strategy: this.options.strategy ?? probabilityMajorBreakthrough, rng: new BusRandomSource(bus), command: { type: "cultivation.breakthrough" } })
        }
        for (const event of events) {
          this.state = applyCultivationEvent(this.requireState(), event)
          const { type, ...payload } = event
          bus.publishEvent({ type, payload: Object.freeze(payload) })
        }
        return Object.freeze(events.map(event => Object.freeze(event)))
      } finally { this.resolving = false }
    }
    bus.registerCommand(cultivationAdd, payload => resolve(payload))
    bus.registerCommand(cultivationBreakthrough, () => resolve(null))
  }
}
