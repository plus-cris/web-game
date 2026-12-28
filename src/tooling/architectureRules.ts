import { readdirSync, readFileSync } from "node:fs"
import { relative, resolve, posix } from "node:path"
import ts from "typescript"

export interface ArchitectureViolation {
  readonly file: string
  readonly line: number
  readonly rule: string
  readonly message: string
}

const ENGINE_ROOTS = ["src/core/", "src/modules/", "src/engine/", "src/systems/", "src/data/"] as const

function isEngineLayer(file: string): boolean {
  return ENGINE_ROOTS.some((root) => file.startsWith(root))
}

function locationOf(sourceFile: ts.SourceFile, node: ts.Node): number {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
}

function violation(
  sourceFile: ts.SourceFile,
  node: ts.Node,
  rule: string,
  message: string,
): ArchitectureViolation {
  return { file: sourceFile.fileName, line: locationOf(sourceFile, node), rule, message }
}

function propertyAccessName(node: ts.Node): string | null {
  if (!ts.isPropertyAccessExpression(node) || !ts.isIdentifier(node.expression)) {
    return null
  }
  return `${node.expression.text}.${node.name.text}`
}

/** 使用 TypeScript AST 检查真实语法节点，避免注释中的规则说明造成误报。 */
export function inspectSourceText(file: string, sourceText: string): ArchitectureViolation[] {
  const sourceFile = ts.createSourceFile(
    file,
    sourceText,
    ts.ScriptTarget.ES2022,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const violations: ArchitectureViolation[] = []
  const engineLayer = isEngineLayer(file)
  const productionFile = !file.endsWith(".test.ts") && !file.endsWith(".test.tsx")

  const visit = (node: ts.Node): void => {
    // 同时检查静态导入、转导出、import()、import type 和 require/import-equals。
    const dependency =
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) ? node.moduleSpecifier :
      ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) ? node.argument.literal :
      ts.isExternalModuleReference(node) ? node.expression :
      ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
        || (ts.isIdentifier(node.expression) && node.expression.text === "require")) ? node.arguments[0] : undefined
    if (dependency !== undefined) {
      const target = ts.isStringLiteralLike(dependency)
        ? (dependency.text.startsWith(".")
          ? posix.normalize(posix.join(posix.dirname(file), dependency.text)) : dependency.text)
        : null
      const sourceModule = /^src\/modules\/([^/]+)\//.exec(file)?.[1]
      const targetModule = target === null ? undefined : /^src\/modules\/([^/]+)(?:\/|$)/.exec(target)?.[1]
      const publicModule = target !== null && /^src\/modules\/[^/]+\/index(?:\.[cm]?[jt]sx?)?$/.test(target)
      const publicData = target !== null && /^src\/data\/module\/[^/]+\/index(?:\.[cm]?[jt]sx?)?$/.test(target)
      let rule: string | undefined
      let message = ""
      if (productionFile && file.startsWith("src/core/") && (target === null || !target.startsWith("src/core/"))) {
        rule = "core-neutrality"; message = "Core 只能依赖自身协议与基础设施"
      } else if (target !== null && (target.startsWith("src/engine/") || target.startsWith("src/systems/")
        || target === "src/core/bus/CoreBus.ts" || target === "src/core/runtime/Runtime.ts"
        || /^src\/modules\/(reincarnation|genesis|life)(?:\/|$)/.test(target))) {
        rule = "removed-runtime-entry"; message = "旧架构入口已移除，使用模块公开出口和 app Runtime"
      } else if (productionFile && !file.startsWith("src/testing/") && target?.startsWith("src/testing/")) {
        rule = "production-no-testing"; message = "生产代码不能依赖测试工厂或测试装配"
      } else if (targetModule !== undefined && targetModule !== sourceModule && !publicModule) {
        rule = "module-public-boundary"; message = "跨模块只能依赖目标模块的 index.ts 公开出口"
      } else if (target !== null && target.startsWith("src/core/") && !file.startsWith("src/core/") && target !== "src/core/index.ts") {
        rule = "core-public-boundary"; message = "Core 外部只能依赖 core/index.ts 公开协议"
      } else if (target !== null && target.startsWith("src/data/")
        && !file.startsWith(posix.dirname(target) + "/") && !publicData) {
        rule = "data-public-boundary"; message = "数据消费者只能依赖 data/module/<module>/index.ts"
      } else if (productionFile && sourceModule !== undefined
        && !(targetModule === sourceModule || publicModule || (publicData && target === `src/data/module/${sourceModule}/index.ts`) || target === "src/core/index.ts")) {
        rule = "module-dependency-direction"; message = "业务模块只能依赖自身文件、Core / 模块公开 API 和数据入口"
      } else if (productionFile && file.startsWith("src/data/")
        && !(publicModule || publicData || (target !== null && target.startsWith(posix.dirname(file) + "/")))) {
        rule = "data-dependency-direction"; message = "数据层只能依赖模块公开契约或数据文件，不能反向依赖 app / UI / Simulator"
      }
      if (rule !== undefined) violations.push(violation(sourceFile, node, rule, message))
    }

    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const moduleName = node.moduleSpecifier.text
      if (engineLayer && (moduleName === "react" || moduleName.startsWith("react/"))) {
        violations.push(
          violation(sourceFile, node, "engine-no-react", "引擎、系统与数据层不得导入 React"),
        )
      }
      if (engineLayer && (moduleName === "react-dom" || moduleName.startsWith("react-dom/"))) {
        violations.push(
          violation(sourceFile, node, "engine-no-react", "引擎、系统与数据层不得导入 React DOM"),
        )
      }
      if (
        engineLayer &&
        productionFile &&
        (/(?:^|\/)ui(?:\/|$)/.test(moduleName) || /(?:^|\/)simulator(?:\/|$)/.test(moduleName))
      ) {
        violations.push(
          violation(sourceFile, node, "engine-dependency-direction", "核心层不得依赖 UI 或 Simulator"),
        )
      }
    }

    if (ts.isCallExpression(node)) {
      const called = propertyAccessName(node.expression)
      if (
        engineLayer &&
        (called === "Math.random" || called === "Date.now" || called === "performance.now")
      ) {
        violations.push(
          violation(sourceFile, node, "deterministic-engine", `核心层禁止调用 ${called}`),
        )
      }
      if (ts.isIdentifier(node.expression) && node.expression.text === "fetch") {
        violations.push(
          violation(sourceFile, node, "offline-only", "项目禁止发起 fetch 网络请求"),
        )
      }
    }

    if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === "XMLHttpRequest" || node.expression.text === "WebSocket")
    ) {
      violations.push(
        violation(sourceFile, node, "offline-only", `项目禁止使用 ${node.expression.text}`),
      )
    }

    if (
      engineLayer &&
      ts.isIdentifier(node) &&
      (node.text === "window" || node.text === "document")
    ) {
      violations.push(
        violation(sourceFile, node, "engine-no-dom", `核心层禁止访问 ${node.text}`),
      )
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return violations
}

