import { createRngState } from "./rng/RngState.ts"
import type { RngState } from "./rng/RngState.ts"
import { LIFE_CONFIG } from "../data/life.ts"
import type { LifeConfig } from "../systems/life/life.types.ts"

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
 * 大境界 ID。统一术语 stage，领域专名用拼音（fanren / lianqi / …）。
 * 运行时为 string：合法值由注入的修炼配置约束（数据驱动），
 * 不在类型层写死生产境界名，fixture 可用自定义小型配置。
 */
export type CultivationStageId = string

/**
 * 小阶段 ID。自炼气（lianqi）起启用：chuqi / zhongqi / houqi / dayuanman。
 * 凡人（fanren）阶段无 phase，用 null 表示。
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
 * 死因（v0.5）。首期只有寿终一种；战斗、雷劫等死因由内容迭代扩展。
 */
export type DeathCause = "old_age"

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
 * 生命状态（v0.5）：status 决定终局命令封锁，
 * lifespan 是本局固定寿命（来自 LifeConfig，运行期只读），
 * death 为 null 表示尚存活。
 */
export interface LifeState {
  status: "alive" | "dead"
  lifespan: number
  death: DeathRecord | null
}

export interface CharacterState {
  id: string
  age: number
  cultivation: CultivationState
  life: LifeState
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
  /** 随机源状态，随存档序列化；缺少它则局面不完整、无法复现 */
  rng: RngState
  eventHistory: EventHistoryState
  flags: GameFlags
}

export function createInitialState(seed: number, life: LifeConfig = LIFE_CONFIG): GameState {
  if (!Number.isInteger(life.lifespan) || life.lifespan <= 0) {
    throw new RangeError(`lifespan 必须为正有限整数，收到 ${life.lifespan}`)
  }
  return {
    time: { year: 0 },
    player: {
      id: "player",
      age: 0,
      cultivation: { stage: "fanren", phase: null, exp: 0 },
      life: {
        status: "alive",
        lifespan: life.lifespan,
        death: null,
      },
    },
    rng: createRngState(seed),
    eventHistory: { occurrences: {} },
    flags: {},
  }
}
