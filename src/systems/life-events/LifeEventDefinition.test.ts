import { describe, expect, it } from "vitest"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"

describe("LifeEventDefinition 互斥结构", () => {
  it("允许直接 effects（包括空数组）与 outcomes 分支两种结构", () => {
    const direct = {
      id: "direct",
      conditions: [],
      weight: 1,
      effects: [],
    } satisfies LifeEventDefinition
    const branched = {
      id: "branched",
      conditions: [],
      weight: 1,
      outcomes: [{ id: "fallback", conditions: [], effects: [] }],
    } satisfies LifeEventDefinition

    expect(direct.effects).toEqual([])
    expect(branched.outcomes[0]?.effects).toEqual([])
  })

  it("类型层拒绝 effects/outcomes 同时存在或同时缺失", () => {
    // @ts-expect-error LifeEvent 必须在 effects 与 outcomes 中二选一
    const both: LifeEventDefinition = {
      id: "both",
      conditions: [],
      weight: 1,
      effects: [],
      outcomes: [{ id: "fallback", conditions: [], effects: [] }],
    }
    // @ts-expect-error LifeEvent 不允许同时缺少 effects 与 outcomes
    const neither: LifeEventDefinition = {
      id: "neither",
      conditions: [],
      weight: 1,
    }

    expect(both.id).toBe("both")
    expect(neither.id).toBe("neither")
  })
})
