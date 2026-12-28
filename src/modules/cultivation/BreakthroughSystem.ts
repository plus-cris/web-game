import type { BreakthroughState } from "./Query.ts"
import type { CultivationState } from "./StateSchema.ts"
import type { CultivationEvent as DomainEvent, CultivationRejectedEvent } from "./Events.ts"
import type { BreakthroughCommand } from "./Command.ts"
import type { RandomSource } from "../rng/index.ts"
import type {
  CultivationConfig,
  CultivationNodeDefinition,
  MajorBreakthroughStrategy,
} from "./cultivation.types.ts"

/**
 * 突破纯查询：只产出修炼事实，不改 State；Owner 通过 applyCultivationEvent 落地。
 * 阈值 / 概率 / 阶段顺序全部来自注入的 CultivationConfig，本文件零数值。
 *
 * RNG 消耗语义（BusRandomSource 经 RNG Owner 命令更新状态）：
 *   拒绝（exp 不足 / 顶点 / 状态或配置非法）——零消耗；
 *   phase 突破——必成功，零消耗；
 *   stage 突破——经 strategy 消耗随机（默认实现恰好一次 next()），成败同耗。
 */

export interface BreakthroughPlanInput<TState extends BreakthroughState = BreakthroughState> {
  state: TState
  config: CultivationConfig
  strategy: MajorBreakthroughStrategy<TState>
  rng: RandomSource
  command: BreakthroughCommand
}

/** 按 (stage, phase) 在配置中定位节点；状态引用配置外节点时返回 undefined */
export function findNodeByState(
  config: CultivationConfig,
  cultivation: CultivationState,
): CultivationNodeDefinition | undefined {
  return config.nodes.find(
    (node) => node.stage === cultivation.stage && node.phase === cultivation.phase,
  )
}

/**
 * 默认大境界判定策略：按配置成功率走一次 chance()。
 * majorBreakthroughRate 缺省按 0 处理（缺配置宁可失败也不放行）；
 * 正常路径下配置校验已保证跨 stage 节点必带合法 rate，此缺省只是防御。
 */
export const probabilityMajorBreakthrough: MajorBreakthroughStrategy = {
  decide({ node, rng }) {
    return rng.chance(node.majorBreakthroughRate ?? 0)
  },
}

/** 同一份资格判定供界面预览和命令结算；这里只查表，不抽取随机数。 */
export function inspectBreakthrough(config: CultivationConfig, cultivation: CultivationState) {
  const node = findNodeByState(config, cultivation)
  const rejection = (code: CultivationRejectedEvent["code"], reason: string) => ({ code, reason })
  if (!node) return { available: false as const, target: null, blocked: rejection("CULTIVATION_STATE_INVALID",
    `当前修炼状态 (${cultivation.stage}, ${cultivation.phase}) 不在配置的节点链上`) }
  if (node.next === null) return { available: false as const, target: null, blocked: rejection("CULTIVATION_APEX_REACHED",
    `已达当前体系最高节点 ${node.id}，无可突破目标`) }

  const nextNode = config.nodes.find(candidate => candidate.id === node.next)
  if (!nextNode) return { available: false as const, target: null, blocked: rejection("CULTIVATION_CONFIG_INVALID",
    `节点 ${node.id} 的 next 指向不存在的节点 ${node.next}`) }
  const target = { node, nextNode }
  if (cultivation.exp < node.requiredExp) {
    return { available: false as const, target, blocked: rejection("CULTIVATION_EXP_INSUFFICIENT",
      `突破需要累计修为 ${node.requiredExp}，当前 ${cultivation.exp}`) }
  }
  return { available: true as const, target, blocked: null }
}

export function planBreakthrough<TState extends BreakthroughState>(input: BreakthroughPlanInput<TState>): DomainEvent[] {
  const { state, config, strategy, rng, command } = input
  const cultivation = state.player.cultivation
  const eligibility = inspectBreakthrough(config, cultivation)
  if (!eligibility.available) return [{ type: "command.rejected", command, ...eligibility.blocked }]
  const { node: advancing, nextNode } = eligibility.target
  const characterId = state.player.id
  const kind: "phase" | "stage" = nextNode.stage === advancing.stage ? "phase" : "stage"

  const attempted: DomainEvent = {
    type: "cultivation.breakthrough_attempted",
    characterId,
    fromStage: advancing.stage,
    fromPhase: advancing.phase,
    toStage: nextNode.stage,
    toPhase: nextNode.phase,
    kind,
    exp: cultivation.exp,
    requiredExp: advancing.requiredExp,
  }

  if (kind === "phase") {
    // 同境界 phase 突破：满足阈值后必定成功，不消耗 RNG。
    // `?? ""` 仅为类型收窄：配置校验保证同 stage 节点的 phase 必非 null。
    return [
      attempted,
      {
        type: "cultivation.phase_advanced",
        characterId,
        stage: advancing.stage,
        fromPhase: advancing.phase ?? "",
        toPhase: nextNode.phase ?? "",
        exp: cultivation.exp,
      },
    ]
  }

  // 跨境界 stage 突破：成败经 strategy 判定（默认恰好消耗一次 next()）
  const succeeded = strategy.decide({ node: advancing, nextNode, state, rng })
  if (!succeeded) {
    return [
      attempted,
      {
        type: "cultivation.breakthrough_failed",
        characterId,
        fromStage: advancing.stage,
        fromPhase: advancing.phase,
        toStage: nextNode.stage,
        toPhase: nextNode.phase,
        exp: cultivation.exp,
      },
    ]
  }

  return [
    attempted,
    {
      type: "cultivation.stage_advanced",
      characterId,
      fromStage: advancing.stage,
      toStage: nextNode.stage,
      toPhase: nextNode.phase,
      exp: cultivation.exp,
    },
  ]
}
