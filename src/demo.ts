/**
 * CLI 调试入口：跑一段 10 岁 → 20 岁的人生模拟。
 * console 输出只存在于本文件——引擎层不负责任何 UI 文案。
 *
 * 运行：npm run demo
 */
import { runSimulation } from "./simulator/SimulationRunner.ts"
import { createInitialState } from "./engine/GameState.ts"

/** 演示层的文案映射，属于表现层，不进引擎 */
const EVENT_LABELS: Record<string, string> = {
  basic_cultivation: "潜心修炼",
  cultivation_insight: "偶有所悟",
}

function renderYear(age: number, eventId: string, amount: number, total: number): string {
  return `${age}岁 ${eventId.padEnd(22)}（${EVENT_LABELS[eventId] ?? "未知事件"}）修为 +${amount}，累计 ${total}`
}

function main(): void {
  const initialState = {
    ...createInitialState(20260901),
    time: { year: 10 },
    player: { id: "player", age: 10, cultivation: 0 },
  }

  const { finalState, events } = runSimulation({ initialState, years: 10 })

  let age = initialState.player.age
  let currentEventId = ""
  let cultivation = 0
  const lines: string[] = []

  for (const event of events) {
    switch (event.type) {
      case "time.advanced":
        age = event.to
        break
      case "life_event.triggered":
        currentEventId = event.eventId
        break
      case "cultivation.gained":
        cultivation += event.amount
        lines.push(renderYear(age, currentEventId, event.amount, cultivation))
        break
      case "command.rejected":
        lines.push(`!! 指令被拒绝：${event.reason}`)
        break
    }
  }

  for (const line of lines) {
    console.log(line)
  }
  console.log(
    `—— 模拟结束：${finalState.player.age} 岁，修为 ${finalState.player.cultivation}，seed=20260901`,
  )
}

main()
