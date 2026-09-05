import { runSimulationGate, runVerifySimulationCli } from "./simulator/validation/SimulationGate.ts"

/**
 * verify:simulation CLI 入口：双目标 commit Check → 精简 JSON 摘要 → 派生退出码。
 * 退出码约定：
 * - 0：full-life 与 character-genesis 的 commit Check 全部通过
 * - 1：任一目标存在 failed 检查（stdout 先完整落盘摘要，再标记退出码）
 * - 2：程序错误（错误信息进 stderr）
 * 使用 process.exitCode 而非 process.exit()，保证 stdout 不被截断。
 */
runVerifySimulationCli({
  runGate: runSimulationGate,
  writeOut: (text) => {
    process.stdout.write(text)
  },
  writeErr: (text) => {
    process.stderr.write(text)
  },
  setExitCode: (code) => {
    process.exitCode = code
  },
})
