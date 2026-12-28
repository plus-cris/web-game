import { it, expect, vi, afterEach } from "vitest"
import { GameSession } from "./GameSession.ts"
import type { GameRuntimeRestoreState } from "../../app/createGameRuntime.ts"
import { createGameRuntime } from "../../app/createGameRuntime.ts"
import { BASE_BATTLE_STATS } from "../../data/module/battle/index.ts"
import type { LifeEventPoolDefinition } from "../../modules/life-events/index.ts"
const pools: readonly LifeEventPoolDefinition[] = [{ id: "战", order: 0, conditions: [], selection: { draws: 1 }, events: [{ id: "遇敌", conditions: [], maxOccurrences: 1, weight: 1, effects: [{ type: "battle.encounter", enemyId: "敌", victory: [{ type: "resource.change", resource: "灵石", amount: 7 }] }] }] }]
const factory = (restore?: GameRuntimeRestoreState) => createGameRuntime({ ...(restore ? { restore } : { seed: 1 }), pools, battle: { enemies: { 敌: { id: "enemy", name: "敌", stats: { ...BASE_BATTLE_STATS, speed: 1 }, hp: 1, qi: 0, moves: [] } } } })
afterEach(() => vi.useRealTimers())
it("网页慢播与显示全部相同；播放期间世界和随机冻结，后续奖励一次", () => {
 vi.useFakeTimers()
 const slow = new GameSession({ createRuntime: () => factory() }); const fast = new GameSession({ createRuntime: () => factory() })
 slow.start(1); fast.start(1); slow.advanceYear(); fast.advanceYear()
 const before = slow.getView().snapshot!
 expect(before.time.ticks).toBe(4); expect(before.resources.灵石).toBe(0)
 vi.advanceTimersByTime(25)
 expect(slow.getView().snapshot?.time).toEqual(before.time)
 expect(slow.getView().snapshot?.rng).toEqual(before.rng)
 fast.showAllBattle(); vi.advanceTimersByTime(1000)
 expect(slow.getView().snapshot).toEqual(fast.getView().snapshot)
 expect(slow.getView().snapshot?.time.ticks).toBe(16)
 expect(slow.getView().snapshot?.resources.灵石).toBe(7)
 expect(slow.getView().error).toBeNull(); slow.dispose(); fast.dispose()
})
it("重开清除待播放定时器，旧战斗不影响新人生", () => {
 vi.useFakeTimers(); const session = new GameSession({ createRuntime: () => factory() }); session.start(1); session.advanceYear()
 session.backToStart(); session.start(2); vi.advanceTimersByTime(1000)
 expect(session.getView().snapshot?.time.ticks).toBe(0)
 expect(session.getView().snapshot?.resources.灵石).toBe(0); session.dispose()
})

it.each([2, 4])("第 %d 步保存，跨会话恢复的事件、奖励、随机状态与连续运行完全相同", ticks => {
  vi.useFakeTimers()
  let slot = ""
  const deps = {
    storage: { getItem: () => slot, setItem: (_key: string, value: string) => { slot = value } },
    createRuntime: () => factory(), restoreRuntime: factory,
  }
  const saved = new GameSession(deps)
  const reference = new GameSession(deps)
  for (const session of [saved, reference]) {
    session.start(1)
    if (ticks === 4) session.advanceYear()
    else session.setSpeed(4)
  }
  vi.advanceTimersByTime(ticks === 4 ? 50 : 500)
  if (ticks === 4) expect(saved.getView().snapshot?.battle?.visible).toBe(2)
  else reference.setSpeed(0)
  saved.save()
  saved.dispose()
  const resumed = new GameSession(deps)
  resumed.resume()
  expect(resumed.getView().snapshot).toEqual(reference.getView().snapshot)
  if (ticks === 2) {
    reference.advanceYear()
    resumed.advanceYear()
  }
  vi.advanceTimersByTime(2000)
  expect(resumed.getView().snapshot).toEqual(reference.getView().snapshot)
  expect(resumed.getView().log).toEqual(reference.getView().log)
  expect(resumed.getView().snapshot?.resources.灵石).toBe(7)
  resumed.dispose()
  reference.dispose()
})

