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
    // Core 只依赖自身协议与基础设施；类型导入、转导出和动态导入同样受约束。
    const dependency =
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) ? node.moduleSpecifier :
        ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
          ? node.arguments[0] : undefined
    if (file.startsWith("src/core/") && productionFile && dependency !== undefined) {
      const moduleName = ts.isStringLiteral(dependency) ? dependency.text : null
      const target = moduleName?.startsWith(".")
        ? posix.normalize(posix.join(posix.dirname(file), moduleName)) : null
      if (target === null || !target.startsWith("src/core/")) {
        violations.push(violation(sourceFile, node, "core-neutrality", "Core 只能依赖自身公开协议与基础设施，不能导入游戏规则或外部运行环境"))
      }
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

export function inspectSourceTree(repositoryRoot: string): ArchitectureViolation[] {
  const sourceRoot = resolve(repositoryRoot, "src")
  return collectSourcePaths(sourceRoot).flatMap((absolutePath) => {
    const file = relative(repositoryRoot, absolutePath)
    return inspectSourceText(file, readFileSync(absolutePath, "utf8"))
  })
}
