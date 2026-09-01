import type { LifeEventDefinition } from "../systems/life-events/LifeEventDefinition.ts"

/**
 * v0.1 仅两条人生事件内容。数据表须 satisfies 显式表类型（AGENTS.md §3c）。
 */
export const LIFE_EVENTS = [
  {
    id: "basic_cultivation",
    conditions: [{ type: "age.at_least", value: 10 }],
    weight: 80,
    effects: [{ type: "cultivation.add", amount: 10 }],
  },
  {
    id: "cultivation_insight",
    conditions: [{ type: "age.at_least", value: 10 }],
    weight: 20,
    effects: [{ type: "cultivation.add", amount: 20 }],
  },
] satisfies readonly LifeEventDefinition[]
