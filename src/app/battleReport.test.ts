import { describe, expect, it } from "vitest"
import { simulateBattle } from "../modules/battle/index.ts"
import type { BattleMove, FighterInput } from "../modules/battle/index.ts"
import { BASE_BATTLE_STATS, BATTLE_CONFIG } from "../data/module/battle/index.ts"
import type { RandomSource } from "../modules/rng/index.ts"
import { buildBattleTurns, formatBattleFact } from "./battleReport.ts"

const fixedRng: RandomSource = { next: () => 0, int: (min) => min, chance: () => true }

describe("buildBattleTurns 人类易读回合战报聚合", () => {
  it("每回合聚合为一行，明显概要含招式/命中/伤害，弱化详情含回气/跑条/已有Buff具体效果", () => {
    const slash: BattleMove = {
      id: "青锋斩",
      name: "青锋斩",
      weight: 10,
      qiCost: 5,
      cooldown: 0,
      charge: 0,
      segments: [{ type: "physical", multiplier: 1 }],
      selfEffects: [
        {
          type: "buff",
          buff: {
            id: "剑意",
            name: "剑意",
            modifiers: [{ stat: "physicalAttack", kind: "percent", value: 0.2 }],
            duration: 3,
            reapply: "refresh",
            maxStacks: 1,
          },
        },
      ],
      enemyEffects: [],
    }
    const player: FighterInput = {
      id: "player",
      name: "玩家",
      hp: 100,
      qi: 10,
      stats: { ...BASE_BATTLE_STATS, physicalAttack: 25, speed: 100, qiRecovery: 4 },
      moves: [slash],
    }
    const enemy: FighterInput = {
      id: "enemy",
      name: "青风妖狼",
      hp: 100,
      qi: 10,
      stats: { ...BASE_BATTLE_STATS, physicalDefense: 0, speed: 50, qiRecovery: 2 },
      moves: [],
    }

    const report = simulateBattle(player, enemy, fixedRng, { ...BATTLE_CONFIG, actionLimit: 2 })
    const turns = buildBattleTurns(report)

    expect(turns).toHaveLength(3)
    expect(turns[0]?.label).toBe("开场")
    expect(turns[0]?.summary).toContain("战斗开始 · 玩家 对阵 青风妖狼")

    const t1 = turns[1]!
    expect(t1.label).toBe("第 1 回合")
    expect(t1.actorSide).toBe("player")
    expect(t1.summary).toContain("玩家回合 释放「青锋斩」 命中青风妖狼 造成30点物理伤害")
    expect(t1.detail).toContain("回气+4")
    expect(t1.detail).toContain("耗气-5")
    expect(t1.detail).toContain("跑条 玩家 0% · 青风妖狼 50%")
    expect(t1.detail).toContain("剑意(剩3回合：物理攻击 +20%)")
    expect(t1.snapshot?.player.stats.physicalAttack).toBe(30)
    expect(t1.snapshot?.enemy.hp).toBe(70)
  })

  it("带五行属性的伤害正确显示为「木属性物理伤害」「火属性法术伤害」", () => {
    const woodSword: BattleMove = {
      id: "万剑归宗",
      name: "万剑归宗",
      artKind: "unattributed",
      weaponType: "剑",
      weight: 10,
      qiCost: 0,
      cooldown: 0,
      charge: 0,
      segments: [{ type: "physical", multiplier: 1 }],
      selfEffects: [],
      enemyEffects: [],
    }
    const fireSpell: BattleMove = {
      id: "烈焰焚空",
      name: "烈焰焚空",
      artKind: "attributed",
      element: "火",
      weight: 10,
      qiCost: 0,
      cooldown: 0,
      charge: 0,
      segments: [{ type: "magical", multiplier: 1 }],
      selfEffects: [],
      enemyEffects: [],
    }
    const woodReport = simulateBattle(
      { id: "player", name: "玩家", element: "木", hp: 100, qi: 20, stats: { ...BASE_BATTLE_STATS, physicalAttack: 20, physicalDefense: 0, speed: 100 }, moves: [woodSword] },
      { id: "enemy", name: "妖狼", hp: 100, qi: 0, stats: { ...BASE_BATTLE_STATS, physicalDefense: 0, speed: 1 }, moves: [] },
      fixedRng,
      { ...BATTLE_CONFIG, actionLimit: 1 },
    )
    const woodTurn = buildBattleTurns(woodReport)[1]!
    expect(woodTurn.summary).toContain("木属性物理伤害")
    const woodFact = woodReport.facts.find(f => f.type === "damage")!
    expect(formatBattleFact(woodFact, woodReport.participants)).toContain("木属性物理伤害")

    const fireReport = simulateBattle(
      { id: "player", name: "玩家", element: "木", hp: 100, qi: 20, stats: { ...BASE_BATTLE_STATS, magicalAttack: 20, speed: 100 }, moves: [fireSpell] },
      { id: "enemy", name: "妖狼", hp: 100, qi: 0, stats: { ...BASE_BATTLE_STATS, magicalDefense: 0, speed: 1 }, moves: [] },
      fixedRng,
      { ...BATTLE_CONFIG, actionLimit: 1 },
    )
    expect(buildBattleTurns(fireReport)[1]!.summary).toContain("火属性法术伤害")
  })

  it("被动回春计入单行战报治疗量并在概要与详情中清晰呈现", () => {
    const boss: FighterInput = {
      id: "enemy",
      name: "九天朱雀",
      hp: 400,
      qi: 0,
      stats: { ...BASE_BATTLE_STATS, maxHp: 1000, physicalAttack: 20, physicalDefense: 0, speed: 100, hit: 9999, critical: 0 },
      passives: [{
        id: "浴火涅槃",
        name: "浴火涅槃",
        trigger: "on_self_action",
        hpBelowRatio: 0.5,
        maxTriggers: 1,
        selfHealRatio: 0.25,
      }],
      moves: [],
    }
    const player: FighterInput = {
      id: "player",
      name: "玩家",
      hp: 500,
      qi: 0,
      stats: { ...BASE_BATTLE_STATS, maxHp: 500, physicalAttack: 10, physicalDefense: 0, speed: 1 },
      moves: [],
    }
    const report = simulateBattle(player, boss, fixedRng, { ...BATTLE_CONFIG, actionLimit: 1 })
    const turn = buildBattleTurns(report)[1]!
    expect(turn.summary).toContain("回春+250气血")
    expect(turn.detail).toContain("治疗+250气血")
    expect(turn.snapshot?.enemy.hp).toBe(650)
  })
})
