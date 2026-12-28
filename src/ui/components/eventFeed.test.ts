import { describe, expect, it } from "vitest"
import type { LifeEventPoolDefinition } from "../../modules/life-events/index.ts"
import type { LogEntry } from "../session/GameSession.ts"
import { buildEventFeed, formatConditionBrief } from "./eventFeed.ts"

const testPools: readonly LifeEventPoolDefinition[] = [
  {
    id: "日常",
    order: 1,
    conditions: [],
    selection: { draws: 1 },
    events: [
      {
        id: "平淡的一天",
        description: "山间云卷云舒，无波无澜。",
        weight: 10,
        conditions: [],
        effects: [],
      },
      {
        id: "潜心修炼",
        description: "静室调息，运转周天。",
        weight: 10,
        conditions: [{ type: "technique.active" }],
        outcomes: [
          {
            id: "定力稳固",
            conditions: [{ type: "attribute.at_least", attribute: "willpower", value: 10, disturbanceRate: 0.15 }],
            effects: [
              { type: "cultivation.add", amount: 16 },
              { type: "resource.change", resource: "真气", amount: 5 },
            ],
          },
          {
            id: "寻常吐纳",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 8 }],
          },
        ],
      },
      {
        id: "杂役磨砺",
        description: "担水劈柴，磨炼筋骨。",
        weight: 10,
        conditions: [],
        outcomes: [
          {
            id: "勤勉劳作",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 6 },
              { type: "resource.change", resource: "灵石", amount: 6 },
              { type: "resource.change", resource: "气血", amount: -4 },
            ],
          },
        ],
      },
      {
        id: "演武入门",
        description: "择一兵器初窥门径。",
        weight: 10,
        conditions: [{ type: "technique.active" }],
        outcomes: [
          {
            id: "金灵演剑",
            conditions: [{ type: "innate.main_root_is", element: "金" }],
            effects: [
              { type: "inventory.add_item", itemId: "青钢灵剑", amount: 1 },
              { type: "inventory.equip_item", itemId: "青钢灵剑" },
            ],
          },
          {
            id: "水灵演镖",
            conditions: [],
            effects: [],
          },
        ],
      },
    ],
  },
]

