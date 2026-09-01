import { deriveSimulationSeed, MAX_SIMULATION_RUNS } from "./seed.ts"
import type { SimulationOptions, SimulationReport, SimulationRunContext } from "./SimulationTypes.ts"

export function runSimulation<TConfig, TSample, TResult>(
  options: SimulationOptions<TConfig, TSample, TResult>,
): SimulationReport<TResult> {
  const { scenario, config, runs, seed, aggregator } = options
  if (!Number.isSafeInteger(runs) || runs <= 0) {
    throw new RangeError(`runs 必须为正安全整数，收到 ${runs}`)
  }
  if (runs > MAX_SIMULATION_RUNS) {
    throw new RangeError(`runs 必须不超过 ${MAX_SIMULATION_RUNS}，收到 ${runs}`)
  }

  const aggregate = aggregator.create()
  for (let runIndex = 0; runIndex < runs; runIndex++) {
    const context: SimulationRunContext = {
      runIndex,
      seed: deriveSimulationSeed(seed, runIndex),
    }
    const sample = scenario.run(context, config)
    aggregator.add(aggregate, sample, context)
  }

  const result = aggregator.finalize === undefined
    ? aggregate
    : aggregator.finalize(aggregate)

  return {
    scenarioId: scenario.id,
    runs,
    seed,
    result,
  }
}
