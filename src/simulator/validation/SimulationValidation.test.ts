import { describe, expect, it } from "vitest"
import {
  collectBalanceValidation,
  collectGoldenValidation,
  collectNoTechniqueAnomalies,
} from "./SimulationValidation.ts"

describe("SimulationValidation", () => {
  it("golden：同配置得到完全相同的纯数据快照", () => {
    const options = { lifeSeed: 314159, runs: 3, seed: "golden-test" }
    const a = collectGoldenValidation(options)
    const b = collectGoldenValidation(options)

    expect(a).toEqual(b)
    expect(a.singleRun.eventHash).toMatch(/^[a-f0-9]{64}$/)
    expect(a.singleRun.eventHash).toBe("408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d")
    expect(a.aggregate.runs).toBe(3)
    expect(() => JSON.stringify(a)).not.toThrow()
  })

  it("balance：使用生产 full-life Runner 并保留请求的 runs/seed", () => {
    const report = collectBalanceValidation({ runs: 3, seed: "balance-test" })

    expect(report.kind).toBe("balance")
    expect(report.runs).toBe(3)
    expect(report.seed).toBe("balance-test")
    expect(report.result.total).toBe(3)
  })

  it("anomalies：结果确定、记录实际扫描数且不超过 limit", () => {
    const options = { runs: 5, seed: "anomaly-test", limit: 2 }
    const a = collectNoTechniqueAnomalies(options)
    const b = collectNoTechniqueAnomalies(options)

    expect(a).toEqual(b)
    expect(a.requestedRuns).toBe(5)
    expect(a.scannedRuns).toBeLessThanOrEqual(5)
    expect(a.matches.length).toBeLessThanOrEqual(2)
  })

  it("拒绝非法 runs/limit，不静默修正", () => {
    expect(() => collectGoldenValidation({ runs: 0 })).toThrow(RangeError)
    expect(() => collectBalanceValidation({ runs: 1.5 })).toThrow(RangeError)
    expect(() => collectNoTechniqueAnomalies({ runs: 1, limit: -1 })).toThrow(RangeError)
  })
})
