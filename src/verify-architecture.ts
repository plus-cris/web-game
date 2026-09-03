import { inspectSourceTree } from "./tooling/architectureRules.ts"

function main(): void {
  const violations = inspectSourceTree(process.cwd())
  if (violations.length === 0) {
    process.stdout.write("架构检查通过\n")
    return
  }

  for (const item of violations) {
    process.stderr.write(`${item.file}:${item.line} [${item.rule}] ${item.message}\n`)
  }
  process.exitCode = 1
}

main()
