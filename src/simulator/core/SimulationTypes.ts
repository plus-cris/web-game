export interface SimulationRunContext {
  readonly runIndex: number
  readonly seed: number
}

export interface SimulationScenario<TConfig, TSample> {
  readonly id: string
  run(context: SimulationRunContext, config: TConfig): TSample
}

export interface SimulationAggregator<TSample, TResult> {
  create(): TResult
  add(state: TResult, sample: TSample, context: SimulationRunContext): void
  finalize?(state: TResult): TResult
}

export interface SimulationOptions<TConfig, TSample, TResult> {
  scenario: SimulationScenario<TConfig, TSample>
  config: TConfig
  runs: number
  seed: string
  aggregator: SimulationAggregator<TSample, TResult>
}

export interface SimulationReport<TResult> {
  scenarioId: string
  runs: number
  seed: string
  result: TResult
}

