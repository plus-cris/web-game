import { characterDie } from "../character/index.ts"
import { withResourceCaps } from "./StateSchema.ts"
import { resourcesSynchronize, resourcesRestorePercent } from "./Command.ts"
import { resourceCapsQuery, worldProtectionQuery } from "./Query.ts"
import type { ResourceBattleContext } from "./Query.ts"
import { refreshWorldProtection, absorbWorldDamage } from "./WorldProtection.ts"
import type { WorldProtectionState } from "./WorldProtection.ts"
import type { GameModule, ModuleBus, Query } from "../../core/index.ts"
import { RESOURCE_CONFIG } from "../../data/module/resources/index.ts"
import { RESOURCE_IDS } from "./resource.types.ts"
import type { ResourcesConfig } from "./resource.types.ts"
import { validateResourcesConfig } from "./validateResourcesConfig.ts"
import { settleResourceChange } from "./settleResourceChange.ts"
import { emitEvent, issueCommand } from "../../core/index.ts"
import { resourcesApplyChange, resourcesInitialize } from "./Command.ts"
import { resourceChanged } from "./Events.ts"
import { resourcesStateQuery, resourcesValueQuery } from "./Query.ts"
import type { ResourcesState } from "./StateSchema.ts"

/**
 * Resources Module：后天资源的唯一 Owner。
 *
 * 职责边界：
 * - 唯一拥有 ResourcesState（各资源当前值）；
 * - initialize：开局按注入配置写初值（构造期校验配置，非法即抛）；
 * - apply_change：调用本模块 settleResourceChange 结算上下限截断→ 落地 after → 发布 resource.changed
 *   完整结算事实。值不变（截断为 0）也产生事件——与旧口径一致；
 * - 不消费 RNG、不修改其他模块 State。

 */
export interface ResourcesModuleOptions {
  /** 覆盖默认资源内容表（测试注入小上下限验证截断） */
  readonly config?: ResourcesConfig
  readonly battleContext?: Query<string, void, ResourceBattleContext>
}

export class ResourcesModule implements GameModule {
  private state: ResourcesState | null = null
  private protection: WorldProtectionState = { base: 0, sources: {} }
  restoreProtection(state: WorldProtectionState): void {
    if (!state || !Number.isFinite(state.base) || state.base < 0 ||
        !state.sources || typeof state.sources !== "object" || Array.isArray(state.sources)) {
      throw new RangeError("战外护盾存档非法")
    }
    for (const [id, source] of Object.entries(state.sources)) {
      if (!id || !source || typeof source.waiting !== "boolean" ||
          !Number.isSafeInteger(source.readyAt) || source.readyAt < 0 ||
          (source.waiting && source.readyAt !== 0) ||
          !Number.isSafeInteger(source.cooldown) || source.cooldown < 1 || source.cooldown > 6) {
        throw new RangeError(`战外护盾冷却存档非法：${id}`)
      }
    }
    this.protection = structuredClone(state)
  }

  private readonly config: ResourcesConfig

  constructor(private readonly options: ResourcesModuleOptions = {}) {
    this.config = structuredClone(options.config ?? RESOURCE_CONFIG)
    const errors = validateResourcesConfig(this.config)
    if (errors.length > 0) {
      throw new RangeError(`资源配置非法：${errors.join("；")}`)
    }
  }

  /** 存档恢复：用既有资源值原样回填 */
  restore(state: ResourcesState): void {
    for (const id of RESOURCE_IDS) {
      const value = state?.[id]
      const { min, max } = this.config[id]
      if (!Number.isFinite(value) || value < min || (!this.config[id].scalesWithBattle && max !== null && value > max)) throw new RangeError(`资源存档非法：${id}`)
    }
    this.state = Object.freeze({ ...state })
  }

  /** 只读导出当前 slice（未初始化时为 null） */
  getState(): ResourcesState | null {
    return this.state
  }

