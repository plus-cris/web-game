import { describe, expect, it } from "vitest"
import { parseSimulationValidationArgs } from "./SimulationValidationCli.ts"

describe("parseSimulationValidationArgs", () => {
  it("解析三种正式验收模式", () => {
    expect(parseSimulationValidationArgs(["golden"])).toEqual({
      mode: "golden",
      runs: undefined,
      seed: undefined,
      lifeSeed: undefined,
      limit: undefined,
    })
    expect(parseSimulationValidationArgs(["balance", "--runs", "10000", "--seed", "v16"])).toMatchObject({
      mode: "balance",
      runs: 10000,
      seed: "v16",
    })
    expect(parseSimulationValidationArgs(["anomalies", "--limit", "4"])).toMatchObject({
      mode: "anomalies",
      limit: 4,
    })
  })

  it("解析 golden 单局 seed", () => {
    expect(parseSimulationValidationArgs(["golden", "--life-seed", "314159"]).lifeSeed).toBe(
      314159,
    )
  })

  it("拒绝缺失模式、未知参数和非法整数", () => {
    expect(() => parseSimulationValidationArgs([])).toThrow(/首个参数/)
    expect(() => parseSimulationValidationArgs(["unknown"])).toThrow(/首个参数/)
    expect(() => parseSimulationValidationArgs(["balance", "--wat"])).toThrow(/未知参数/)
    expect(() => parseSimulationValidationArgs(["balance", "--runs", "1.5"])).toThrow(
      /安全整数/,
    )
  })
})
