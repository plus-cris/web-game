import { describe, expect, it } from "vitest"
import { simulateBattle } from "./index.ts"
import type { BattlePassive, FighterInput } from "./index.ts"
import { BASE_BATTLE_STATS, BATTLE_CONFIG, TRIBULATION_ENEMIES, TRIBULATION_ENEMY_BY_TARGET_STAGE } from "../../data/module/battle/index.ts"
import { buildBattleTurns, formatBattleFact } from "../../app/battleReport.ts"
import type { RandomSource } from "../rng/index.ts"
import { SeededRandom } from "../rng/index.ts"

function createCountingRng(seed: number): { rng: RandomSource; calls: () => number } {
  const inner = new SeededRandom(seed)
  let count = 0
  return {
    rng: {
      next: () => { count++; return inner.next() },
      int: (min, max) => { count++; return inner.int(min, max) },
      chance: (probability) => { count++; return inner.chance(probability) },
    },
    calls: () => count,
  }
}

function createPlayer(overrides: Partial<FighterInput> = {}): FighterInput {
  return {
    id: "player",
    name: "测试修士",
    stats: { ...BASE_BATTLE_STATS, maxHp: 120, physicalAttack: 20, physicalDefense: 9999, speed: 120, hit: 9999, critical: 0 },
    hp: 120,
    qi: 30,
    moves: [],
    ...overrides,
  }
}

describe("雷劫化形被动技能（每次玩家行动造成固定金属性伤害）", () => {
  it("4 阶雷劫化形全部配置合法且携带 on_opponent_action 金属性被动", () => {
    expect(Object.keys(TRIBULATION_ENEMY_BY_TARGET_STAGE)).toEqual(["炼气", "筑基", "金丹", "元婴"])
    for (const [stage, enemyId] of Object.entries(TRIBULATION_ENEMY_BY_TARGET_STAGE)) {
      const enemy = TRIBULATION_ENEMIES[enemyId]
      expect(enemy, `缺少 ${stage} 对应雷劫化形 ${enemyId}`).toBeDefined()
      expect(enemy!.passives?.length).toBeGreaterThan(0)
      const passive = enemy!.passives![0]!
      expect(passive.trigger).toBe("on_opponent_action")
      if (passive.trigger !== "on_opponent_action") throw new Error("预期 on_opponent_action 被动")
      expect(passive.element).toBe("金")
      expect(passive.fixedDamage).toBeGreaterThan(0)
    }
  })

  it("固定金属性伤害无视高防御，每次玩家行动回合触发一次，战报单行/明细正确展示", () => {
    const enemy: FighterInput = {
      id: "enemy",
      name: "筑基雷劫化形",
      stats: { ...BASE_BATTLE_STATS, maxHp: 500, physicalAttack: 0, magicalAttack: 0, physicalDefense: 0, speed: 50, hit: 1 },
      hp: 500,
      qi: 0,
      passives: [{ id: "庚金天罚", name: "庚金天罚", trigger: "on_opponent_action", element: "金", fixedDamage: 12 }],
      moves: [],
    }
    const report = simulateBattle(createPlayer(), enemy, new SeededRandom(12345))
    const passiveFacts = report.facts.filter(
      (fact): fact is Extract<typeof fact, { type: "passive_damage" }> => fact.type === "passive_damage",
    )
    const playerActions = report.facts.filter((fact) => fact.type === "action" && fact.actor === "player")
    expect(passiveFacts.length).toBe(playerActions.length)
    expect(passiveFacts[0]).toMatchObject({
      actor: "enemy",
      target: "player",
      passive: "庚金天罚",
      element: "金",
      damage: 12,
      absorbed: 0,
      hpLost: 12,
    })

    const formatted = formatBattleFact(passiveFacts[0]!, report.participants)
    expect(formatted).toContain("庚金天罚")
    expect(formatted).toContain("固定金属性伤害 12")

    const turns = buildBattleTurns(report)
    const playerTurn = turns.find((turn) => turn.actorSide === "player")
    expect(playerTurn?.summary).toContain("承受「庚金天罚」12点固定金属性伤害")
    expect(playerTurn?.detail).toContain("被动「庚金天罚」固定金伤12")
    expect(turns[0]?.snapshot?.enemy.passives?.[0]?.name).toBe("庚金天罚")
  })

  it("优先由护盾吸收固定金伤，若玩家本回合击杀敌人则不触发死后反击", () => {
    const toughEnemy: FighterInput = {
      id: "enemy",
      name: "金丹雷劫化形",
      stats: { ...BASE_BATTLE_STATS, maxHp: 500, physicalAttack: 0, magicalAttack: 0, physicalDefense: 0, speed: 1, hit: 1 },
      hp: 500,
      qi: 0,
      passives: [{ id: "紫霄金劫", name: "紫霄金劫", trigger: "on_opponent_action", element: "金", fixedDamage: 48 }],
      moves: [],
    }
    const shieldedPlayer = createPlayer({
      shields: [{ id: "护体盾", category: "equipment", amount: 30, cooldownActions: 0, cooldownSeasons: 1, retainActions: 3 }],
    })
    const report = simulateBattle(shieldedPlayer, toughEnemy, new SeededRandom(7))
    const firstPassive = report.facts.find(
      (fact): fact is Extract<typeof fact, { type: "passive_damage" }> => fact.type === "passive_damage",
    )
    expect(firstPassive).toMatchObject({ damage: 48, absorbed: 30, hpLost: 18 })

    const fragileEnemy: FighterInput = {
      ...toughEnemy,
      hp: 10,
      stats: { ...toughEnemy.stats, maxHp: 10 },
    }
    const quickWin = simulateBattle(createPlayer(), fragileEnemy, new SeededRandom(7))
    expect(quickWin.outcome).toBe("victory")
    expect(quickWin.facts.some((fact) => fact.type === "passive_damage")).toBe(false)
  })

  it("固定金伤将玩家打至 0 血时立即判负并记录 death 事实", () => {
    const lethalEnemy: FighterInput = {
      id: "enemy",
      name: "元婴雷劫化形",
      stats: { ...BASE_BATTLE_STATS, maxHp: 5000, physicalAttack: 0, magicalAttack: 0, speed: 1 },
      hp: 5000,
      qi: 0,
      passives: [{ id: "九霄太白神雷", name: "九霄太白神雷", trigger: "on_opponent_action", element: "金", fixedDamage: 175 }],
      moves: [],
    }
    const lowHpPlayer = createPlayer({ hp: 50 })
    const report = simulateBattle(lowHpPlayer, lethalEnemy, new SeededRandom(9))
    expect(report.outcome).toBe("defeat")
    expect(report.player.hp).toBe(0)
    expect(report.facts[report.facts.length - 1]).toEqual({ type: "death", actor: "player" })
  })
})

