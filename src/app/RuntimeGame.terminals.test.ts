import { describe, expect, it } from "vitest"
import { issueCommand, runQuery, TICKS_PER_SEASON } from "../core/index.ts"
import { createGameRuntime } from "./createGameRuntime.ts"
import { flagsSet } from "../modules/flags/index.ts"
import { cultivationAdd, cultivationBreakthrough } from "../modules/cultivation/index.ts"
import { resourcesApplyChange } from "../modules/resources/index.ts"
import { LIFE_EVENT_POOLS } from "../data/module/life-events/index.ts"
import { fixedLife } from "../testing/lifeFixtures.ts"
import { rngStateQuery } from "../modules/rng/index.ts"
import { lifeEventsResolveTick } from "../modules/life-events/index.ts"

const TERMINAL_ONLY_POOL = [LIFE_EVENT_POOLS.find((pool) => pool.id === "终局")!]

describe("5 种终局事件与突破天劫闭环回归测试", () => {
  it("无终局条件时终局池严格保持 0 RNG 消耗（skipRollIfNoEligible）", () => {
    const game = createGameRuntime({
      seed: 20261222,
      pools: TERMINAL_ONLY_POOL,
      life: fixedLife(80),
    })
    const before = game.query(runQuery(rngStateQuery, undefined))
    game.advanceTicks(TICKS_PER_SEASON)
    const after = game.query(runQuery(rngStateQuery, undefined))
    expect(after).toEqual(before)
    expect(game.getSnapshot().player.character?.life.status).toBe("alive")
  })

  it("跨大境界突破失败（炼气→筑基）自动置 突破引动天劫，下一季触发 天雷劫陨 死因 天劫", () => {
    const initial = createGameRuntime({
      seed: 20261223,
      pools: TERMINAL_ONLY_POOL,
      life: fixedLife(120),
    })
    const snap = initial.getSnapshot()
    const game = createGameRuntime({
      restore: {
        ...snap,
        ticks: snap.time.ticks,
        character: snap.player.character!,
        world: snap.world!,
        cultivation: { stage: "炼气", phase: "大圆满", exp: 10000 },
      },
      pools: TERMINAL_ONLY_POOL,
      life: fixedLife(120),
      cultivation: { strategy: { decide: () => false } },
    })

    game.dispatch(issueCommand(cultivationBreakthrough, undefined))
    expect(game.getSnapshot().flags["突破引动天劫"]).toBe(true)

    game.dispatch(issueCommand(lifeEventsResolveTick, undefined))
    const finalLife = game.getSnapshot().player.character?.life
    expect(finalLife?.status).toBe("dead")
    expect(finalLife?.death?.cause).toBe("天劫")
  })

  it("持有 避雷法阵 时不会触发 天雷劫陨，角色保持存活", () => {
    const game = createGameRuntime({
      seed: 20261224,
      pools: TERMINAL_ONLY_POOL,
      life: fixedLife(120),
    })
    game.dispatch(issueCommand(flagsSet, { key: "突破引动天劫" }))
    game.dispatch(issueCommand(flagsSet, { key: "避雷法阵" }))
    game.dispatch(issueCommand(lifeEventsResolveTick, undefined))

    const snap = game.getSnapshot()
    expect(snap.player.character?.life.status).toBe("alive")
    expect(snap.eventHistory.occurrences["天雷劫陨"]).toBeUndefined()
  })

  it("败战道伤 且 气血<=60 → 重伤败亡（死因 战败）", () => {
    const game = createGameRuntime({
      seed: 20261225,
      pools: TERMINAL_ONLY_POOL,
      life: fixedLife(120),
    })
    game.dispatch(issueCommand(flagsSet, { key: "败战道伤" }))
    game.dispatch(
      issueCommand(resourcesApplyChange, { characterId: "player", resource: "气血", requestedDelta: -50 }),
    )
    game.dispatch(issueCommand(lifeEventsResolveTick, undefined))

    expect(game.getSnapshot().player.character?.life.death?.cause).toBe("战败")
  })

  it("心魔深种 → 心魔噬体（死因 走火入魔）", () => {
    const game = createGameRuntime({
      seed: 20261226,
      pools: TERMINAL_ONLY_POOL,
      life: fixedLife(120),
    })
    game.dispatch(issueCommand(flagsSet, { key: "心魔深种" }))
    game.dispatch(issueCommand(lifeEventsResolveTick, undefined))

    expect(game.getSnapshot().player.character?.life.death?.cause).toBe("走火入魔")
  })

  it("寒毒入髓 且 气血<=25 → 血枯神散（死因 气血耗尽）", () => {
    const game = createGameRuntime({
      seed: 20261227,
      pools: TERMINAL_ONLY_POOL,
      life: fixedLife(120),
    })
    game.dispatch(issueCommand(flagsSet, { key: "寒毒入髓" }))
    game.dispatch(issueCommand(cultivationAdd, { baseAmount: 1 }))
    game.dispatch(
      issueCommand(resourcesApplyChange, { characterId: "player", resource: "气血", requestedDelta: -80 }),
    )
    game.dispatch(issueCommand(lifeEventsResolveTick, undefined))

    expect(game.getSnapshot().player.character?.life.death?.cause).toBe("气血耗尽")
  })

  it("突破大境界与雷劫化形战斗战败时，即时触发终局事件「天雷劫陨」而非普通战败死亡", () => {
    for (const stageCase of [
      { stage: "凡人", phase: null, exp: 200 },
      { stage: "炼气", phase: "大圆满", exp: 5000 },
    ] as const) {
      const initial = createGameRuntime({
        seed: 20261228,
        pools: TERMINAL_ONLY_POOL,
        life: fixedLife(120),
      })
      const snap = initial.getSnapshot()
      initial.dispose()

      const game = createGameRuntime({
        restore: {
          ...snap,
          ticks: snap.time.ticks,
          character: snap.player.character!,
          world: snap.world!,
          cultivation: { stage: stageCase.stage, phase: stageCase.phase, exp: stageCase.exp },
          resources: { ...snap.resources, 气血: 1 },
        },
        pools: TERMINAL_ONLY_POOL,
        life: fixedLife(120),
      })

      const res = game.dispatch(issueCommand(cultivationBreakthrough, undefined))
      expect(res.events.some((e) => e.type === "life_event.triggered" && e.eventId === "天雷劫陨")).toBe(true)
      expect(res.snapshot.eventHistory.occurrences["天雷劫陨"]?.count).toBe(1)
      expect(res.snapshot.eventHistory.occurrences["重伤败亡"]).toBeUndefined()
      expect(res.snapshot.player.character?.life.status).toBe("dead")
      expect(res.snapshot.player.character?.life.death?.cause).toBe("天劫")
      game.dispose()
    }
  })

  it("终局池同时满足「天雷劫陨」与普通战斗失败「重伤败亡」时，100% 优先触发「天雷劫陨」", () => {
    for (let seed = 1000; seed < 1030; seed++) {
      const game = createGameRuntime({
        seed,
        pools: TERMINAL_ONLY_POOL,
        life: fixedLife(120),
      })
      game.dispatch(issueCommand(flagsSet, { key: "突破引动天劫" }))
      game.dispatch(issueCommand(flagsSet, { key: "败战道伤" }))
      game.dispatch(
        issueCommand(resourcesApplyChange, { characterId: "player", resource: "气血", requestedDelta: -50 }),
      )
      game.dispatch(issueCommand(lifeEventsResolveTick, undefined))

      const snap = game.getSnapshot()
      expect(snap.player.character?.life.death?.cause).toBe("天劫")
      expect(snap.eventHistory.occurrences["天雷劫陨"]?.count).toBe(1)
      expect(snap.eventHistory.occurrences["重伤败亡"]).toBeUndefined()
      game.dispose()
    }
  })

  it("非大境界突破事件「强行冲关」与「雷池淬体」不再写入「突破引动天劫」", () => {
    const serialized = JSON.stringify(
      LIFE_EVENT_POOLS
        .filter((pool) => pool.id !== "终局")
        .flatMap((pool) => [...pool.events] as readonly unknown[]),
    )
    expect(serialized).not.toContain('"key":"突破引动天劫"')
  })
})
