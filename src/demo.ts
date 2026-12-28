import { calendarFromTicks, TICKS_PER_YEAR } from "./core/index.ts"
/**
 * CLI 调试入口：跑一段 10 岁 → 寿终的人生模拟，按事件池分组输出。
 * console 输出只存在于本文件——引擎层不负责任何 UI 文案。
 *
 * v0.5：注入小型寿元配置演示完整终局——寿终正寝 触发、
 * character.died 落地、死亡后人生流立即截止。
 *
 * v0.12：寿元由「基数 + 随机偏移 + 体质加成」结算；演示用配置将
 * 偏移与体质系数归零，锁定 26 岁 ⇒ 输出稳定可 diff。
 *
 * v0.8：领域值（eventId / poolId / 死因 / flag key）已是中文，
 * 表现层直接展示领域值，不再维护 ID → 文案映射。
 *
 * 运行：npm run demo
 */
import { runLifeSimulation } from "./simulator/scenarios/life/runLifeSimulation.ts"
import { createNewGame } from "./app/createNewGame.ts"
import { RuntimeGame } from "./app/RuntimeGame.ts"
import { LIFE_EVENT_POOLS } from "./data/module/life-events/index.ts"
import type { DomainEvent } from "./app/GameEvent.ts"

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
      lines.push(event.eventId)
      lastEventLine = lines.length - 1
    } else if (event.type === "character.died") {
      lines.push(
        `    ── 角色死亡：${event.cause}，享年 ${event.age} 岁（第 ${event.atYear} 年）`,
      )
    } else if (event.type === "flag.set") {
      lines.push(`    flag ${event.key} = true`)
    } else if (event.type === "flag.unset") {
      lines.push(`    flag ${event.key} = false`)
    } else if (event.type === "cultivation.gained" && lastEventLine >= 0) {
      const line = lines[lastEventLine]
      if (line !== undefined) {
        // v0.14：非中性倍率时标注 基础值×倍率⇒实际值（×1 不加噪音）
        const gain = event.multiplierBps === 10000
          ? `+${event.amount}`
          : `+${event.amount}（${event.baseAmount} × ${(event.multiplierBps / 10000).toFixed(3)}）`
        lines[lastEventLine] = `${line} 修为 ${gain}`
      }
    } else if (event.type === "resource.changed" && lastEventLine >= 0) {
      const line = lines[lastEventLine]
      // 实际变化 = before → after（appliedDelta）；申请被截断时另行标注
      const applied = event.appliedDelta
      const sign = applied >= 0 ? `+${applied}` : `${applied}`
      const clamped =
        applied !== event.requestedDelta ? `（申请 ${event.requestedDelta} 截断为 ${applied}）` : ""
      if (line !== undefined) {
        lines[lastEventLine] = `${line} ${event.resource} ${event.before}→${event.after}（${sign}）${clamped}`
      }
    }
  }
  return lines
}

function main(): void {
  // 演示用小型寿元：锁定 26 岁 ⇒ 从 10 岁起的第 17 年触发终局
  // （偏移与体质系数归零，只演示终局链路本身）
  // 经生产工厂投胎：seed 决定命格与寿元，人生 RNG 从投胎结束处延续
  const base = createNewGame({
    seed: 20260901,
    life: { baseLifespan: 26, randomOffsetMin: 0, randomOffsetMax: 0, constitutionFactor: 0 },
  })
  const initialState = {
    ...base,
    time: calendarFromTicks(10 * TICKS_PER_YEAR),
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
    .map(([eventId, occurrence]) => `${eventId}×${occurrence.count}@${occurrence.lastTriggeredSeason}`)
  const flags = Object.entries(finalState.flags)
    .filter(([, value]) => value)
    .map(([key]) => key)

  const cultivation = finalState.player.cultivation
  const resources = finalState.player.acquired.resources
  // v0.13：一局一次的世界事实（投胎链抽取，整局不变）
  console.log(`—— 世界：${finalState.world.qiConcentrationId} × ${finalState.world.backgroundId}`)
  console.log(
    `—— 模拟结束：${finalState.player.age} 岁，${cultivation.stage}${cultivation.phase ? `·${cultivation.phase}` : ""}，修为 ${cultivation.exp}，seed=20260901`,
  )
  console.log(
    `—— 后天资源：气血 ${resources["气血"]} / 灵石 ${resources["灵石"]} / 声望 ${resources["声望"]} / 真气 ${resources["真气"]}`,
  )
  const death = finalState.player.life.death
  if (death !== null) {
    console.log(
      `—— 终局：${death.cause}，享年 ${death.age} 岁（第 ${death.atYear} 年）`,
    )
  } else {
    console.log("—— 终局：尚存活（模拟年限内未寿终）")
  }
  console.log(`—— 事件历史：${history.join("，") || "无"}`)
  console.log(`—— flags：${flags.join("，") || "无"}`)

  // v0.4：人生模拟结束后，玩家尝试一次手动突破（凡人 → 炼气 演示）
  // v0.5：若角色已死亡，此处演示终局命令封锁（GAME_ALREADY_ENDED）
  const engine = new RuntimeGame(finalState)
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
