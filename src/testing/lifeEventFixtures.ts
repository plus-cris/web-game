import type { PublicGameEvent } from "../app/createGameRuntime.ts"
import type { DomainEvent } from "../engine/DomainEvent.ts"
import type {
  DirectLifeEventDefinition,
  LifeEventDefinition,
  LifeEventOutcome,
} from "../systems/life-events/LifeEventDefinition.ts"
import type { LifeEventPoolDefinition } from "../systems/life-events/LifeEventPoolDefinition.ts"

/**
 * LifeEvent / Pool 构造 fixture（测试结构精简切片 2 统一）：
 * 合法默认 + 最小覆盖。测试只声明自己关心的字段（id / effects / outcomes /
 * 条件），其余走领域默认（无 pool 条件、weight 1、draws 1）。
 *
 * 注意：selection 默认即「draws 1、triggerChance 1、replacement false」的
 * 运行时语义（resolver 缺省口径），需要改变抽取行为时再显式覆盖。
 */

/** 直接 effects 事件：默认无条件、weight 1、空 effects */
export function testEvent(
  id: string,
  overrides: Partial<DirectLifeEventDefinition> = {},
): DirectLifeEventDefinition {
  return { id, conditions: [], weight: 1, effects: [], ...overrides }
}

/** Outcome 分支事件：默认无条件、weight 1 */
export function testOutcomeEvent(
  id: string,
  outcomes: readonly LifeEventOutcome[],
): LifeEventDefinition {
  return { id, conditions: [], weight: 1, outcomes }
}

/** 单个 Outcome 分支：默认空 conditions、空 effects */
export function testOutcome(
  id: string,
  conditions: LifeEventOutcome["conditions"] = [],
  effects: LifeEventOutcome["effects"] = [],
): LifeEventOutcome {
  return { id, conditions, effects }
}

/** 事件池：默认无条件、draws 1（triggerChance / replacement 按 resolver 缺省） */
export function testPool(
  id: string,
  order: number,
  events: readonly LifeEventDefinition[],
  selection: Partial<LifeEventPoolDefinition["selection"]> = {},
): LifeEventPoolDefinition {
  return {
    id,
    order,
    conditions: [],
    selection: { draws: 1, ...selection },
    events,
  }
}

/** 提取事件流中 life_event.triggered 的 eventId，保持真实发生顺序 */
export function triggeredIds(events: readonly (DomainEvent | PublicGameEvent)[]): string[] {
  return events
    .filter(
      (event): event is Extract<DomainEvent, { type: "life_event.triggered" }> =>
        event.type === "life_event.triggered",
    )
    .map((event) => event.eventId)
}
