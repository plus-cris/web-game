import { issueCommand } from "../core/index.ts"
import { battleReveal } from "../modules/battle/index.ts"
import { battleContinue } from "./BattleRuntime.ts"
import type { GameRuntime, PublicGameEvent } from "./createGameRuntime.ts"
/** 无界面消费者直接播放全部已有事实，仍由生产命令完成续接。 */
export function completeBattleReports(runtime: GameRuntime): PublicGameEvent[] {
 const events: PublicGameEvent[] = []
 while (runtime.getSnapshot().battle?.report) {
  runtime.dispatch(issueCommand(battleReveal, { all: true }))
  events.push(...runtime.dispatch(issueCommand(battleContinue, undefined)).events)
 }
 return events
}
export function advanceAndComplete(runtime: GameRuntime, ticks: number) {
 const before = runtime.getSnapshot().time.ticks
 const first = runtime.advanceTicks(ticks)
 const events = [...first.events, ...completeBattleReports(runtime)]
 const snapshot = runtime.getSnapshot()
 return { ...first, events, snapshot, executedTicks: snapshot.time.ticks - before }
}
