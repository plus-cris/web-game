/**
 * CLI 调试入口：跑一段 10 岁 → 寿终的人生模拟，按事件池分组输出。
 * console 输出只存在于本文件——引擎层不负责任何 UI 文案。
 *
 * v0.5：注入小型 LifeConfig（lifespan 26）演示完整终局——
 * old_age_death 触发、character.died 落地、死亡后人生流立即截止。
 *
 * 运行：npm run demo
 */
import { runLifeSimulation } from "./simulator/scenarios/life/runLifeSimulation.ts"
import { createNewGame } from "./systems/genesis/createNewGame.ts"
import { GameEngine } from "./engine/GameEngine.ts"
import { LIFE_EVENT_POOLS } from "./data/life-events.ts"
import type { DeathCause } from "./engine/GameState.ts"
import type { DomainEvent } from "./engine/DomainEvent.ts"

/** 演示层的文案映射，属于表现层，不进引擎 */
const EVENT_LABELS: Record<string, string> = {
  basic_cultivation: "潜心修炼",
  cultivation_insight: "偶有所悟",
  ordinary_day: "平淡的一天",
  arduous_chore: "杂役磨砺",
  ancient_encounter: "古迹奇遇",
  kind_wanderer: "萍水相逢",
  meet_old_taoist: "云游老道",
  old_taoist_teaches_method: "老道传法",
  old_age_death: "寿终正寝",
}

/** 死因文案：终局展示用（引擎只给机器可读 cause） */
const DEATH_CAUSE_LABELS: Record<DeathCause, string> = {
  old_age: "寿终而亡",
}

/** eventId → poolId：表现层从静态内容表反查分组，DomainEvent 流保持纯净 */
const POOL_OF_EVENT = new Map(
  LIFE_EVENT_POOLS.flatMap((pool) => pool.events.map((event) => [event.id, pool.id] as const)),
)

function renderYear(age: number, yearEvents: readonly DomainEvent[]): string[] {
  const lines = [`${age}岁`]
  let currentPool = ""
  let lastEventLine = -1

  for (const event of yearEvents) {
    if (event.type === "life_event.triggered") {
      const pool = POOL_OF_EVENT.get(event.eventId) ?? "unknown"
      if (pool !== currentPool) {
        lines.push(`[${pool}]`)
        currentPool = pool
      }
      lines.push(`${event.eventId}（${EVENT_LABELS[event.eventId] ?? "未知事件"}）`)
      lastEventLine = lines.length - 1
    } else if (event.type === "character.died") {
      lines.push(
        `    ── 角色死亡：${DEATH_CAUSE_LABELS[event.cause] ?? event.cause}，享年 ${event.age} 岁（第 ${event.atYear} 年）`,
      )
    } else if (event.type === "flag.set") {
      lines.push(`    flag ${event.key} = true`)
    } else if (event.type === "flag.unset") {
      lines.push(`    flag ${event.key} = false`)
    } else if (event.type === "cultivation.gained" && lastEventLine >= 0) {
      const line = lines[lastEventLine]
      if (line !== undefined) {
        lines[lastEventLine] = `${line} 修为 +${event.amount}`
      }
    }
  }
  return lines
}

function main(): void {
  // 演示用小型寿命：26 岁 ⇒ 从 10 岁起的第 17 年触发终局
  // 经生产工厂投胎：seed 决定命格，人生 RNG 从投胎结束处延续
  const base = createNewGame({ seed: 20260901, life: { lifespan: 26 } })
  const initialState = {
    ...base,
    time: { year: 10 },
    player: { ...base.player, age: 10 },
  }

  const { finalState, events } = runLifeSimulation({ initialState, years: 30 })

  const years: { age: number; events: DomainEvent[] }[] = []
  for (const event of events) {
    if (event.type === "time.advanced") {
      years.push({ age: event.to, events: [] })
    } else {
      years[years.length - 1]?.events.push(event)
    }
  }

  const lines: string[] = []
  for (const year of years) {
    lines.push(...renderYear(year.age, year.events))
    lines.push("")
  }

  console.log(lines.join("\n"))

  const history = Object.entries(finalState.eventHistory.occurrences)
    .sort()
    .map(([eventId, occurrence]) => `${eventId}×${occurrence.count}@${occurrence.lastTriggeredAt}`)
  const flags = Object.entries(finalState.flags)
    .filter(([, value]) => value)
    .map(([key]) => key)

  const cultivation = finalState.player.cultivation
  console.log(
    `—— 模拟结束：${finalState.player.age} 岁，${cultivation.stage}${cultivation.phase ? `·${cultivation.phase}` : ""}，修为 ${cultivation.exp}，seed=20260901`,
  )
  const death = finalState.player.life.death
  if (death !== null) {
    console.log(
      `—— 终局：${DEATH_CAUSE_LABELS[death.cause] ?? death.cause}，享年 ${death.age} 岁（第 ${death.atYear} 年）`,
    )
  } else {
    console.log("—— 终局：尚存活（模拟年限内未寿终）")
  }
  console.log(`—— 事件历史：${history.join("，") || "无"}`)
  console.log(`—— flags：${flags.join("，") || "无"}`)

  // v0.4：人生模拟结束后，玩家尝试一次手动突破（fanren → lianqi 演示）
  // v0.5：若角色已死亡，此处演示终局命令封锁（GAME_ALREADY_ENDED）
  const engine = new GameEngine(finalState)
  const breakthrough = engine.dispatch({ type: "cultivation.breakthrough" })
  for (const event of breakthrough.events) {
    if (event.type === "cultivation.breakthrough_attempted") {
      console.log(`—— 突破尝试：${event.fromStage} → ${event.toStage}（exp ${event.exp} / 需 ${event.requiredExp}）`)
    } else if (event.type === "cultivation.stage_advanced") {
      console.log(`—— 突破成功：进入 ${event.toStage}${event.toPhase ? `·${event.toPhase}` : ""}`)
    } else if (event.type === "cultivation.breakthrough_failed") {
      console.log("—— 突破失败：修为无损，择日再试")
    } else if (event.type === "command.rejected") {
      console.log(`—— 突破被拒（${event.code ?? "UNCODED"}）：${event.reason}`)
    }
  }
}

main()
