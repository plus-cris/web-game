import {
  parseSimulationValidationArgs,
  resolveSimulationExitCode,
  runSimulationValidation,
} from "./simulator/validation/SimulationValidationCli.ts"

/**
 * CLI 入口保持轻薄：解析 → 执行 → stdout JSON → 派生退出码。
 * 退出码约定：
 * - 0：正常输出（含 check 检查通过）
 * - 1：check 检查失败（先完整输出 JSON，再以 exitCode 标记）
 * - 2：参数 / 程序错误（错误信息进 stderr）
 * 使用 process.exitCode 而非 process.exit()，保证 stdout 先完整落盘。
 */
function main(): void {
  try {
    const options = parseSimulationValidationArgs(process.argv.slice(2))
    const result = runSimulationValidation(options)
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    process.exitCode = resolveSimulationExitCode(result)
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 2
  }
}

main()