it("自动推进下事件触发战斗强制弹窗推演，关闭弹窗前事件绝不自动推进", () => {
  vi.useFakeTimers()
  const session = new GameSession({ createRuntime: () => factory() })
  session.start(1)
  session.setSpeed(4)
  vi.advanceTimersByTime(1000)
  expect(session.getView().snapshot?.time.ticks).toBe(4)
  expect(session.getView().battleModalOpen).toBe(true)
  expect(session.getView().snapshot?.battle?.report).not.toBeNull()
  expect(session.getView().snapshot?.battle?.visible).toBe(0)

  // 推演过程中禁止关闭弹窗
  session.closeBattleModal()
  expect(session.getView().battleModalOpen).toBe(true)

  // 推演完成并等待远超自动推进间隔，时间与事件仍保持暂停
  vi.advanceTimersByTime(10_000)
  expect(session.getView().snapshot?.battle?.report).toBeNull()
  expect(session.getView().battleModalOpen).toBe(true)
  expect(session.getView().snapshot?.time.ticks).toBe(4)
  expect(session.getView().snapshot?.resources.灵石).toBe(7)

  // 关闭弹窗后恢复原有 4 倍速自动推进
  session.closeBattleModal()
  expect(session.getView().battleModalOpen).toBe(false)
  vi.advanceTimersByTime(250)
  expect(session.getView().snapshot?.time.ticks).toBe(5)
  session.dispose()
})

it("手动历练战斗同样强制弹窗逐步推演，期间事件不自动推进", () => {
  vi.useFakeTimers()
  const session = new GameSession({
    createRuntime: (seed) => {
      const base = createGameRuntime({ seed, pools: [] })
      const snap = base.getSnapshot()
      base.dispose()
      return createGameRuntime({
        pools: [],
        restore: {
          ...snap,
          ticks: snap.time.ticks,
          character: snap.player.character!,
          world: snap.world!,
          cultivation: { stage: "炼气", phase: "中期", exp: 300 },
          resources: { ...snap.resources, 气血: 210, 真气: 90 },
        },
      })
    },
  })
  session.start(21)
  session.setSpeed(4)
  session.challengeMonster("青风妖狼")

  expect(session.getView().battleModalOpen).toBe(true)
  expect(session.getView().snapshot?.battle?.report).not.toBeNull()
  expect(session.getView().snapshot?.battle?.visible).toBe(0)
  expect(session.getView().snapshot?.exploration?.victories).toBe(0)

  // 推演中尝试关闭弹窗会被阻止，且时间不走
  session.closeBattleModal()
  expect(session.getView().battleModalOpen).toBe(true)
  vi.advanceTimersByTime(25)
  expect(session.getView().snapshot?.battle?.visible).toBe(1)
  expect(session.getView().snapshot?.time.ticks).toBe(0)

  // 快进全部推演并结算战果后，未关闭弹窗仍不推进时间
  session.showAllBattle()
  vi.advanceTimersByTime(10_000)
  expect(session.getView().snapshot?.battle?.report).toBeNull()
  expect(session.getView().snapshot?.exploration?.victories).toBe(1)
  expect(session.getView().battleModalOpen).toBe(true)
  expect(session.getView().snapshot?.time.ticks).toBe(0)

  // 关闭弹窗后自动推进恢复
  session.closeBattleModal()
  expect(session.getView().battleModalOpen).toBe(false)
  vi.advanceTimersByTime(250)
  expect(session.getView().snapshot?.time.ticks).toBe(1)
  session.dispose()
})

it("战报推演完毕后无操作满 15 秒自动关闭弹窗并继续挂机推进；有操作则重置 15 秒计时", () => {
  vi.useFakeTimers()
  const session = new GameSession({ createRuntime: () => factory() })
  session.start(1)
  session.setSpeed(4)
  vi.advanceTimersByTime(1000)
  expect(session.getView().snapshot?.time.ticks).toBe(4)
  expect(session.getView().battleModalOpen).toBe(true)

  // 快进完成推演并结算（此时开始 15 秒无操作计时）
  session.showAllBattle()
  vi.advanceTimersByTime(25)
  expect(session.getView().snapshot?.battle?.report).toBeNull()
  expect(session.getView().battleModalOpen).toBe(true)

  // 10 秒后有操作：重置 15 秒倒计时
  vi.advanceTimersByTime(10_000)
  expect(session.getView().battleModalOpen).toBe(true)
  expect(session.getView().snapshot?.time.ticks).toBe(4)
  session.touchBattleModal()

  // 再过 10 秒（累计 20 秒，但距上次操作仅 10 秒），仍不关闭
  vi.advanceTimersByTime(10_000)
  expect(session.getView().battleModalOpen).toBe(true)
  expect(session.getView().snapshot?.time.ticks).toBe(4)

  // 再过 5 秒（距上次操作满 15 秒），自动关闭并恢复挂机推进
  vi.advanceTimersByTime(5_000)
  expect(session.getView().battleModalOpen).toBe(false)
  vi.advanceTimersByTime(250)
  expect(session.getView().snapshot?.time.ticks).toBe(5)
  session.dispose()
})
