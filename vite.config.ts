import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"

/**
 * 前端构建配置。测试默认保持 node 环境（既有游戏逻辑测试不变），
 * UI 组件测试在文件头用 `@vitest-environment jsdom` 单独声明。
 */
export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist" },
  // 完整人生包含逐行动战斗；限制并发并为两批完整模拟保留足够执行时间。
  test: { environment: "node", maxWorkers: 2, testTimeout: 120000, hookTimeout: 120000, setupFiles: ["./src/testing/testScheduler.ts"] },
})
