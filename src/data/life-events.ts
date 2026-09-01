import type { LifeEventPoolDefinition } from "../systems/life-events/LifeEventPoolDefinition.ts"

/**
 * v0.3 内容表：三个事件池（修炼 / 日常 / 奇遇）+ 第一条真实事件链：
 *
 *   meet_old_taoist（maxOccurrences 1，只遇一次）
 *     → event.occurred 解锁 old_taoist_teaches_method（maxOccurrences 1，传功法）
 *       → flag has_basic_cultivation_method 解锁 basic_cultivation / cultivation_insight
 *
 * cultivation_insight 带 cooldown 3，验证冷却机制。
 * 数据表须 satisfies 显式表类型（AGENTS.md §3c）。
 */
export const LIFE_EVENT_POOLS = [
  {
    id: "cultivation",
    order: 20,
    conditions: [],
    selection: { draws: 1, triggerChance: 1, replacement: false },
    events: [
      {
        id: "old_taoist_teaches_method",
        conditions: [
          { type: "event.occurred", eventId: "meet_old_taoist" },
          { type: "flag.not_exists", key: "has_basic_cultivation_method" },
        ],
        maxOccurrences: 1,
        weight: 100,
        effects: [
          { type: "flag.set", key: "has_basic_cultivation_method" },
          { type: "cultivation.add", amount: 20 },
        ],
      },
      {
        id: "basic_cultivation",
        conditions: [
          { type: "age.at_least", value: 10 },
          { type: "flag.exists", key: "has_basic_cultivation_method" },
        ],
        weight: 80,
        effects: [{ type: "cultivation.add", amount: 10 }],
      },
      {
        id: "cultivation_insight",
        conditions: [
          { type: "age.at_least", value: 10 },
          { type: "flag.exists", key: "has_basic_cultivation_method" },
        ],
        cooldown: 3,
        weight: 20,
        effects: [{ type: "cultivation.add", amount: 20 }],
      },
    ],
  },
  {
    id: "daily",
    order: 30,
    conditions: [],
    selection: { draws: 1, triggerChance: 1, replacement: false },
    events: [
      {
        id: "ordinary_day",
        conditions: [],
        weight: 70,
        effects: [],
      },
      {
        id: "arduous_chore",
        conditions: [],
        weight: 30,
        effects: [{ type: "cultivation.add", amount: 2 }],
      },
    ],
  },
  {
    id: "encounter",
    order: 40,
    conditions: [],
    selection: { draws: 1, triggerChance: 0.2, replacement: false },
    events: [
      {
        id: "meet_old_taoist",
        conditions: [{ type: "age.at_least", value: 10 }],
        maxOccurrences: 1,
        weight: 50,
        effects: [{ type: "flag.set", key: "met_old_taoist" }],
      },
      {
        id: "ancient_encounter",
        conditions: [{ type: "age.at_least", value: 10 }],
        weight: 30,
        effects: [{ type: "cultivation.add", amount: 30 }],
      },
      {
        id: "kind_wanderer",
        conditions: [],
        weight: 20,
        effects: [{ type: "cultivation.add", amount: 5 }],
      },
    ],
  },
] satisfies readonly LifeEventPoolDefinition[]