function collectSourcePaths(directory: string): string[] {
  const paths: string[] = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) {
      paths.push(...collectSourcePaths(path))
    } else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))) {
      paths.push(path)
    }
  }
  return paths
}

/** 模块契约文件与目录布局门禁，支持用路径清单做独立回归。 */
export function inspectSourceLayout(paths: readonly string[]): ArchitectureViolation[] {
  const violations: ArchitectureViolation[] = []
  const modules = new Set<string>()
  for (const file of paths) {
    const match = /^(src\/modules\/[^/]+|src\/core\/(?:bus|clock|runtime))\//.exec(file)
    if (match) modules.add(match[1]!)
    if (file.startsWith("src/engine/") || file.startsWith("src/systems/")
      || file === "src/core/bus/CoreBus.ts" || file === "src/core/runtime/Runtime.ts"
      || /^src\/modules\/(reincarnation|genesis|life)\//.test(file)) {
      violations.push({ file, line: 1, rule: "removed-source-layout", message: "旧架构文件不能重新加入源码树" })
    }
    if (file.startsWith("src/data/") && !file.includes("/module/") && !/\.test\.tsx?$/.test(file)) {
      violations.push({ file, line: 1, rule: "data-layout", message: "生产配置必须位于 data/module/<module>/" })
    }
  }
  const available = new Set(paths)
  for (const directory of modules) {
    for (const name of ["Module.ts", "StateSchema.ts", "Command.ts", "Events.ts", "Query.ts", "index.ts"]) {
      const file = `${directory}/${name}`
      if (!available.has(file)) violations.push({ file, line: 1, rule: "module-contract-files", message: `模块缺少必需文件 ${name}` })
    }
  }
  return violations
}

export function inspectSourceTree(repositoryRoot: string): ArchitectureViolation[] {
  const sourceRoot = resolve(repositoryRoot, "src")
  const paths = collectSourcePaths(sourceRoot)
  return [
    ...inspectSourceLayout(paths.map(path => relative(repositoryRoot, path))),
    ...paths.flatMap((absolutePath) => inspectSourceText(relative(repositoryRoot, absolutePath), readFileSync(absolutePath, "utf8"))),
  ]
}
