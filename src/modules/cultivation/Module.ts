import type { Command, GameModule, ModuleBus, Query } from "../../core/index.ts"
import { queryTribulationEnemyByStage } from "../battle/index.ts"
import type { BattleReport } from "../battle/index.ts"
import { BusRandomSource } from "../rng/index.ts"
import { CULTIVATION_CONFIG } from "../../data/module/cultivation/index.ts"
import {
  cultivationAdd,
  cultivationAdvancePhase,
  cultivationBreakthrough,
  cultivationInitialize,
  cultivationSettleTribulation,
} from "./Command.ts"
import type { CultivationEvent } from "./Events.ts"
import { breakthroughPreviewQuery, cultivationModifiersQuery, cultivationStateQuery } from "./Query.ts"
import type { CultivationExternalContext } from "./Query.ts"
import { applyCultivationEvent } from "./StateSchema.ts"
import type { CultivationState, PendingTribulation } from "./StateSchema.ts"
import type { CultivationConfig, MajorBreakthroughStrategy } from "./cultivation.types.ts"
import { findNodeByState, inspectBreakthrough, planBreakthrough, probabilityMajorBreakthrough } from "./BreakthroughSystem.ts"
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
  /** 生产装配注入：跨大境界突破强制进入对应雷劫化形战斗。 */
  readonly startTribulationBattle?: (enemyId: string) => Command<string, unknown, BattleReport>
  /** 生产装配注入：结算待决雷劫战果时确认角色是否仍然存活。 */
  readonly isAlive?: Query<string, void, boolean>
}

