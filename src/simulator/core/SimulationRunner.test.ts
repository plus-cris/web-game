import { describe, expect, it } from "vitest"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { runSimulation } from "./SimulationRunner.ts"
import { MAX_SIMULATION_RUNS } from "./seed.ts"
import type {
  SimulationAggregator,
  SimulationRunContext,
  SimulationScenario,
} from "./SimulationTypes.ts"

interface IndexSample {
  runIndex: number
  seed: number
}

interface IndexAggregate {
  count: number
  runIndexSum: number
  finalized: boolean
}

const indexScenario: SimulationScenario<{ offset: number }, IndexSample> = {
  id: "index-scenario",
  run(context, config) {
    return { runIndex: context.runIndex + config.offset, seed: context.seed }
  },
}

const indexAggregator: SimulationAggregator<IndexSample, IndexAggregate> = {
  create: () => ({ count: 0, runIndexSum: 0, finalized: false }),
  add(state, sample) {
    state.count++
    state.runIndexSum += sample.runIndex
  },
  finalize(state) {
    state.finalized = true
    return state
  },
}

describe("runSimulation", () => {
  it("按 Scenario → Aggregator 流程生成完整报告", () => {
    const report = runSimulation({
      scenario: indexScenario,
      config: { offset: 10 },
      runs: 3,
      seed: "master-a",
      aggregator: indexAggregator,
    })

    expect(report).toEqual({
      scenarioId: "index-scenario",
      runs: 3,
      seed: "master-a",
      result: { count: 3, runIndexSum: 33, finalized: true },
    })
  })

  it("runs=100 时 Scenario 恰好运行 100 次", () => {
    let calls = 0
    const scenario: SimulationScenario<undefined, number> = {
      id: "count-runs",
      run() {
        calls++
        return calls
      },
    }

    runSimulation({
      scenario,
      config: undefined,
      runs: 100,
      seed: "count",
      aggregator: {
        create: () => ({ count: 0 }),
        add: (state) => { state.count++ },
      },
    })

    expect(calls).toBe(100)
  })

  it("每个 run 收到互不相同的派生 seed", () => {
    const seenSeeds = new Set<number>()
    const scenario: SimulationScenario<undefined, number> = {
      id: "seed-isolation",
      run(context) {
        seenSeeds.add(context.seed)
        return context.seed
      },
    }

    runSimulation({
      scenario,
      config: undefined,
      runs: 100,
      seed: "isolation",
      aggregator: {
        create: () => ({ count: 0 }),
        add: (state) => { state.count++ },
      },
    })

    expect(seenSeeds.size).toBe(100)
  })

  it("相同 scenario/config/runs/master seed 的 result 完全相同", () => {
    const scenario: SimulationScenario<{ max: number }, number> = {
      id: "deterministic-rng",
      run(context, config) {
        return new SeededRandom(context.seed).int(0, config.max)
      },
    }
    const aggregator: SimulationAggregator<number, { count: number; sum: number }> = {
      create: () => ({ count: 0, sum: 0 }),
      add(state, sample) {
        state.count++
        state.sum += sample
      },
    }
    const options = { scenario, config: { max: 1_000_000 }, runs: 500, seed: "same", aggregator }

    expect(runSimulation(options).result).toEqual(runSimulation(options).result)
  })

  it("不同 master seed 在足够多随机样本下产生不同 result", () => {
    const scenario: SimulationScenario<undefined, number> = {
      id: "different-master",
      run(context) {
        return new SeededRandom(context.seed).int(0, 1_000_000)
      },
    }
    const aggregator: SimulationAggregator<number, { sum: number }> = {
      create: () => ({ sum: 0 }),
      add: (state, sample) => { state.sum += sample },
    }
    const common = { scenario, config: undefined, runs: 500, aggregator }

    expect(runSimulation({ ...common, seed: "master-a" }).result).not.toEqual(
      runSimulation({ ...common, seed: "master-b" }).result,
    )
  })

  it("通过增量 Aggregator 得到结果，不要求保存 Sample 数组", () => {
    const scenario: SimulationScenario<undefined, { payload: number[] }> = {
      id: "streaming",
      run(context) {
        return { payload: [context.runIndex] }
      },
    }
    const report = runSimulation({
      scenario,
      config: undefined,
      runs: 1_000,
      seed: "stream",
      aggregator: {
        create: () => ({ count: 0, checksum: 0 }),
        add(state, sample) {
          state.count++
          state.checksum += sample.payload[0] ?? 0
        },
      },
    })

    expect(report.result).toEqual({ count: 1_000, checksum: 499_500 })
    expect("samples" in report).toBe(false)
  })

  it("Scenario 抛错时 fail fast，不跳过失败 run", () => {
    let calls = 0
    const scenario: SimulationScenario<undefined, number> = {
      id: "fail-fast",
      run(context) {
        calls++
        if (context.runIndex === 2) {
          throw new Error("run failed")
        }
        return context.runIndex
      },
    }

    expect(() => runSimulation({
      scenario,
      config: undefined,
      runs: 10,
      seed: "failure",
      aggregator: {
        create: () => ({ count: 0 }),
        add: (state) => { state.count++ },
      },
    })).toThrow("run failed")
    expect(calls).toBe(3)
  })

  it("finalize 可以返回 null，不会被初始聚合状态覆盖", () => {
    const aggregator: SimulationAggregator<number, { count: number } | null> = {
      create: () => ({ count: 0 }),
      add(state) {
        if (state !== null) {
          state.count++
        }
      },
      finalize: () => null,
    }

    const report = runSimulation({
      scenario: {
        id: "nullable-finalize",
        run: (context) => context.runIndex,
      },
      config: undefined,
      runs: 3,
      seed: "nullable",
      aggregator,
    })

    expect(report.result).toBeNull()
  })

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "拒绝非法 runs：%s",
    (runs) => {
      expect(() => runSimulation({
        scenario: indexScenario,
        config: { offset: 0 },
        runs,
        seed: "invalid",
        aggregator: indexAggregator,
      })).toThrow("runs 必须为正安全整数")
    },
  )

  it("拒绝超出 32 位独立 seed 空间的 runs", () => {
    expect(() => runSimulation({
      scenario: indexScenario,
      config: { offset: 0 },
      runs: MAX_SIMULATION_RUNS + 1,
      seed: "too-many-runs",
      aggregator: indexAggregator,
    })).toThrow("不超过")
  })

  it("SimulationReport 可直接 JSON 序列化并还原为纯数据", () => {
    const report = runSimulation({
      scenario: indexScenario,
      config: { offset: 0 },
      runs: 3,
      seed: "json",
      aggregator: indexAggregator,
    })

    expect(JSON.parse(JSON.stringify(report))).toEqual(report)
  })
})
