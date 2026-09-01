import type { LifeEventPoolDefinition } from "../systems/life-events/LifeEventPoolDefinition.ts"

/**
 * v0.3 内容表：三个事件池（修炼 / 日常 / 奇遇）+ 第一条真实事件链：
 *
 *   meet_old_taoist（maxOccurrences 1，只遇一次）
 *     → event.occurred 解锁 old_taoist_teaches_method（maxOccurrences 1，传功法）
 *       → flag has_basic_cultivation_method 解锁 basic_cultivation / cultivation_insight
 *
 * cultivation_insight 带 cooldown 3，验证冷却机制。
 *
 * v0.6 cultivation_insight 追加 attribute.at_least（intelligence 10，
 * 扰动率 0.15），放在 age / 功法 flag 之后：前置确定性条件失败时
 * 不消耗智力判定 RNG（RNG 消耗模式由数据声明的条件顺序决定）。
 *
 * v0.5 新增 terminal 池（order 0，全表最高优先级）：
 * 寿命条件放 Pool 层——未寿尽的年份条件短路、零 RNG 消耗；
 * 寿尽年份恰好消耗两次 RNG（triggerChance 的 chance roll + 单候选
 * 抽取的 next roll），不为「必定死亡」开免随机特例（RNG 契约不变）。
 * character.died 落地后 TickResolver 立即终止本 tick。
 *
 * v0.7 将四条既有事件迁移为非阻塞自动 Outcome：体质/幸运/魅力/意志
 * 均以 value 10、disturbanceRate 0.15 判定，失败走末位无条件 fallback。
 * 数据表须 satisfies 显式表类型（AGENTS.md §3c）。
 */
export const LIFE_EVENT_POOLS = [
  {
    id: "terminal",
    order: 0,
    conditions: [
      { type: "life.alive" },
      { type: "life.lifespan_reached" },
    ],
    selection: {
      draws: 1,
      triggerChance: 1,
      replacement: false,
    },
    events: [
      {
        id: "old_age_death",
        conditions: [],
        weight: 1,
        maxOccurrences: 1,
        effects: [{ type: "character.die", cause: "old_age" }],
      },
    ],
  },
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
        outcomes: [
          {
            id: "steady_practice",
            conditions: [
              {
                type: "attribute.at_least",
                attribute: "willpower",
                value: 10,
                disturbanceRate: 0.15,
              },
            ],
            effects: [{ type: "cultivation.add", amount: 14 }],
          },
          {
            id: "distracted_practice",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 6 }],
          },
        ],
      },
      {
        id: "cultivation_insight",
        conditions: [
          { type: "age.at_least", value: 10 },
          { type: "flag.exists", key: "has_basic_cultivation_method" },
          {
            type: "attribute.at_least",
            attribute: "intelligence",
            value: 10,
            disturbanceRate: 0.15,
          },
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
        outcomes: [
          {
            id: "endure_training",
            conditions: [
              {
                type: "attribute.at_least",
                attribute: "constitution",
                value: 10,
                disturbanceRate: 0.15,
              },
            ],
            effects: [{ type: "cultivation.add", amount: 3 }],
          },
          {
            id: "barely_finish",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 1 }],
          },
        ],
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
        outcomes: [
          {
            id: "find_inheritance",
            conditions: [
              {
                type: "attribute.at_least",
                attribute: "luck",
                value: 10,
                disturbanceRate: 0.15,
              },
            ],
            effects: [{ type: "cultivation.add", amount: 45 }],
          },
          {
            id: "find_fragments",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 15 }],
          },
        ],
      },
      {
        id: "kind_wanderer",
        conditions: [],
        weight: 20,
        outcomes: [
          {
            id: "receive_guidance",
            conditions: [
              {
                type: "attribute.at_least",
                attribute: "charisma",
                value: 10,
                disturbanceRate: 0.15,
              },
            ],
            effects: [{ type: "cultivation.add", amount: 8 }],
          },
          {
            id: "brief_encounter",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 2 }],
          },
        ],
      },
    ],
  },
] satisfies readonly LifeEventPoolDefinition[]
