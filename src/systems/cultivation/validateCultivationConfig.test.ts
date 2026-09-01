import { describe, expect, it } from "vitest"
import { validateCultivationConfig } from "./validateCultivationConfig.ts"
import type {
  CultivationConfig,
  CultivationNodeDefinition,
} from "./cultivation.types.ts"

/** 独立节点常量：避免 noUncheckedIndexedAccess 下的索引访问类型问题 */
const ROOT_NODE = {
  id: "fanren:root",
  stage: "fanren",
  phase: null,
  requiredExp: 100,
  next: "qi:chuqi",
  majorBreakthroughRate: 0.9,
} satisfies CultivationNodeDefinition

const CHUQI_NODE = {
  id: "qi:chuqi",
  stage: "qi",
  phase: "chuqi",
  requiredExp: 200,
  next: "qi:zhongqi",
} satisfies CultivationNodeDefinition

const APEX_NODE = {
  id: "qi:zhongqi",
  stage: "qi",
  phase: "zhongqi",
  requiredExp: null,
  next: null,
} satisfies CultivationNodeDefinition

/** 最小合法配置：单节点链，用于逐项破坏校验规则 */
const VALID_CONFIG = {
  stages: [
    { id: "fanren", name: "凡人", phases: [] },
    { id: "qi", name: "炼气", phases: ["chuqi", "zhongqi"] },
  ],
  nodes: [ROOT_NODE, CHUQI_NODE, APEX_NODE],
  entryNodeId: "fanren:root",
} satisfies CultivationConfig

function mutate(patch: Partial<CultivationConfig>): CultivationConfig {
  return { ...VALID_CONFIG, ...patch }
}

describe("validateCultivationConfig", () => {
  it("合法配置返回空错误列表", () => {
    expect(validateCultivationConfig(VALID_CONFIG)).toEqual([])
  })

  it("entryNodeId 不存在 ⇒ 报错", () => {
    const errors = validateCultivationConfig(mutate({ entryNodeId: "ghost" }))
    expect(errors.some((e) => e.includes("entry"))).toBe(true)
  })

  it("next 指向不存在的节点 ⇒ 报错", () => {
    const errors = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [
        {
          id: "fanren:root",
          stage: "fanren",
          phase: null,
          requiredExp: 100,
          next: "void",
          majorBreakthroughRate: 0.9,
        },
        ...VALID_CONFIG.nodes.slice(1),
      ],
    })
    expect(errors.some((e) => e.includes("void"))).toBe(true)
  })

  it("node.stage 不在 stages 表中 ⇒ 报错", () => {
    const errors = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [
        {
          id: "fanren:root",
          stage: "mortal",
          phase: null,
          requiredExp: 100,
          next: "qi:chuqi",
          majorBreakthroughRate: 0.9,
        },
        ...VALID_CONFIG.nodes.slice(1),
      ],
    })
    expect(errors.some((e) => e.includes("mortal"))).toBe(true)
  })

  it("无 phase 的 stage 却带了 phase ⇒ 报错", () => {
    const errors = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [
        {
          id: "fanren:root",
          stage: "fanren",
          phase: "chuqi",
          requiredExp: 100,
          next: "qi:chuqi",
          majorBreakthroughRate: 0.9,
        },
        ...VALID_CONFIG.nodes.slice(1),
      ],
    })
    expect(errors.some((e) => e.includes("phase"))).toBe(true)
  })

  it("phase 不属于所在 stage 的 phase 表 ⇒ 报错", () => {
    const errors = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [
        ...VALID_CONFIG.nodes.slice(0, 2),
        {
          id: "qi:zhongqi",
          stage: "qi",
          phase: "dayuanman",
          requiredExp: null,
          next: null,
        },
      ],
    })
    expect(errors.some((e) => e.includes("dayuanman"))).toBe(true)
  })

  it("requiredExp 为负数 ⇒ 报错", () => {
    const errors = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [
        {
          id: "fanren:root",
          stage: "fanren",
          phase: null,
          requiredExp: -1,
          next: "qi:chuqi",
          majorBreakthroughRate: 0.9,
        },
        ...VALID_CONFIG.nodes.slice(1),
      ],
    })
    expect(errors.some((e) => e.includes("requiredExp"))).toBe(true)
  })

  it("majorBreakthroughRate 越界（>1 或 <0）⇒ 报错", () => {
    const over = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [
        {
          id: "fanren:root",
          stage: "fanren",
          phase: null,
          requiredExp: 100,
          next: "qi:chuqi",
          majorBreakthroughRate: 1.5,
        },
        ...VALID_CONFIG.nodes.slice(1),
      ],
    })
    expect(over.some((e) => e.includes("majorBreakthroughRate"))).toBe(true)

    const under = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [
        {
          id: "fanren:root",
          stage: "fanren",
          phase: null,
          requiredExp: 100,
          next: "qi:chuqi",
          majorBreakthroughRate: -0.1,
        },
        ...VALID_CONFIG.nodes.slice(1),
      ],
    })
    expect(under.some((e) => e.includes("majorBreakthroughRate"))).toBe(true)
  })

  it("跨 stage 突破缺少 majorBreakthroughRate ⇒ 报错", () => {
    const errors = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [
        { id: "fanren:root", stage: "fanren", phase: null, requiredExp: 100, next: "qi:chuqi" },
        ...VALID_CONFIG.nodes.slice(1),
      ],
    })
    expect(errors.some((e) => e.includes("majorBreakthroughRate"))).toBe(true)
  })

  it("同 stage 的 phase 突破携带 majorBreakthroughRate ⇒ 报错（字段对 phase 突破无效）", () => {
    const errors = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [
        ROOT_NODE,
        { ...CHUQI_NODE, majorBreakthroughRate: 0.5 },
        APEX_NODE,
      ],
    })
    expect(errors.some((e) => e.includes("qi:chuqi"))).toBe(true)
  })

  it("节点 id 重复 ⇒ 报错", () => {
    const errors = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [ROOT_NODE, ROOT_NODE, CHUQI_NODE, APEX_NODE],
    })
    expect(errors.some((e) => e.includes("重复"))).toBe(true)
  })

  it("next 链成环 ⇒ 报错", () => {
    const errors = validateCultivationConfig({
      ...VALID_CONFIG,
      nodes: [
        {
          id: "fanren:root",
          stage: "fanren",
          phase: null,
          requiredExp: 100,
          next: "qi:chuqi",
          majorBreakthroughRate: 0.9,
        },
        {
          id: "qi:chuqi",
          stage: "qi",
          phase: "chuqi",
          requiredExp: 200,
          next: "fanren:root",
        },
      ],
    })
    expect(errors.some((e) => e.includes("环"))).toBe(true)
  })
})
