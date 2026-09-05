import type { CoreBus } from "../../core/bus/CoreBus.ts"
import { TECHNIQUE_TABLE } from "../../data/techniques.ts"
import type { TechniqueTableConfig } from "../../engine/techniques/technique.types.ts"
import { validateTechniqueTable } from "../../systems/techniques/validateTechniqueTable.ts"
import { emitEvent } from "../../core/contracts/event.ts"
import { techniquesInitialize, techniquesLearn } from "./Command.ts"
import { techniqueLearned } from "./Events.ts"
import { techniquesStateQuery } from "./Query.ts"
import type { TechniqueState } from "./StateSchema.ts"

/**
 * Techniques Module：功法持有的唯一 Owner。
 *
 * 职责边界：
 * - 唯一拥有 TechniqueState（knownTechniqueIds / activeTechniqueId）；
 * - 构造期校验功法内容表（功法表校验归本 Owner，与旧 GameEngine
 *   构造校验同口径：五行映射完备性 + 引用一致性）；
 * - learn：结算时刻判定 becameActive（当时无主修 ⇒ 自动主修）、
 *   幂等插入 known 列表、落地后发布 technique.learned 事实
 *   （payload 键序与旧事件逐字一致）；
 * - 不消费 RNG、不修改其他模块 State、不缓存功法定义派生值
 *   （倍率加成查表结算归 cultivation）。
 *
 * 迁移期说明：validateTechniqueTable / 类型暂从旧位置引用，
 * 切片 5 物理搬移时归位。
 */
export interface TechniquesModuleOptions {
  /** 覆盖默认功法内容表（测试注入小表） */
  readonly table?: TechniqueTableConfig
}

export class TechniquesModule {
  private state: TechniqueState | null = null
  private readonly table: TechniqueTableConfig

  constructor(options: TechniquesModuleOptions = {}) {
    this.table = options.table ?? TECHNIQUE_TABLE
    const errors = validateTechniqueTable(this.table)
    if (errors.length > 0) {
      throw new RangeError(`功法表非法：${errors.join("；")}`)
    }
  }

  /** 存档恢复：用既有持有状态原样回填 */
  restore(state: TechniqueState): void {
    this.state = state
  }

  /** 只读导出当前 slice（未初始化时为 null） */
  getState(): TechniqueState | null {
    return this.state
  }

  register(bus: CoreBus): void {
    bus.registerCommand(techniquesInitialize, () => {
      if (this.state !== null) {
        throw new RangeError("techniques.initialize 不允许重复初始化")
      }
      // v0.15 开局无功法——学法走 learn 命令，不预置
      this.state = { knownTechniqueIds: [], activeTechniqueId: null }
    })
    bus.registerCommand(techniquesLearn, ({ characterId, techniqueId }) => {
      const state = this.requireState()
      const alreadyKnown = state.knownTechniqueIds.includes(techniqueId)
      // becameActive 在结算时刻判定（与旧 EffectResolver 翻译时刻同口径）
      const becameActive = state.activeTechniqueId === null
      if (!alreadyKnown) {
        this.state = {
          knownTechniqueIds: [...state.knownTechniqueIds, techniqueId],
          activeTechniqueId: becameActive ? techniqueId : state.activeTechniqueId,
        }
      } else if (becameActive) {
        // 理论不可达（已知功法时 active 必非 null），保守按事实落地
        this.state = { ...state, activeTechniqueId: techniqueId }
      }
      bus.publishEvent(
        emitEvent(techniqueLearned, { characterId, techniqueId, becameActive }),
      )
      return { becameActive, alreadyKnown }
    })
    bus.registerQuery(techniquesStateQuery, () => this.requireState())
  }

  private requireState(): TechniqueState {
    if (this.state === null) {
      throw new RangeError("Techniques 尚未初始化（缺 techniques.initialize 或 restore）")
    }
    return this.state
  }
}
