import type { LifeEventPoolDefinition } from "../systems/life-events/LifeEventPoolDefinition.ts"

/**
 * v0.3 内容表：三个事件池（修炼 / 日常 / 奇遇）+ 第一条真实事件链：
 *
 *   云游老道（maxOccurrences 1，只遇一次）
 *     → event.occurred 解锁 老道传法（maxOccurrences 1，传功法）
 *       → technique.active 解锁 潜心修炼 / 偶有所悟 / 坊市购药
 *
 * v0.15 老道传法 按主灵根自动传授对应凡品功法（technique.learn），
 * 首功法自动设为主修；「掌握基础修炼法」flag 临时实现已整体移除，
 * 功法有无以 acquired.techniques 为唯一真相。
 *
 * 偶有所悟 带 cooldown 3，验证冷却机制。
 *
 * v0.6 偶有所悟 追加 attribute.at_least（intelligence 10，
 * 扰动率 0.15），放在 age / 功法条件之后：前置确定性条件失败时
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
 *
 * v0.9 后天资源与自动因果链：杂役磨砺 赚灵石耗气血 →
 *   静养生息（气血 ≤60 时恢复，cooldown）与 坊市购药（功法 + 灵石 ≥20
 *   时换修为，cooldown）由资源状态自动解锁；古迹奇遇 按 Outcome 增声望
 *   → 同道指点（声望 ≥50 时获得修为，cooldown）。resource 条件全部
 *   确定性判定、零 RNG 消耗；资源上下限在 data/resources.ts。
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
        // v0.15：老道按主灵根自动传授对应凡品功法（无玩家选择）。
        // 五分支覆盖五行全集，水灵根分支兼作末位无条件 fallback——
        // 主灵根必属五行，任何命格都恰有一支命中。效果顺序固定：
        // 先学功法（technique.learn，落地后同事件后续修为即按功法倍率
        // 结算），再得传法修为。
        id: "老道传法",
        conditions: [
          { type: "event.occurred", eventId: "云游老道" },
          { type: "technique.none" },
        ],
        maxOccurrences: 1,
        weight: 100,
        outcomes: [
          {
            id: "得授青木引气诀",
            conditions: [{ type: "innate.main_root_is", element: "木" }],
            effects: [
              { type: "technique.learn", techniqueId: "青木引气诀" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
          {
            id: "得授赤炎吐纳法",
            conditions: [{ type: "innate.main_root_is", element: "火" }],
            effects: [
              { type: "technique.learn", techniqueId: "赤炎吐纳法" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
          {
            id: "得授厚土培元功",
            conditions: [{ type: "innate.main_root_is", element: "土" }],
            effects: [
              { type: "technique.learn", techniqueId: "厚土培元功" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
          {
            id: "得授白帝纳气诀",
            conditions: [{ type: "innate.main_root_is", element: "金" }],
            effects: [
              { type: "technique.learn", techniqueId: "白帝纳气诀" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
          {
            id: "得授玄水周天法",
            conditions: [],
            effects: [
              { type: "technique.learn", techniqueId: "玄水周天法" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
        ],
      },
      {
        id: "潜心修炼",
        conditions: [
          { type: "age.at_least", value: 10 },
          { type: "technique.active" },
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
          { type: "technique.active" },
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
      {
        // v0.9 因果链出口之一：声望攒够后，同道主动上门指点换修为。
        // resource.at_least 是确定性条件——资格检查零 RNG 消耗
        id: "同道指点",
        conditions: [{ type: "resource.at_least", resource: "声望", value: 50 }],
        cooldown: 3,
        weight: 30,
        effects: [{ type: "cultivation.add", amount: 12 }],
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
        // v0.9 因果链起点：杂役赚灵石、耗气血——早期事件改变后天资源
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
            effects: [
              { type: "cultivation.add", amount: 3 },
              { type: "resource.change", resource: "灵石", amount: 4 },
              { type: "resource.change", resource: "气血", amount: -4 },
            ],
          },
          {
            id: "勉强完成",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 1 },
              { type: "resource.change", resource: "灵石", amount: 2 },
              { type: "resource.change", resource: "气血", amount: -6 },
            ],
          },
        ],
      },
      {
        // v0.9：气血较低时自动休养（resource.at_most 确定性门槛 + cooldown）
        id: "静养生息",
        conditions: [{ type: "resource.at_most", resource: "气血", value: 60 }],
        cooldown: 2,
        weight: 50,
        effects: [{ type: "resource.change", resource: "气血", amount: 15 }],
      },
      {
        // v0.9：灵石 + 功法齐备时自动购药换修为（消耗型因果链出口）
        id: "坊市购药",
        conditions: [
          { type: "technique.active" },
          { type: "resource.at_least", resource: "灵石", value: 20 },
        ],
        cooldown: 3,
        weight: 40,
        effects: [
          { type: "resource.change", resource: "灵石", amount: -20 },
          { type: "cultivation.add", amount: 15 },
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
        // v0.9：Outcome 声望分化——好运者名动一方，运拙者小有耳闻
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
            effects: [
              { type: "cultivation.add", amount: 45 },
              { type: "resource.change", resource: "声望", amount: 20 },
            ],
          },
          {
            id: "只得残篇",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 15 },
              { type: "resource.change", resource: "声望", amount: 5 },
            ],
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
