import { describe, expect, it } from "vitest"
import { inspectSourceLayout, inspectSourceText } from "./architectureRules.ts"

const rules = (file: string, source: string) => inspectSourceText(file, source).map(item => item.rule)

describe("通用模块边界", () => {
  it.each(["character", "cultivation", "life-events", "resources", "techniques", "rebirth", "world", "rng", "flags", "未来模块"])("%s 内部文件不能被跨域依赖，公开入口可访问", name => {
    expect(rules("src/app/错误.ts", `import type { State } from "../modules/${name}/StateSchema.ts"`)).toEqual(["module-public-boundary"])
    expect(inspectSourceText("src/app/正确.ts", `import { Module } from "../modules/${name}/index.ts"`)).toEqual([])
    expect(inspectSourceText(`src/modules/${name}/Module.ts`, 'import type { State } from "./StateSchema.ts"')).toEqual([])
  })

  it("静态转导出、动态导入、类型表达式、require 与 import-equals 均不能绕过边界", () => {
    const source = [
      'export type { State } from "../rng/StateSchema.ts"',
      'export * from "../rng/Module.ts"',
      'const load = () => import("../rng/Module.ts")',
      'type State = import("../rng/StateSchema.ts").State',
      'const rng = require("../rng/Module.ts")',
      'import rng = require("../rng/Module.ts")',
    ].join("\n")
    expect(rules("src/modules/world/Module.ts", source)).toEqual(Array<string>(6).fill("module-public-boundary"))
  })

  it("相对路径正规化后检查，扩展名省略不能绕过内部边界", () => {
    expect(rules("src/modules/world/Module.ts", 'import { value } from "../world/../rng/StateSchema"')).toEqual(["module-public-boundary"])
    expect(inspectSourceText("src/modules/world/Module.ts", 'import { value } from "../rng/index"')).toEqual([])
  })

  it("所有业务模块禁止依赖 app、UI、Simulator、测试工厂与外部运行库", () => {
    for (const target of ["../../app/createGameRuntime.ts", "../../ui/App.tsx", "../../simulator/cli.ts", "node:fs"]) {
      expect(rules("src/modules/resources/Module.ts", `import { value } from "${target}"`)).toContain("module-dependency-direction")
    }
  })

  it("业务模块允许公开配置入口，禁止平铺和内部配置路径", () => {
    for (const target of ["../../data/resources.ts", "../../data/module/cultivation/cultivation.ts"]) {
      expect(rules("src/modules/resources/Module.ts", `import { config } from "${target}"`)).toEqual(["data-public-boundary"])
    }
    expect(inspectSourceText("src/modules/resources/Module.ts", 'import { config } from "../../data/module/resources/index.ts"')).toEqual([])
  })

  it("Core 外部只访问公开出口；模块测试同样不能深导入其他 Owner", () => {
    expect(rules("src/modules/resources/Module.test.ts", 'import { CoreBus } from "../../core/bus/Module.ts"')).toEqual(["core-public-boundary"])
    expect(rules("src/modules/resources/Module.test.ts", 'import { Module } from "../world/Module.ts"')).toEqual(["module-public-boundary"])
    expect(inspectSourceText("src/modules/resources/Module.test.ts", 'import { createOwnerHarness } from "../../testing/ownerHarness.ts"')).toEqual([])
  })

  it("禁止生产模块使用无法静态检查的加载路径", () => {
    expect(rules("src/modules/resources/Module.ts", 'const load = (path: string) => import(path)')).toEqual(["module-dependency-direction"])
  })
})

describe("Core 与数据依赖方向", () => {
  it("Core 导入、转导出、类型表达式和动态导入均不能依赖游戏层", () => {
    const source = [
      'import { CharacterModule } from "../../modules/character/index.ts"',
      'import type { GameState } from "../../engine/GameState.ts"',
      'export { data } from "../../data/life.ts"',
      'const load = () => import("../../app/createGameRuntime.ts")',
      'type State = import("../../modules/world/index.ts").WorldState',
    ].join("\n")
    expect(rules("src/core/runtime/Module.ts", source)).toEqual(Array<string>(5).fill("core-neutrality"))
    expect(inspectSourceText("src/core/runtime/Module.ts", 'import { issueCommand } from "../contracts/index.ts"')).toEqual([])
  })

  it("允许 Core 集成测试跨层，禁止测试重新使用旧入口", () => {
    expect(inspectSourceText("src/core/runtime/Module.test.ts", 'import { CharacterModule } from "../../modules/character/index.ts"')).toEqual([])
    expect(rules("src/core/runtime/Module.test.ts", 'import { old } from "../../engine/GameState.ts"')).toEqual(["removed-runtime-entry"])
  })

  it("数据只依赖公共契约或同目录数据，不反向依赖装配与界面", () => {
    const file = "src/data/module/resources/index.ts"
    expect(inspectSourceText(file, 'import type { ResourcesConfig } from "../../../modules/resources/index.ts"')).toEqual([])
    expect(inspectSourceText(file, 'export * from "./rows.ts"')).toEqual([])
    for (const target of ["../../../app/createGameRuntime.ts", "../../../ui/App.tsx"]) {
      expect(rules(file, `import { value } from "${target}"`)).toEqual(target.includes("/ui/") ? ["data-dependency-direction", "engine-dependency-direction"] : ["data-dependency-direction"])
    }
  })
})