  register(bus: ModuleBus): void {
    bus.registerCommand(resourcesInitialize, () => {
      if (this.state !== null) {
        throw new RangeError("resources.initialize 不允许重复初始化")
      }
      // 逐项生成全新对象——两次初始化互不共享引用（不同局之间不共享状态）
      this.state = Object.freeze(Object.fromEntries(
        RESOURCE_IDS.map((id) => [id, this.config[id].initial]),
      ) as ResourcesState)
    })
    const context = () => this.options.battleContext ? bus.executeQuery(this.options.battleContext) : null
    const config = () => { const c = context(); return c ? withResourceCaps(this.config, c.maxHp, c.maxQi) : this.config }
    const dieIfEmpty = (cause: "战败" | "气血耗尽" | "天劫" = "气血耗尽") => {
      const c = context()
      if (c?.alive && this.requireState().气血 <= 0) bus.dispatchCommand(issueCommand(characterDie, { cause, atYear: c.year }))
    }
    bus.registerQuery(resourceCapsQuery, config)
    bus.registerQuery(worldProtectionQuery, () => Object.freeze({
      base: this.protection.base,
      sources: Object.freeze(Object.fromEntries(Object.entries(this.protection.sources).map(([id, source]) => [id, Object.freeze({ ...source })]))),
    }))
    bus.registerCommand(resourcesSynchronize, () => {
      const c = context()
      if (!c) return
      for (const resource of ["气血", "真气"] as const) {
        const cap = config()[resource].max
        if (cap !== null && this.requireState()[resource] > cap) bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: c.characterId, resource, requestedDelta: 0 }))
      }
      this.protection = refreshWorldProtection(this.protection, c.season, c.shields, c.maxHp, c.shieldPower)
      dieIfEmpty()
    })
    bus.registerCommand(resourcesRestorePercent, ({ characterId, resource, ratio }) => {
      if (!Number.isFinite(ratio) || ratio < 0) throw new RangeError("恢复比例非法")
      const maximum = config()[resource].max
      if (maximum === null) throw new RangeError("百分比恢复需要资源上限")
      return bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId, resource, requestedDelta: maximum * ratio }))
    })
    bus.registerCommand(resourcesApplyChange, (payload) => {
      const state = this.requireState()
      const c = context()
      let delta = payload.requestedDelta
      if (c && payload.resource === "气血" && delta < 0 && payload.shieldable) {
        const hit = absorbWorldDamage(this.protection, -delta, c.shieldPower, c.season)
        this.protection = hit.protection; delta = -hit.remaining
      }
      const effectiveConfig = config()
      const settlement = settleResourceChange({
        current: state[payload.resource],
        config: effectiveConfig,
        resource: payload.resource,
        requestedDelta: delta,
      })
      if (!Number.isFinite(settlement.after)) throw new RangeError("资源结算结果超出有限数范围")
      this.state = Object.freeze({ ...state, [payload.resource]: settlement.after })
      bus.publishEvent(
        emitEvent(resourceChanged, {
          characterId: payload.characterId,
          resource: payload.resource,
          before: settlement.before,
          requestedDelta: settlement.requestedDelta,
          appliedDelta: settlement.appliedDelta,
          after: settlement.after,
          ...(c && effectiveConfig[payload.resource].max !== this.config[payload.resource].max ? { maximum: effectiveConfig[payload.resource].max } : {}),
        }),
      )
      if (!payload.suppressDeath) dieIfEmpty(payload.deathCause)
      return settlement
    })
    bus.registerQuery(resourcesStateQuery, () => this.requireState())
    bus.registerQuery(resourcesValueQuery, ({ resource }) => this.requireState()[resource])
  }

  private requireState(): ResourcesState {
    if (this.state === null) {
      throw new RangeError("Resources 尚未初始化（缺 resources.initialize 或 restore）")
    }
    return this.state
  }
}
