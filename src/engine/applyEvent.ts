import type { GameState } from "./GameState.ts"
import type { DomainEvent } from "./DomainEvent.ts"

/**
 * 唯一合法的 GameState 修改入口。immutable update，不改入参。
 *
 * 约定（v0.1，1 tick = 1 year）：time.advanced 同时推进 age，
 * 增量 = to - from。时间粒度细化时需要独立的 AgeIncreased 事件。
 *
 * life_event.triggered 同时维护 eventHistory（count + lastTriggeredAt），
 * 是历史的唯一写入点——Scheduler / Resolver 均不得直接改动历史。
 * cultivation.gained 只累加 cultivation.exp；phase/stage 晋升事件只更新
 * cultivation 的 stage/phase——exp 是累计值，突破后完整保留。
 * resource.changed 只把事件中的 after 写入 acquired.resources（v0.9），
 * 截断结算发生在 resolveEffect，落地不重算。
 * character.died 落地 life.status / life.death——死亡状态只能经此事件写入。
 * command.rejected 为纯事实记录，不修改状态。
 */
export function applyEvent(state: GameState, event: DomainEvent): GameState {
  switch (event.type) {
    case "time.advanced":
      return {
        ...state,
        time: { ...state.time, year: event.to },
        player: {
          ...state.player,
          age: state.player.age + (event.to - event.from),
        },
      }
    case "cultivation.gained":
      return {
        ...state,
        player: {
          ...state.player,
          cultivation: {
            ...state.player.cultivation,
            exp: state.player.cultivation.exp + event.amount,
          },
        },
      }
    case "cultivation.phase_advanced":
      return {
        ...state,
        player: {
          ...state.player,
          cultivation: {
            ...state.player.cultivation,
            stage: event.stage,
            phase: event.toPhase,
          },
        },
      }
    case "cultivation.stage_advanced":
      return {
        ...state,
        player: {
          ...state.player,
          cultivation: {
            ...state.player.cultivation,
            stage: event.toStage,
            phase: event.toPhase,
          },
        },
      }
    case "resource.changed":
      // 只按事件携带的 after 写入，不重新计算截断规则——
      // 结算发生在 resolveEffect（含注入配置），事件是不可变事实
      return {
        ...state,
        player: {
          ...state.player,
          acquired: {
            ...state.player.acquired,
            resources: {
              ...state.player.acquired.resources,
              [event.resource]: event.after,
            },
          },
        },
      }
    case "cultivation.breakthrough_attempted":
    case "cultivation.breakthrough_failed":
      // 尝试与失败是纯事实记录：exp / stage / phase / 时间均不变
      // （失败时只有 RNG 状态由引擎写回，不走事件通道）
      return state
    case "character.died":
      // 死亡状态的唯一写入点：DeathRecord 字段整体来自事件，
      // 不从当前 state 重算（age / atYear 已由 EffectResolver 捕获）
      return {
        ...state,
        player: {
          ...state.player,
          life: {
            ...state.player.life,
            status: "dead",
            death: {
              cause: event.cause,
              age: event.age,
              atYear: event.atYear,
            },
          },
        },
      }
    case "life_event.triggered": {
      const previous = state.eventHistory.occurrences[event.eventId]
      return {
        ...state,
        eventHistory: {
          occurrences: {
            ...state.eventHistory.occurrences,
            [event.eventId]: {
              count: (previous?.count ?? 0) + 1,
              lastTriggeredAt: state.time.year,
            },
          },
        },
      }
    }
    case "technique.learned": {
      // 只依据事件字段落地，不查功法表：knownTechniqueIds 幂等不重复插入；
      // becameActive 且当前无主修 ⇒ 设为该功法，已有主修不覆盖。
      // 值不变（重复学习）也返回新对象——与 resource.changed 截断为 0 同口径
      const techniques = state.player.acquired.techniques
      const knownTechniqueIds = techniques.knownTechniqueIds.includes(event.techniqueId)
        ? techniques.knownTechniqueIds
        : [...techniques.knownTechniqueIds, event.techniqueId]
      const activeTechniqueId =
        event.becameActive && techniques.activeTechniqueId === null
          ? event.techniqueId
          : techniques.activeTechniqueId
      return {
        ...state,
        player: {
          ...state.player,
          acquired: {
            ...state.player.acquired,
            techniques: { knownTechniqueIds, activeTechniqueId },
          },
        },
      }
    }
    case "life_event.outcome_resolved":
      // Outcome 只进入事件流供日志与模拟统计消费，不扩张 GameState / 存档。
      return state
    case "flag.set":
      return {
        ...state,
        flags: { ...state.flags, [event.key]: true },
      }
    case "flag.unset":
      return {
        ...state,
        flags: { ...state.flags, [event.key]: false },
      }
    case "command.rejected":
      return state
  }
}
