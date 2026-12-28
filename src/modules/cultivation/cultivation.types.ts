/**
 * 修炼配置的类型层（数据驱动，AGENTS.md §3c）。
 *
 * 生产内容在 src/data/cultivation.ts；RuntimeGame 支持注入小型 fixture
 * 配置，因此 ID 运行时为 string，合法性由 validateCultivationConfig 保证，
 * 不在类型层写死生产境界名。
 */
import type { BreakthroughState } from "./Query.ts"
import type { RandomSource } from "../rng/index.ts"

/** 大境界 ID（生产值见 src/data/cultivation.ts，如 凡人 / 炼气） */
export type CultivationConfigStageId = string

/** 小阶段 ID（自炼气起启用：初期 / 中期 / 后期 / 大圆满） */
export type CultivationConfigPhaseId = string

export interface CultivationStageDefinition {
  id: CultivationConfigStageId
  /** 展示名（引擎不消费，供 UI / 文案使用） */
  name: string
  /** 空数组表示该境界不分小阶段（如 凡人）；非空则节点必须落在其中某个 phase */
  phases: readonly CultivationConfigPhaseId[]
}

/** 有后续节点的修炼节点：描述从本节点突破到 next 的条件 */
export interface AdvancingCultivationNode {
  id: string
  stage: CultivationConfigStageId
  phase: CultivationConfigPhaseId | null
  /** 从本节点突破所需的累计修为阈值（exp 是累计值，突破后不清零） */
  requiredExp: number
  next: string
  /**
   * 大境界突破成功率 ∈ [0, 1]，仅在 next 的 stage ≠ 本节点 stage 时合法；
   * 同境界 phase 突破必成功，不得携带本字段。
   */
  majorBreakthroughRate?: number
  /** 跨大境界突破强制迎战的雷劫化形敌人 ID（仅跨 stage 节点配置）。 */
  tribulationEnemyId?: string
}

/** 当前体系最高节点：无可突破目标 */
export interface ApexCultivationNode {
  id: string
  stage: CultivationConfigStageId
  phase: CultivationConfigPhaseId | null
  /** 顶点无突破语义，requiredExp 恒为 null（与 Advancing 节点区分的判别字段之一） */
  requiredExp: null
  next: null
}

export type CultivationNodeDefinition = AdvancingCultivationNode | ApexCultivationNode

export interface CultivationConfig {
  stages: readonly CultivationStageDefinition[]
  /** 节点链：顺序由 next 指针表达，逻辑代码不得硬编码阶段顺序 */
  nodes: readonly CultivationNodeDefinition[]
  /** 初始节点 id（Cultivation 初始化命令按此配置定位） */
  entryNodeId: string
}

/**
 * 大境界突破判定的可替换策略。
 *
 * 默认实现是配置成功率判定（见 probabilityMajorBreakthrough）；
 * 未来雷劫 / 战斗结算可实现同一接口整体替换，RuntimeGame 不感知具体机制
 * ——这就是「概率判定 → 雷劫」的演进接缝，不在引擎层写死。
 *
 * 约定：实现必须经由传入的 rng 消耗随机（默认路径恰好一次 next()），
 * 不得自建随机源。
 */
export interface MajorBreakthroughStrategy<TState extends BreakthroughState = BreakthroughState> {
  decide(context: MajorBreakthroughContext<TState>): boolean
}

export interface MajorBreakthroughContext<TState extends BreakthroughState = BreakthroughState> {
  node: AdvancingCultivationNode
  nextNode: CultivationNodeDefinition
  state: TState
  rng: RandomSource
}