describe("试炼塔首领扩展战斗被动（属抗缩放、无盾惩戒、自身行动觉醒、零额外 RNG）", () => {
  it("scaleWithTargetResist 随承受者对应属抗减伤或负属抗增伤，并受最低倍率保底", () => {
    const bossPassive: BattlePassive = {
      id: "焚脉领域",
      name: "焚脉领域",
      trigger: "on_opponent_action",
      element: "火",
      fixedDamage: 40,
      scaleWithTargetResist: true,
    }
    const boss: FighterInput = {
      id: "boss",
      name: "焚脉尊者",
      stats: { ...BASE_BATTLE_STATS, maxHp: 5000, physicalAttack: 0, magicalAttack: 0, speed: 1, hit: 1 },
      hp: 5000,
      qi: 0,
      passives: [bossPassive],
      moves: [],
    }
    const runWithResist = (fireResist: number) => {
      const player = createPlayer({
        hp: 500,
        stats: { ...BASE_BATTLE_STATS, maxHp: 500, physicalAttack: 10, physicalDefense: 9999, speed: 120, hit: 9999, critical: 0, fireResist },
      })
      const report = simulateBattle(player, boss, new SeededRandom(42), { ...BATTLE_CONFIG, actionLimit: 1 })
      const fact = report.facts.find(
        (f): f is Extract<typeof f, { type: "passive_damage" }> => f.type === "passive_damage",
      )
      return fact?.damage
    }
    // net = 0 - 110 => 0.5x => 20；net = 0 - (-110) => 1.5x => 60；极端高抗保底 0.1x => 4
    expect(runWithResist(110)).toBe(20)
    expect(runWithResist(-110)).toBe(60)
    expect(runWithResist(500)).toBe(4)
  })

  it("unshieldedMultiplier 仅在承受者当前无护盾时乘以惩罚倍率", () => {
    const boss: FighterInput = {
      id: "boss",
      name: "破罡魔君",
      stats: { ...BASE_BATTLE_STATS, maxHp: 5000, physicalAttack: 0, magicalAttack: 0, speed: 1, hit: 1 },
      hp: 5000,
      qi: 0,
      passives: [{
        id: "破罡噬盾",
        name: "破罡噬盾",
        trigger: "on_opponent_action",
        element: "金",
        fixedDamage: 40,
        unshieldedMultiplier: 1.85,
      }],
      moves: [],
    }
    const noShieldReport = simulateBattle(createPlayer({ hp: 500 }), boss, new SeededRandom(11), { ...BATTLE_CONFIG, actionLimit: 1 })
    const noShieldHit = noShieldReport.facts.find((f): f is Extract<typeof f, { type: "passive_damage" }> => f.type === "passive_damage")
    expect(noShieldHit).toMatchObject({ damage: 74, absorbed: 0, hpLost: 74 })

    const shieldedReport = simulateBattle(
      createPlayer({
        hp: 500,
        shields: [{ id: "灵气护罩", category: "equipment", amount: 25, cooldownActions: 0, cooldownSeasons: 1, retainActions: 3 }],
      }),
      boss,
      new SeededRandom(11),
      { ...BATTLE_CONFIG, actionLimit: 1 },
    )
    const shieldedHit = shieldedReport.facts.find((f): f is Extract<typeof f, { type: "passive_damage" }> => f.type === "passive_damage")
    expect(shieldedHit).toMatchObject({ damage: 40, absorbed: 25, hpLost: 15 })
  })

  it("on_self_action 支持每 N 次行动叠层与半血单次二阶段觉醒（回春/增益/护盾），且零额外 RNG 消耗", () => {
    const baseBoss: FighterInput = {
      id: "boss",
      name: "九天朱雀",
      stats: { ...BASE_BATTLE_STATS, maxHp: 1000, physicalAttack: 10, physicalDefense: 0, speed: 200, hit: 9999, critical: 0 },
      hp: 1000,
      qi: 0,
      moves: [],
    }
    const passiveBoss: FighterInput = {
      ...baseBoss,
      passives: [
        {
          id: "真火蓄势",
          name: "真火蓄势",
          trigger: "on_self_action",
          everyActions: 3,
          selfBuff: {
            id: "真火叠层",
            name: "真火叠层",
            modifiers: [{ stat: "physicalAttack", kind: "percent", value: 0.15 }],
            duration: 99,
            reapply: "stack",
            maxStacks: 5,
          },
        },
        {
          id: "浴火涅槃",
          name: "浴火涅槃",
          trigger: "on_self_action",
          hpBelowRatio: 0.5,
          maxTriggers: 1,
          selfHealRatio: 0.25,
          selfBuff: {
            id: "涅槃神姿",
            name: "涅槃神姿",
            modifiers: [{ stat: "physicalAttack", kind: "percent", value: 0.3 }],
            duration: 99,
            reapply: "refresh",
            maxStacks: 1,
          },
          selfShield: {
            id: "涅槃火盾",
            category: "talent",
            amount: 120,
            cooldownActions: 0,
            cooldownSeasons: 1,
            retainActions: 2,
          },
        },
      ],
    }
    // 玩家每次稳定造成 200 伤害：boss 速度 200 / 玩家 100 => boss 先连动 2 次（hp=1000 不触发二阶段）
    // 玩家第 1 动打至 800；boss 第 3 动（触发真火蓄势 1 层）... 后续跌破 500 触发一次涅槃，回春 250 并获盾与增益
    const player = createPlayer({
      hp: 5000,
      stats: { ...BASE_BATTLE_STATS, maxHp: 5000, physicalAttack: 200, physicalDefense: 9999, speed: 100, hit: 9999, critical: 0 },
    })
    const rngA = createCountingRng(999)
    const rngB = createCountingRng(999)
    const reportWithout = simulateBattle(player, baseBoss, rngA.rng, { ...BATTLE_CONFIG, actionLimit: 12 })
    const reportWith = simulateBattle(player, passiveBoss, rngB.rng, { ...BATTLE_CONFIG, actionLimit: 12 })

    expect(reportWith.facts.filter((f) => f.type === "buff" && f.buff === "真火叠层")).toHaveLength(2)
    const rebirthHeals = reportWith.facts.filter(
      (f): f is Extract<typeof f, { type: "resource" }> => f.type === "resource" && f.actor === "boss" && f.reason === "被动回春",
    )
    expect(rebirthHeals).toHaveLength(1)
    expect(rebirthHeals[0]!.after.hp - rebirthHeals[0]!.before.hp).toBe(250)
    expect(reportWith.facts.filter((f) => f.type === "buff" && f.buff === "涅槃神姿")).toHaveLength(1)
    expect(reportWith.facts.filter((f) => f.type === "shield" && f.sources.includes("涅槃火盾"))).toHaveLength(1)
    expect(rngB.calls()).toBe(rngA.calls())
    expect(reportWithout.outcome).toBe("draw")
  })

  it("validateBattle 拦截非法被动参数", () => {
    const baseEnemy: FighterInput = {
      id: "enemy",
      name: "校验木桩",
      stats: { ...BASE_BATTLE_STATS, maxHp: 100 },
      hp: 100,
      qi: 0,
      moves: [],
    }
    const invalidPassives: readonly BattlePassive[] = [
      { id: "p1", name: "负倍率", trigger: "on_opponent_action", element: "金", fixedDamage: 10, unshieldedMultiplier: 0 },
      { id: "p2", name: "零间隔", trigger: "on_self_action", everyActions: 0, selfHealRatio: 0.1 },
      { id: "p3", name: "超阈值", trigger: "on_self_action", hpBelowRatio: 1.5, selfHealRatio: 0.1 },
      { id: "p4", name: "零次数", trigger: "on_self_action", maxTriggers: 0, selfHealRatio: 0.1 },
      { id: "p5", name: "空效果", trigger: "on_self_action" },
      { id: "p6", name: "超回春", trigger: "on_self_action", selfHealRatio: 1.2 },
    ]
    for (const bad of invalidPassives) {
      expect(() => simulateBattle(createPlayer(), { ...baseEnemy, passives: [bad] }, new SeededRandom(1))).toThrow(RangeError)
    }
  })
})
