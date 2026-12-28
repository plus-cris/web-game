import { afterEach } from "vitest"
import { setImmediate } from "node:timers/promises"

// 完整人生模拟是同步CPU任务。测试之间交还事件循环，让Vitest回传完成状态；
// 不改变任何模拟步骤、样本量、断言或错误处理。
afterEach(async () => { await setImmediate() })