function resolveTribulationEnemyId(node: { readonly tribulationEnemyId?: string }, nextStage: string): string {
  const enemyId = node.tribulationEnemyId ?? queryTribulationEnemyByStage(nextStage)
  if (!enemyId) throw new RangeError(`大境界突破目标「${nextStage}」缺少雷劫化形敌人配置`)
  return enemyId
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
    const base: CultivationState = { stage: state.stage, phase: state.phase, exp: state.exp }
    if (state.pendingTribulation !== undefined) {
      const pending = state.pendingTribulation
      if (
        !pending
        || typeof pending.characterId !== "string"
        || typeof pending.enemyId !== "string"
        || !pending.enemyId
        || (pending.outcome !== "victory" && pending.outcome !== "draw")
        || !Number.isSafeInteger(pending.exp)
        || pending.exp < 0
        || !Number.isSafeInteger(pending.requiredExp)
        || pending.requiredExp <= 0
      ) {
        throw new RangeError("雷劫待决存档非法")
      }
      this.state = freezeData(structuredClone({ ...base, pendingTribulation: pending }))
      return
    }
    this.state = Object.freeze(base)
  }

  getState(): CultivationState | null { return this.state }

  private requireState(): CultivationState {
    if (this.state === null) throw new RangeError("Cultivation 尚未初始化")
    return this.state
  }

  register(bus: ModuleBus): void {
    const read = () => bus.executeQuery(this.options.context)
    const emitEvents = (events: readonly CultivationEvent[]): readonly CultivationEvent[] => {
      for (const event of events) {
        this.state = applyCultivationEvent(this.requireState(), event)
        const { type, ...payload } = event
        bus.publishEvent({ type, payload: Object.freeze(payload) })
      }
      return Object.freeze(events.map(event => Object.freeze(event)))
    }
    bus.registerQuery(cultivationStateQuery, () => this.requireState())
    bus.registerQuery(breakthroughPreviewQuery, () => {
      const current = this.requireState()
      const { target, blocked } = inspectBreakthrough(this.config, current)
      const kind: "phase" | "stage" | null = target
        ? (target.nextNode.stage === target.node.stage ? "phase" : "stage")
        : null
      const requiredExp = target?.node.requiredExp ?? null
      const expRatio = requiredExp !== null && requiredExp > 0 ? current.exp / requiredExp : null
      const blocker = read().blocker
      if (kind === "phase") {
        const reason = blocker?.reason ?? (
          blocked
            ? `小境界突破需累计修为 ${requiredExp}（当前 ${current.exp}），满后将在修炼事件中自动感悟突破`
            : "已满足小境界修为，将在修炼事件中自动感悟突破"
        )
        return {
          next: target ? { stage: target.nextNode.stage, phase: target.nextNode.phase } : null,
          requiredExp,
          kind,
          tribulationEnemyId: null,
          expRatio,
          available: false,
          reason,
        }
      }
      const tribulationEnemyId = target && kind === "stage"
        ? (target.node.tribulationEnemyId ?? queryTribulationEnemyByStage(target.nextNode.stage))
        : null
      const available = blocker === null && blocked === null && !current.pendingTribulation
      const reason = blocker?.reason ?? blocked?.reason ?? (
        current.pendingTribulation
          ? "正在渡劫战斗中，请先完成战报"
          : (tribulationEnemyId ? `已满足大境界突破条件，突破将强制迎战「${tribulationEnemyId}」` : null)
      )
      return {
        next: target ? { stage: target.nextNode.stage, phase: target.nextNode.phase } : null,
        requiredExp,
        kind,
        tribulationEnemyId,
        expRatio,
        available,
        reason,
      }
    })
    bus.registerQuery(cultivationModifiersQuery, () => deriveGlobalModifiers(read(), this.options.modifiers))
    bus.registerCommand(cultivationInitialize, () => {
      if (this.state !== null) throw new RangeError("修炼不允许重复初始化")
      const entry = this.config.nodes.find(node => node.id === this.config.entryNodeId)!
      this.restore({ stage: entry.stage, phase: entry.phase, exp: 0 })
    })
    const resolveGain = (gain: { readonly baseAmount: number }): readonly CultivationEvent[] => {
      if (this.resolving) throw new Error("修炼结算不允许重入")
      this.resolving = true
      try {
        const state = this.requireState()
        const context = read()
        if (context.blocker) return []
        const settlement = settleCultivationGain({ baseAmount: gain.baseAmount, multiplierBps: deriveGlobalModifiers(context, this.options.modifiers).cultivationGain.multiplierBps })
        if (!Number.isSafeInteger(state.exp + settlement.amount)) throw new RangeError("累计修为超出安全整数范围")
        return emitEvents([{ type: "cultivation.gained", characterId: context.characterId, ...settlement }])
      } finally { this.resolving = false }
    }
    bus.registerCommand(cultivationAdd, payload => resolveGain(payload))

    bus.registerCommand(cultivationAdvancePhase, () => {
      if (this.resolving) throw new Error("修炼结算不允许重入")
      this.resolving = true
      try {
        const state = this.requireState()
        const context = read()
        if (context.blocker) return []
        const eligibility = inspectBreakthrough(this.config, state)
        if (!eligibility.available) return []
        const { node: advancing, nextNode } = eligibility.target
        if (nextNode.stage !== advancing.stage) return []
        const events: CultivationEvent[] = [
          {
            type: "cultivation.breakthrough_attempted",
            characterId: context.characterId,
            fromStage: advancing.stage,
            fromPhase: advancing.phase,
            toStage: nextNode.stage,
            toPhase: nextNode.phase,
            kind: "phase",
            exp: state.exp,
            requiredExp: advancing.requiredExp,
          },
          {
            type: "cultivation.phase_advanced",
            characterId: context.characterId,
            stage: advancing.stage,
            fromPhase: advancing.phase ?? "",
            toPhase: nextNode.phase ?? "",
            exp: state.exp,
          },
        ]
        return emitEvents(events)
      } finally { this.resolving = false }
    })

    bus.registerCommand(cultivationBreakthrough, () => {
      if (this.resolving) throw new Error("修炼结算不允许重入")
      this.resolving = true
      try {
        const state = this.requireState()
        const context = read()
        if (context.blocker) {
          return emitEvents([{ type: "command.rejected", command: { type: "cultivation.breakthrough" }, code: context.blocker.code, reason: context.blocker.reason }])
        }
        if (state.pendingTribulation) {
          return emitEvents([{ type: "command.rejected", command: { type: "cultivation.breakthrough" }, code: "BATTLE_PENDING", reason: "请先看完雷劫战报并继续" }])
        }
        const eligibility = inspectBreakthrough(this.config, state)
        if (!eligibility.available) {
          return emitEvents([{ type: "command.rejected", command: { type: "cultivation.breakthrough" }, ...eligibility.blocked }])
        }
        const { node: advancing, nextNode } = eligibility.target
        if (nextNode.stage === advancing.stage) {
          return emitEvents([{
            type: "command.rejected",
            command: { type: "cultivation.breakthrough" },
            code: "CULTIVATION_PHASE_EVENT_ONLY",
            reason: "小境界突破将在修炼事件中自动触发，无需手动突破",
          }])
        }
        if (this.options.startTribulationBattle && !this.options.strategy) {
          const enemyId = resolveTribulationEnemyId(advancing, nextNode.stage)
          const attempted: CultivationEvent = {
            type: "cultivation.breakthrough_attempted",
            characterId: context.characterId,
            fromStage: advancing.stage,
            fromPhase: advancing.phase,
            toStage: nextNode.stage,
            toPhase: nextNode.phase,
            kind: "stage",
            exp: state.exp,
            requiredExp: advancing.requiredExp,
          }
          emitEvents([attempted])
          const report = bus.dispatchCommand(this.options.startTribulationBattle(enemyId))
          if (report.outcome === "defeat") {
            const failed: CultivationEvent = {
              type: "cultivation.breakthrough_failed",
              characterId: context.characterId,
              fromStage: advancing.stage,
              fromPhase: advancing.phase,
              toStage: nextNode.stage,
              toPhase: nextNode.phase,
              exp: state.exp,
            }
            emitEvents([failed])
            return Object.freeze([Object.freeze(attempted), Object.freeze(failed)])
          }
          const latest = this.requireState()
          const pending: PendingTribulation = Object.freeze({
            characterId: context.characterId,
            fromStage: advancing.stage,
            fromPhase: advancing.phase,
            toStage: nextNode.stage,
            toPhase: nextNode.phase,
            enemyId,
            exp: latest.exp,
            requiredExp: advancing.requiredExp,
            outcome: report.outcome,
          })
          this.state = Object.freeze({ stage: latest.stage, phase: latest.phase, exp: latest.exp, pendingTribulation: pending })
          return Object.freeze([Object.freeze(attempted)])
        }
        const events = planBreakthrough({
          state: { player: { id: context.characterId, cultivation: state } },
          config: this.config,
          strategy: this.options.strategy ?? probabilityMajorBreakthrough,
          rng: new BusRandomSource(bus),
          command: { type: "cultivation.breakthrough" },
        })
        return emitEvents(events)
      } finally { this.resolving = false }
    })

    bus.registerCommand(cultivationSettleTribulation, () => {
      if (this.resolving) throw new Error("修炼结算不允许重入")
      this.resolving = true
      try {
        const state = this.requireState()
        const pending = state.pendingTribulation
        if (!pending) return Object.freeze([])
        this.state = Object.freeze({ stage: state.stage, phase: state.phase, exp: state.exp })
        const alive = this.options.isAlive ? bus.executeQuery(this.options.isAlive) : true
        if (pending.outcome === "victory" && alive) {
          return emitEvents([{
            type: "cultivation.stage_advanced",
            characterId: pending.characterId,
            fromStage: pending.fromStage,
            toStage: pending.toStage,
            toPhase: pending.toPhase,
            exp: this.requireState().exp,
          }])
        }
        return emitEvents([{
          type: "cultivation.breakthrough_failed",
          characterId: pending.characterId,
          fromStage: pending.fromStage,
          fromPhase: pending.fromPhase,
          toStage: pending.toStage,
          toPhase: pending.toPhase,
          exp: this.requireState().exp,
        }])
      } finally { this.resolving = false }
    })
  }
}
