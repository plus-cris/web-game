import { describe, expect, it } from "vitest"
import { inspectSourceText } from "./architectureRules.ts"

describe("inspectSourceText", () => {
  it("生产入口不得接回旧参考引擎，测试仍可运行基线对照", () => {
    const source = 'const load = () => import("../testing/legacy/GameEngine.ts")'
    expect(inspectSourceText("src/app/createGameRuntime.ts", source).map(({ rule }) => rule))
      .toEqual(["production-no-test-code"])
    expect(inspectSourceText("src/app/createGameRuntime.test.ts", source)).toEqual([])
  })

  it("跨模块只允许从公开入口导入", () => {
    const file = "src/modules/life/Module.ts"
    const source = [
      'import type { CharacterState } from "../character/StateSchema.ts"',
      'export { emitEvent } from "../../core/contracts/event.ts"',
      'type Ref = import("../world/Module.ts").WorldModule',
      'import { flagSet } from "../flags/index.ts"',
      'import { state } from "./StateSchema.ts"',
    ].join("\n")
    expect(inspectSourceText(file, source).map(({ rule }) => rule))
      .toEqual(["module-public-api", "module-public-api", "module-public-api"])
  })

  it("Core 禁止通过导入、类型引用或转导出耦合游戏模块与旧引擎", () => {
    const source = [
      'import { LifeModule } from "../../modules/life/index.ts"',
      'import type { GameState } from "../../engine/GameState.ts"',
      'export { data } from "../../data/life.ts"',
      'const load = () => import("../../app/createGameRuntime.ts")',
    ].join("\n")
    expect(inspectSourceText("src/core/runtime/Module.ts", source).map((item) => item.rule))
      .toEqual(["core-neutrality", "core-neutrality", "core-neutrality", "core-neutrality"])
    expect(inspectSourceText("src/core/runtime/Module.test.ts", source)).toEqual([])
  })

  it("Core 允许自身协议依赖，确定性规则覆盖新目录", () => {
    expect(inspectSourceText("src/core/runtime/Module.ts", 'import { issueCommand } from "../contracts/index.ts"')).toEqual([])
    for (const file of ["src/core/clock/Module.ts", "src/modules/life/Module.ts"]) {
      expect(inspectSourceText(file, "Math.random(); Date.now(); performance.now()").map((item) => item.rule))
        .toEqual(["deterministic-engine", "deterministic-engine", "deterministic-engine"])
    }
  })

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
