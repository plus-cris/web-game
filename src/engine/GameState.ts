import { createRngState } from "./rng/RngState.ts"
import type { RngState } from "./rng/RngState.ts"
import type { CharacterInnateProfile } from "./CharacterProfile.ts"
import type { WorldState } from "./world/world.types.ts"
import type { TechniqueState } from "./techniques/technique.types.ts"
import { RESOURCE_CONFIG } from "../data/resources.ts"
import { RESOURCE_IDS } from "./resources/resource.types.ts"
import type { ResourceId, ResourcesConfig } from "./resources/resource.types.ts"
import { validateResourcesConfig } from "./resources/validateResourcesConfig.ts"

/**
 * GameState 只包含纯数据：可序列化、structured-clone friendly、
 * 无函数 / DOM / 浏览器 API。规则一律放在 System / Resolver 中。
 *
 * v0.1 约定：1 tick = 1 年。
 */
export interface GameTime {
  year: number
}

/**
 * 大境界 ID。统一术语 stage，领域值直接使用中文（凡人 / 炼气 / …）。
 * 运行时为 string：合法值由注入的修炼配置约束（数据驱动），
 * 不在类型层写死生产境界名，fixture 可用自定义小型配置。
 */
export type CultivationStageId = string

/**
 * 小阶段 ID。自炼气起启用：初期 / 中期 / 后期 / 大圆满。
 * 凡人阶段无 phase，用 null 表示。
 */
export type CultivationPhase = string

/**
 * 修炼进度：stage（大境界）+ phase（小阶段，无小阶段的境界为 null）
 * + exp（累计修为）。exp 只增不减，突破后不清零、不扣除。
 */
export interface CultivationState {
  stage: CultivationStageId
  phase: CultivationPhase | null
  exp: number
}

/**
 * 死因（v0.5）。首期只有寿尽一种；战斗、雷劫等死因由内容迭代扩展。
 * 领域值直接使用中文（v0.8 起废除英文 ID）。
 */
export type DeathCause = "寿尽"

/**
 * 死亡事实记录：由 applyEvent(character.died) 从事件字段落地，
 * 只能整体写入，不允许部分修改。
 */
export interface DeathRecord {
  cause: DeathCause
  age: number
  atYear: number
}

/**
 * 生命状态（v0.12）：status 决定终局命令封锁，death 为 null 表示尚存活。
 *
 * - naturalLifespan：投胎时确定的天生寿元，之后终身不变；
 * - lifespanLimit：当前死亡年龄上限（age >= lifespanLimit 触发寿终），
 *   未来境界延寿只修改它，开局时 === naturalLifespan；
 * - 剩余寿元 = lifespanLimit - age，属派生值，不存入状态。
 */
export interface LifeState {
  status: "alive" | "dead"
  naturalLifespan: number
  lifespanLimit: number
  death: DeathRecord | null
}

/**
 * 后天获得状态（v0.9）：与 innate（先天、终身不变）相对，
 * 由 life_event 结算逐步改变。resources 的键域是 ResourceId；
 * techniques（v0.15）只存功法 ID，定义查注入的功法内容表。
 */
export interface AcquiredState {
  resources: Record<ResourceId, number>
  techniques: TechniqueState
}

export interface CharacterState {
  id: string
  age: number
  /**
   * 先天命格（v0.6 必填）：投胎一次生成、终身不变。
   * 事件条件（如 attribute.at_least）从这里读取原始属性。
   */
  innate: CharacterInnateProfile
  cultivation: CultivationState
  life: LifeState
  acquired: AcquiredState
}

/**
 * 事件历史：用于 gameplay query 的最小派生状态（次数 + 最近触发时间），
 * 不是审计日志——完整 timeline / replay 以后单独设计。
 * 只能由 applyEvent(life_event.triggered) 写入。
 */
export interface EventOccurrence {
  count: number
  /** 记录触发时的 GameTime.year（v0.3 约定 1 tick = 1 year，粒度变化时再重构） */
  lastTriggeredAt: number
}

export interface EventHistoryState {
  occurrences: Record<string, EventOccurrence>
}

/** 轻量 flag 状态：纯数据、可直接 JSON 序列化（不用 Set，避免序列化转换） */
export type GameFlags = Record<string, boolean>

export interface GameState {
  time: GameTime
  player: CharacterState
  /**
   * 世界事实（v0.13）：灵气浓度 + 世界背景，投胎链一次抽取、
   * 整局不变、随存档序列化；时间推进 / 突破 / 恢复存档不得重随。
   */
  world: WorldState
  /** 随机源状态，随存档序列化；缺少它则局面不完整、无法复现 */
  rng: RngState
  eventHistory: EventHistoryState
  flags: GameFlags
}

/**
 * createInitialState 的参数对象（v0.12）：先天资料与已结算寿元必填——
 * 没有 innate / naturalLifespan 的 GameState 不完整，禁止 optional /
 * 默认值绕过。寿元结算（LifeConfig + RNG）属于投胎链职责，
 * 本函数只接收结算结果：不读 LifeConfig、不消耗 RNG。
 */
export interface InitialStateOptions {
  /** 人生 RNG 的种子（投胎、寿元与世界抽取消耗后的状态也经此处传入） */
  seed: number
  /** 先天命格：由投胎系统生成或测试 fixture 提供 */
  innate: CharacterInnateProfile
  /** 已结算的初始寿元：开局时即 naturalLifespan === lifespanLimit */
  naturalLifespan: number
  /**
   * 世界事实（v0.13 必填）：由投胎链抽取（generateWorld）或测试
   * fixture 提供。本函数只接收结算结果：不读世界表、不消耗 RNG——
   * 与寿元同一约定，恢复存档时原样回填、不得重新随机。
   */
  world: WorldState
  /** 提供时覆盖默认资源内容表（测试注入小上下限验证截断） */
  resources?: ResourcesConfig
}

/**
 * 从资源配置构建初始资源记录。逐项生成全新对象——
 * 两次 createInitialState 的 acquired 互不共享引用。
 */
function createInitialResources(config: ResourcesConfig): Record<ResourceId, number> {
  const entries = RESOURCE_IDS.map((id) => [id, config[id].initial] as const)
  // 收窄依据：RESOURCE_IDS 是 ResourceId 的全量表，entries 键集合完整覆盖
  return Object.fromEntries(entries) as Record<ResourceId, number>
}

export function createInitialState(options: InitialStateOptions): GameState {
  const { seed, innate, naturalLifespan, world } = options
  const resources = options.resources ?? RESOURCE_CONFIG
  if (!Number.isInteger(naturalLifespan) || naturalLifespan <= 0) {
    throw new RangeError(`naturalLifespan 必须为正有限整数，收到 ${naturalLifespan}`)
  }
  const resourceErrors = validateResourcesConfig(resources)
  if (resourceErrors.length > 0) {
    throw new RangeError(`资源配置非法：${resourceErrors.join("；")}`)
  }
  return {
    time: { year: 0 },
    player: {
      id: "player",
      age: 0,
      innate,
      cultivation: { stage: "凡人", phase: null, exp: 0 },
      life: {
        status: "alive",
        naturalLifespan,
        lifespanLimit: naturalLifespan,
        death: null,
      },
      acquired: {
        resources: createInitialResources(resources),
        // v0.15：开局无功法——学法走 technique.learned 事件，不在此预置
        techniques: { knownTechniqueIds: [], activeTechniqueId: null },
      },
    },
    world,
    rng: createRngState(seed),
    eventHistory: { occurrences: {} },
    flags: {},
  }
}
