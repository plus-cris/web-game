import {
  parseSimulationValidationArgs,
  runSimulationValidation,
} from "./simulator/validation/SimulationValidationCli.ts"

function main(): void {
  const options = parseSimulationValidationArgs(process.argv.slice(2))
  const result = runSimulationValidation(options)
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
}

main()
