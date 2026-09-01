import { performance } from "node:perf_hooks"
import {
  formatSimulationCliOutput,
  parseSimulationCliArgs,
  runCharacterGenesisSimulation,
  runFullLifeSimulation,
} from "./simulator/cli.ts"

function main(): void {
  const options = parseSimulationCliArgs(process.argv.slice(2))
  const startedAt = performance.now()
  const report =
    options.scenario === "full-life"
      ? runFullLifeSimulation(options)
      : runCharacterGenesisSimulation(options)
  const durationMs = performance.now() - startedAt

  console.log(formatSimulationCliOutput(options, report, {
    durationMs,
    runsPerSecond: durationMs === 0 ? 0 : (report.runs * 1_000) / durationMs,
  }))
}

main()