describe("buildEventFeed 事件单行聚合", () => {
  it("平淡的一天折叠为单行并显示无事发生与 debug 直出详情", () => {
    const log: readonly LogEntry[] = [
      { seq: 0, kind: "life_event.triggered", text: "平淡的一天" },
    ]
    const rows = buildEventFeed(log, testPools)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.summary).toBe("平淡度日，无事发生")
    expect(rows[0]?.debugDetail).toBe("平淡的一天 条件无 直出 无数值变化")
  })

  it("多分支与多效果事件折叠为单行，主描述简洁、debug 详情含条件/分支/精确数值", () => {
    const log: readonly LogEntry[] = [
      { seq: 0, kind: "life_event.triggered", text: "潜心修炼" },
      { seq: 1, kind: "life_event.outcome_resolved", text: "潜心修炼：定力稳固" },
      { seq: 2, kind: "cultivation.gained", text: "修为 +16" },
      { seq: 3, kind: "resource.changed", text: "真气 +5（现有 15）" },
      { seq: 4, kind: "life_event.triggered", text: "杂役磨砺" },
      { seq: 5, kind: "life_event.outcome_resolved", text: "杂役磨砺：勤勉劳作" },
      { seq: 6, kind: "cultivation.gained", text: "修为 +6" },
      { seq: 7, kind: "resource.changed", text: "灵石 +6（现有 6）" },
      { seq: 8, kind: "resource.changed", text: "气血 -4（现有 96）" },
    ]
    const rows = buildEventFeed(log, testPools)
    expect(rows).toHaveLength(2)

    expect(rows[0]?.summary).toBe("潜心修炼，修为少量增加，真气充盈")
    expect(rows[0]?.debugDetail).toBe("潜心修炼 条件意志≥10 定力稳固分支 修为+16 真气+5")
    expect(rows[0]?.kinds).toEqual(["life_event.triggered", "life_event.outcome_resolved", "cultivation.gained", "resource.changed"])

    expect(rows[1]?.summary).toBe("杂役磨砺，修为少量增加，气血略损，略得灵石")
    expect(rows[1]?.debugDetail).toBe("杂役磨砺 条件无 勤勉劳作分支 修为+6 气血-4 灵石+6")
  })

  it("普通事件后的手动换装独立成行，含 equip_item 的事件则自动归并", () => {
    const log: readonly LogEntry[] = [
      { seq: 0, kind: "life_event.triggered", text: "平淡的一天" },
      { seq: 1, kind: "inventory.equipment_changed", text: "穿戴装备：青钢灵剑" },
      { seq: 2, kind: "life_event.triggered", text: "演武入门" },
      { seq: 3, kind: "life_event.outcome_resolved", text: "演武入门：金灵演剑" },
      { seq: 4, kind: "inventory.item_acquired", text: "获得青钢灵剑 ×1（现有 1）" },
      { seq: 5, kind: "inventory.equipment_changed", text: "穿戴装备：青钢灵剑" },
    ]
    const rows = buildEventFeed(log, testPools)
    expect(rows).toHaveLength(3)
    expect(rows[0]?.summary).toBe("平淡度日，无事发生")
    expect(rows[1]?.summary).toBe("穿戴装备：青钢灵剑")
    expect(rows[1]?.debugDetail).toBeNull()
    expect(rows[2]?.summary).toBe("演武入门，获得「青钢灵剑」")
    expect(rows[2]?.debugDetail).toBe("演武入门 条件主灵根=金 金灵演剑分支 获得青钢灵剑×1 穿戴青钢灵剑")
  })

  it("服丹、突破与历练独立聚合为单行，不会并入上一条人生事件", () => {
    const log: readonly LogEntry[] = [
      { seq: 0, kind: "life_event.triggered", text: "平淡的一天" },
      { seq: 1, kind: "inventory.consumable_used", text: "使用回春散（剩余 0）" },
      { seq: 2, kind: "resource.changed", text: "气血 +35（现有 95）" },
      { seq: 3, kind: "cultivation.breakthrough_attempted", text: "尝试突破至炼气初期" },
      { seq: 4, kind: "cultivation.stage_advanced", text: "晋升炼气初期" },
      { seq: 5, kind: "exploration.started", text: "前往历练，挑战青风妖狼（炼气前期）" },
      { seq: 6, kind: "battle.resolved", text: "遭遇战斗，正在播放战报" },
      { seq: 7, kind: "exploration.completed", text: "击败青风妖狼：修为 +12" },
      { seq: 8, kind: "cultivation.gained", text: "修为 +12" },
    ]
    const rows = buildEventFeed(log, testPools)
    expect(rows).toHaveLength(4)
    expect(rows[0]?.summary).toBe("平淡度日，无事发生")
    expect(rows[1]?.summary).toBe("服用「回春散」，气血回复")
    expect(rows[1]?.debugDetail).toContain("气血+35")
    expect(rows[2]?.summary).toBe("突破成功，晋升炼气初期")
    expect(rows[3]?.summary).toBe("击败青风妖狼，修为少量增加")
    expect(rows[3]?.debugDetail).toContain("修为+12")
  })

  it("支持突破与寿元新条件格式化，并将小境界突破事件折叠为单行", () => {
    expect(formatConditionBrief({ type: "breakthrough.ready", kind: "phase" })).toBe("小境界修为已满")
    expect(formatConditionBrief({ type: "breakthrough.ready", kind: "stage" })).toBe("大境界修为已满")
    expect(formatConditionBrief({ type: "life.remaining_years_under", years: 3 })).toBe("剩余寿元<3年")
    expect(formatConditionBrief({ type: "sect.joined" })).toBe("已入宗门")
    expect(formatConditionBrief({ type: "sect.none" })).toBe("散修无宗")
    expect(formatConditionBrief({ type: "sect.is", sectId: "太虚剑宗" })).toBe("宗门=太虚剑宗")
    expect(formatConditionBrief({ type: "pagoda.at_least", floor: 9 })).toBe("试炼塔≥9层")

    const poolsWithPhase: readonly LifeEventPoolDefinition[] = [
      ...testPools,
      {
        id: "修炼",
        order: 20,
        conditions: [],
        selection: { draws: 1 },
        events: [
          {
            id: "小境界突破",
            description: "叩开下一重小境界关隘。",
            weight: 120,
            conditions: [{ type: "breakthrough.ready", kind: "phase" }],
            outcomeResolution: "phase_breakthrough_appraisal",
            outcomes: [
              { id: "破境大成", conditions: [], effects: [] },
              { id: "顺遂破境", conditions: [], effects: [] },
              { id: "勉强冲关", conditions: [], effects: [] },
              { id: "冲关受阻", conditions: [], effects: [] },
            ],
          },
        ],
      },
    ]
    const log: readonly LogEntry[] = [
      { seq: 0, kind: "life_event.triggered", text: "小境界突破" },
      { seq: 1, kind: "life_event.outcome_resolved", text: "小境界突破：破境大成" },
      { seq: 2, kind: "cultivation.breakthrough_attempted", text: "尝试突破至炼气中期" },
      { seq: 3, kind: "cultivation.phase_advanced", text: "晋升炼气中期" },
      { seq: 4, kind: "cultivation.gained", text: "修为 +18" },
      { seq: 5, kind: "resource.changed", text: "真气 +15（现有 45）" },
    ]
    const rows = buildEventFeed(log, poolsWithPhase)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.summary).toBe("小境界突破，晋升炼气中期，修为少量增加，真气充盈")
    expect(rows[0]?.debugDetail).toContain("条件小境界修为已满")
    expect(rows[0]?.debugDetail).toContain("破境大成分支")
    expect(rows[0]?.debugDetail).toContain("晋升炼气中期")
  })
})
