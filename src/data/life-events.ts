import type { LifeEventPoolDefinition } from "../systems/life-events/LifeEventPoolDefinition.ts"

/**
 * v0.3 内容表：三个事件池（修炼 / 日常 / 奇遇）+ 第一条真实事件链：
 *
 *   云游老道（maxOccurrences 1，只遇一次）
 *     → event.occurred 解锁 老道传法（maxOccurrences 1，传功法）
 *       → flag 掌握基础修炼法 解锁 潜心修炼 / 偶有所悟
 *
 * 偶有所悟 带 cooldown 3，验证冷却机制。
 *
 * v0.6 偶有所悟 追加 attribute.at_least（intelligence 10，
 * 扰动率 0.15），放在 age / 功法 flag 之后：前置确定性条件失败时
 * 不消耗智力判定 RNG（RNG 消耗模式由数据声明的条件顺序决定）。
 *
 * v0.5 新增 终局 池（order 0，全表最高优先级）：
 * 寿命条件放 Pool 层——未寿尽的年份条件短路、零 RNG 消耗；
 * 寿终年份恰好消耗两次 RNG（triggerChance 的 chance roll + 单候选
 * 抽取的 next roll），不为「必定死亡」开免随机特例（RNG 契约不变）。
 * character.died 落地后 TickResolver 立即终止本 tick。
 *
 * v0.7 将四条既有事件迁移为非阻塞自动 Outcome：体质/幸运/魅力/意志
 * 均以 value 10、disturbanceRate 0.15 判定，失败走末位无条件 fallback。
 * 数据表须 satisfies 显式表类型（AGENTS.md §3c）。
 */
export const LIFE_EVENT_POOLS = [
  {
    id: "终局",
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
        id: "寿终正寝",
        conditions: [],
        weight: 1,
        maxOccurrences: 1,
        effects: [{ type: "character.die", cause: "寿尽" }],
      },
    ],
  },
  {
    id: "修炼",
    order: 20,
    conditions: [],
    selection: { draws: 1, triggerChance: 1, replacement: false },
    events: [
      {
        id: "老道传法",
        conditions: [
          { type: "event.occurred", eventId: "云游老道" },
          { type: "flag.not_exists", key: "掌握基础修炼法" },
        ],
        maxOccurrences: 1,
        weight: 100,
        effects: [
          { type: "flag.set", key: "掌握基础修炼法" },
          { type: "cultivation.add", amount: 20 },
        ],
      },
      {
        id: "潜心修炼",
        conditions: [
          { type: "age.at_least", value: 10 },
          { type: "flag.exists", key: "掌握基础修炼法" },
        ],
        weight: 80,
        outcomes: [
          {
            id: "心无旁骛",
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
            id: "心神不宁",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 6 }],
          },
        ],
      },
      {
        id: "偶有所悟",
        conditions: [
          { type: "age.at_least", value: 10 },
          { type: "flag.exists", key: "掌握基础修炼法" },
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
    id: "日常",
    order: 30,
    conditions: [],
    selection: { draws: 1, triggerChance: 1, replacement: false },
    events: [
      {
        id: "平淡的一天",
        conditions: [],
        weight: 70,
        effects: [],
      },
      {
        id: "杂役磨砺",
        conditions: [],
        weight: 30,
        outcomes: [
          {
            id: "坚持磨炼",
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
            id: "勉强完成",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 1 }],
          },
        ],
      },
    ],
  },
  {
    id: "奇遇",
    order: 40,
    conditions: [],
    selection: { draws: 1, triggerChance: 0.2, replacement: false },
    events: [
      {
        id: "云游老道",
        conditions: [{ type: "age.at_least", value: 10 }],
        maxOccurrences: 1,
        weight: 50,
        effects: [{ type: "flag.set", key: "遇见云游老道" }],
      },
      {
        id: "古迹奇遇",
        conditions: [{ type: "age.at_least", value: 10 }],
        weight: 30,
        outcomes: [
          {
            id: "获得传承",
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
            id: "只得残篇",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 15 }],
          },
        ],
      },
      {
        id: "萍水相逢",
        conditions: [],
        weight: 20,
        outcomes: [
          {
            id: "得到指点",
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
            id: "擦肩而过",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 2 }],
          },
        ],
      },
    ],
  },
] satisfies readonly LifeEventPoolDefinition[]
