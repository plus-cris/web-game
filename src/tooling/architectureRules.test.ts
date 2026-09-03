import { describe, expect, it } from "vitest"
import { inspectSourceText } from "./architectureRules.ts"

describe("inspectSourceText", () => {
  it("允许核心层在注释中说明禁用 API，不产生文本误报", () => {
    expect(
      inspectSourceText("src/engine/example.ts", "// 禁止 Math.random() 与 window\nexport const x = 1"),
    ).toEqual([])
  })

  it("阻止核心层 React、DOM 与非种子随机源", () => {
    const source = [
      'import React from "react"',
      "const roll = Math.random()",
      "const now = Date.now()",
      "document.title = String(roll + now)",
    ].join("\n")
    const rules = inspectSourceText("src/systems/example.ts", source).map((item) => item.rule)

    expect(rules).toContain("engine-no-react")
    expect(rules.filter((rule) => rule === "deterministic-engine")).toHaveLength(2)
    expect(rules).toContain("engine-no-dom")
  })

  it("阻止生产核心层依赖 UI/Simulator，但允许跨层集成测试", () => {
    const source = 'import { run } from "../simulator/example.ts"'
    expect(inspectSourceText("src/engine/example.ts", source)).toMatchObject([
      { rule: "engine-dependency-direction" },
    ])
    expect(inspectSourceText("src/engine/example.test.ts", source)).toEqual([])
  })

  it("阻止任何源码使用网络请求 API", () => {
    const violations = inspectSourceText(
      "src/ui/example.ts",
      'fetch("/api"); new XMLHttpRequest(); new WebSocket("ws://example.test")',
    )
    expect(violations.map((item) => item.rule)).toEqual([
      "offline-only",
      "offline-only",
      "offline-only",
    ])
  })

  it("允许 simulator 使用 performance 计时", () => {
    expect(
      inspectSourceText("src/simulator/example.ts", "const startedAt = performance.now()"),
    ).toEqual([])
  })
})
