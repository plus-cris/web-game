import { emitEvent } from "../../core/index.ts"
import type { GameModule, ModuleBus } from "../../core/index.ts"
import { RESOURCE_CONFIG } from "../../data/resources.ts"
import { RESOURCE_IDS } from "../../engine/resources/resource.types.ts"
import type { ResourcesConfig } from "../../engine/resources/resource.types.ts"
import { validateResourcesConfig } from "../../engine/resources/validateResourcesConfig.ts"
import { settleResourceChange } from "../../engine/resources/settleResourceChange.ts"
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
 * - apply_change：结算（上下限截断规则在本 Owner，直接复用旧纯函数
 *   settleResourceChange，零漂移）→ 落地 after → 发布 resource.changed
 *   完整结算事实。值不变（截断为 0）也产生事件——与旧口径一致；
 * - 不消费 RNG、不修改其他模块 State。
 *
 * 迁移期说明：settleResourceChange / 类型暂从 engine/resources/ 引用，
 * 切片 5 物理搬移时归位。
 */
export interface ResourcesModuleOptions {
  /** 覆盖默认资源内容表（测试注入小上下限验证截断） */
  readonly config?: ResourcesConfig
}

export class ResourcesModule implements GameModule {
  private state: ResourcesState | null = null
  private readonly config: ResourcesConfig

  constructor(options: ResourcesModuleOptions = {}) {
    this.config = options.config ?? RESOURCE_CONFIG
    const errors = validateResourcesConfig(this.config)
    if (errors.length > 0) {
      throw new RangeError(`资源配置非法：${errors.join("；")}`)
    }
  }

  /** 存档恢复：用既有资源值原样回填 */
  restore(state: ResourcesState): void {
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
      // 逐项生成全新对象——两次初始化互不共享引用（与旧 createInitialState 同口径）
      this.restore(Object.fromEntries(
        RESOURCE_IDS.map((id) => [id, this.config[id].initial]),
      ) as ResourcesState)
    })
    bus.registerCommand(resourcesApplyChange, (payload) => {
      const state = this.requireState()
      const settlement = settleResourceChange({
        current: state[payload.resource],
        config: this.config,
        resource: payload.resource,
        requestedDelta: payload.requestedDelta,
      })
      this.state = Object.freeze({ ...state, [payload.resource]: settlement.after })
      bus.publishEvent(
        emitEvent(resourceChanged, {
          characterId: payload.characterId,
          resource: payload.resource,
          before: settlement.before,
          requestedDelta: settlement.requestedDelta,
          appliedDelta: settlement.appliedDelta,
          after: settlement.after,
        }),
      )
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