describe("确定性与环境约束", () => {
  it("核心层的非确定性 API 全部拒绝，注释不误报", () => {
    for (const file of ["src/core/clock/Module.ts", "src/modules/character/Module.ts"]) {
      expect(rules(file, "Math.random(); Date.now(); performance.now()")).toEqual(Array<string>(3).fill("deterministic-engine"))
    }
    expect(inspectSourceText("src/engine/example.ts", "// 禁止 Math.random() 与 window\nexport const x = 1")).toEqual([])
  })

  it("阻止核心层 React 与 DOM", () => {
    const source = 'import React from "react"\nconst roll = Math.random()\nconst now = Date.now()\ndocument.title = String(roll + now)'
    const violations = rules("src/modules/resources/Module.ts", source)
    expect(violations).toContain("engine-no-react")
    expect(violations.filter(rule => rule === "deterministic-engine")).toHaveLength(2)
    expect(violations).toContain("engine-no-dom")
  })

  it("阻止生产核心层依赖 UI/Simulator，允许集成测试", () => {
    const source = 'import { run } from "../simulator/example.ts"'
    expect(rules("src/engine/example.ts", source)).toContain("engine-dependency-direction")
    expect(inspectSourceText("src/engine/example.test.ts", source)).toEqual([])
  })

  it("所有源码禁止网络请求，Simulator 可以使用性能计时", () => {
    expect(rules("src/ui/example.ts", 'fetch("/api"); new XMLHttpRequest(); new WebSocket("ws://example.test")')).toEqual(Array<string>(3).fill("offline-only"))
    expect(inspectSourceText("src/simulator/example.ts", "const startedAt = performance.now()")).toEqual([])
  })
})

describe("目录收口", () => {
  it("旧引擎、系统、reducer 和模块别名入口均拒绝，即使出现在测试", () => {
    for (const target of ["../engine/applyEvent.ts", "../engine/GameEngine.ts", "../systems/world/generateWorld.ts", "../modules/reincarnation/index.ts", "../modules/life/index.ts", "../modules/genesis/index.ts"]) {
      expect(rules("src/app/回归.test.ts", `import { run } from "${target}"`)).toEqual(["removed-runtime-entry"])
    }
  })

  it("无引用的旧文件与平铺配置也会被目录门禁发现", () => {
    expect(inspectSourceLayout(["src/engine/applyEvent.ts", "src/systems/time/TimeSystem.ts", "src/data/resources.ts"]).map(item => item.rule)).toEqual(["removed-source-layout", "removed-source-layout", "data-layout"])
    expect(inspectSourceLayout(["src/data/cultivation.test.ts", "src/data/module/resources/index.ts"])).toEqual([])
  })

  it("每个模块必须有六个契约文件，Core 基础设施同样检查", () => {
    const files = ["Module.ts", "StateSchema.ts", "Command.ts", "Events.ts", "Query.ts", "index.ts"]
    for (const folder of ["src/modules/resources", "src/modules/未来模块", "src/core/clock"]) {
      expect(inspectSourceLayout(files.map(name => `${folder}/${name}`))).toEqual([])
      expect(inspectSourceLayout([`${folder}/Module.ts`])).toHaveLength(5)
    }
    expect(inspectSourceLayout(["src/core/contracts/index.ts"])).toEqual([])
  })
})

it("World 和其他业务模块只能直接读取自己的配置，跨域配置通过公开 Query", () => {
  for (const module of ["world", "resources", "techniques", "cultivation"]) {
    const other = module === "world" ? "techniques" : "world"
    expect(rules(`src/modules/${module}/Module.ts`, `import { config } from "../../data/module/${other}/index.ts"`)).toEqual(["module-dependency-direction"])
  }
})


it("生产入口不能依赖测试装配，旧 Core 转导出同样不能复活", () => {
  expect(rules("src/app/错误.ts", 'import { setup } from "../testing/ownerHarness.ts"')).toEqual(["production-no-testing"])
  for (const target of ["../core/bus/CoreBus.ts", "../core/runtime/Runtime.ts"]) {
    expect(rules("src/app/错误.ts", `import { run } from "${target}"`)).toEqual(["removed-runtime-entry"])
  }
})
