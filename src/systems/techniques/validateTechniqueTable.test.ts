import { describe, expect, it } from "vitest"
import { TECHNIQUE_TABLE } from "../../data/techniques.ts"
import type { Element } from "../../engine/CharacterProfile.ts"
import type {
  TechniqueDefinition,
  TechniqueTableConfig,
} from "../../engine/techniques/technique.types.ts"
import { validateTechniqueTable } from "./validateTechniqueTable.ts"

const ELEMENTS = ["木", "火", "土", "金", "水"] as const satisfies readonly Element[]

function definition(overrides: Partial<TechniqueDefinition> = {}): TechniqueDefinition {
  return {
    id: "测试功法",
    name: "测试功法",
    grade: "凡品",
    element: "木",
    cultivationSpeedBonusBps: 1000,
    baseSpeedCapBps: 15000,
    ...overrides,
  }
}

type RowOverrides = Partial<Record<Element, TechniqueDefinition>>

/**
 * 五行各一本、映射一一五行对齐的最小合法表。
 * 校验规则要求映射功法五行与键一致——单本功法不可能满足五行映射，
 * 因此合法表的最小规模就是五行各一本（这正是测试要锁定的语义）。
 * rows 覆盖特定行的定义（映射键自动指向该行 id），
 * mapOverrides 单独破坏映射（引用未知功法等场景）。
 */
function tableWith(
  rows: RowOverrides = {},
  mapOverrides: Partial<Record<Element, string>> = {},
): TechniqueTableConfig {
  const techniques: TechniqueDefinition[] = []
  const map: Record<Element, string> = {
    木: "",
    火: "",
    土: "",
    金: "",
    水: "",
  }
  for (const element of ELEMENTS) {
    const id = `测试${element}功法`
    const row = rows[element] ?? definition({ id, name: id, element })
    techniques.push(row)
    map[element] = row.id
  }
  return {
    techniques,
    mainRootTechniqueByElement: { ...map, ...mapOverrides },
  }
}

describe("validateTechniqueTable（v0.15）", () => {
  it("生产功法表合法（空错误列表）", () => {
    expect(validateTechniqueTable(TECHNIQUE_TABLE)).toEqual([])
  })

  it("五行各一本、映射一一五行对齐的最小表合法", () => {
    expect(validateTechniqueTable(tableWith())).toEqual([])
  })

  it("空 ID / 空名称被拒绝", () => {
    const errors = validateTechniqueTable(
      tableWith({
        木: definition({ id: "" }),
        火: definition({ name: "" }),
      }),
    )
    expect(errors.some((message) => message.includes("id 必须为非空字符串"))).toBe(true)
    expect(errors.some((message) => message.includes("name 必须为非空字符串"))).toBe(true)
  })

  it("ID 重复被拒绝", () => {
    expect(
      validateTechniqueTable(
        tableWith({
          木: definition({ id: "同名功法", name: "同名功法" }),
          火: definition({ id: "同名功法", name: "同名功法", element: "火" }),
        }),
      ).some((message) => message.includes("id 重复")),
    ).toBe(true)
  })

  it("非法品级被拒绝（运行期注入绕过字面量联合类型）", () => {
    // 收窄依据：模拟 as / JSON 注入的越域品级——类型层不合法，只能整体双断言进表
    const broken = { ...definition(), grade: "仙品" } as unknown as TechniqueDefinition
    expect(
      validateTechniqueTable(tableWith({ 木: broken })).some((message) =>
        message.includes("grade 非法"),
      ),
    ).toBe(true)
  })

  it("非法五行被拒绝", () => {
    const broken = { ...definition(), element: "雷" } as unknown as TechniqueDefinition
    expect(
      validateTechniqueTable(tableWith({ 木: broken })).some((message) =>
        message.includes("element 非法"),
      ),
    ).toBe(true)
  })

  it.each([
    { label: "负加成", broken: definition({ cultivationSpeedBonusBps: -1 }), fragment: "必须为非负安全整数" },
    { label: "小数加成", broken: definition({ cultivationSpeedBonusBps: 1.5 }), fragment: "必须为非负安全整数" },
    { label: "零上限", broken: definition({ baseSpeedCapBps: 0 }), fragment: "必须为正安全整数" },
    { label: "NaN 上限", broken: definition({ baseSpeedCapBps: Number.NaN }), fragment: "必须为正安全整数" },
  ] as const)("非法 BPS 字段（$label）被拒绝", ({ broken, fragment }) => {
    expect(
      validateTechniqueTable(tableWith({ 木: broken })).some((message) =>
        message.includes(fragment),
      ),
    ).toBe(true)
  })

  it("主灵根映射缺项被拒绝（Record 运行期注入绕过类型层）", () => {
    const broken = {
      techniques: tableWith().techniques,
      // 收窄依据：故意缺 水 键模拟 as / JSON 注入的不完整映射
      mainRootTechniqueByElement: {
        木: "测试木功法",
        火: "测试火功法",
        土: "测试土功法",
        金: "测试金功法",
      } as TechniqueTableConfig["mainRootTechniqueByElement"],
    }
    expect(
      validateTechniqueTable(broken).some((message) => message.includes("缺少 水 项")),
    ).toBe(true)
  })

  it("映射引用未知功法被拒绝", () => {
    expect(
      validateTechniqueTable(tableWith({}, { 木: "不存在功法" })).some((message) =>
        message.includes("引用未知功法"),
      ),
    ).toBe(true)
  })

  it("映射功法五行与键不一致被拒绝", () => {
    // 木键映射到另一本土功法：即使功法本身合法也拒绝
    expect(
      validateTechniqueTable(
        tableWith({ 木: definition({ id: "错位功法", name: "错位功法", element: "土" }) }),
      ).some((message) => message.includes("与键不一致")),
    ).toBe(true)
  })

  it("错误按声明顺序收集：多个坏项一次全报", () => {
    const errors = validateTechniqueTable(
      tableWith({
        木: definition({ id: "a", name: "a", cultivationSpeedBonusBps: -5 }),
        火: definition({ id: "b", name: "b", element: "火", baseSpeedCapBps: 0 }),
      }),
    )
    expect(errors).toHaveLength(2)
    expect(errors[0]).toContain("功法 a")
    expect(errors[1]).toContain("功法 b")
  })
})
