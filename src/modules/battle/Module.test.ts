import { describe, expect, it } from "vitest"
import { BattleModule, simulateBattle } from "./index.ts"
import { actionQiRecovery, computeElementalMultiplier, deriveAffinityElementModifiers, deriveBattleStats } from "./index.ts"
import type { ActiveBuff, BattleFact, BattleMove, BuffDefinition, FighterInput, ShieldSource } from "./index.ts"
import { BASE_BATTLE_STATS, BATTLE_CONFIG } from "../../data/module/battle/index.ts"
import { SeededRandom } from "../rng/index.ts"
import type { RandomSource } from "../rng/index.ts"

const fighter = (id: string, extra: Partial<FighterInput> = {}): FighterInput => ({ id, name: id, stats: { ...BASE_BATTLE_STATS, maxHp: 10000, maxQi: 100, physicalDefense: 0, magicalDefense: 0, physicalAttack: 0, qiRecovery: 0 }, hp: 10000, qi: 100, moves: [], ...extra })
const move = (extra: Partial<BattleMove> = {}): BattleMove => ({ id: "招式", name: "招式", weight: 1, qiCost: 0, cooldown: 0, charge: 0, segments: [{ type: "physical", multiplier: 1 }], selfEffects: [], enemyEffects: [], ...extra })
const quiet = () => fighter("敌", { stats: { ...fighter("敌").stats, speed: 1 } })
const fixed = (): RandomSource => ({ next: () => 0, int: (min) => min, chance: () => true })
const run = (p: FighterInput, e = quiet(), limit = 8) => simulateBattle(p, e, fixed(), { ...BATTLE_CONFIG, actionLimit: limit })
const releases = (report: ReturnType<typeof run>) => report.facts.filter((f): f is Extract<BattleFact, { type: "move" }> => f.type === "move" && f.phase === "release")
const buff = (id: string, value: number, extra: Partial<BuffDefinition> = {}): BuffDefinition => ({ id, name: id, modifiers: [{ stat: "physicalAttack", kind: "percent", value }], duration: 2, maxStacks: 10, reapply: "stack", ...extra })
const active = (definition: BuffDefinition, stacks = 1): ActiveBuff => ({ definition, stacks, remaining: definition.duration, appliedAtAction: 0 })
const shield = (id: string, amount: number, category: ShieldSource["category"] = "technique"): ShieldSource => ({ id, amount, category, cooldownActions: 2, cooldownSeasons: 3 })

describe("自动1v1规则", () => {
  it("同seed逐事实和终态完全复现；查询与播放不消费随机", () => {
    const a = fighter("玩家", { moves: [move()] }); const b = fighter("敌")
    expect(simulateBattle(a, b, new SeededRandom(12))).toEqual(simulateBattle(a, b, new SeededRandom(12)))
    const rng = new SeededRandom(12); const owner = new BattleModule({ ...BATTLE_CONFIG, actionLimit: 4 })
    owner.start(a, b, rng); const end = rng.getState()
    owner.getState(); owner.reveal(); owner.reveal(true); owner.close()
    expect(rng.getState()).toBe(end)
  })
  it("只重置行动者，另一方保留路程；同到达先后仅抽一次", () => {
    const calls: number[] = []; const rng: RandomSource = { ...fixed(), chance: (p) => { calls.push(p); return true } }
    const report = simulateBattle(fighter("甲"), fighter("乙", { stats: { ...fighter("乙").stats, speed: 50 } }), rng, { ...BATTLE_CONFIG, actionLimit: 3 })
    expect(report.facts.filter((f) => f.type === "action").map((f) => [f.actor, f.time])).toEqual([["甲", 100], ["甲", 200], ["乙", 200]])
    expect(calls).toEqual([0.5])
  })
  it("速度3与1数学同到达仍抽签，近而不同不抽签", () => {
    let ties = 0; const rng: RandomSource = { ...fixed(), chance: (p) => { if (p === 0.5) ties++; return true } }
    simulateBattle(fighter("甲", { stats: { ...fighter("甲").stats, speed: 3 } }), fighter("乙", { stats: { ...fighter("乙").stats, speed: 1 } }), rng, { ...BATTLE_CONFIG, actionLimit: 8 })
    expect(ties).toBe(2)
    ties = 0
    simulateBattle(fighter("甲"), fighter("乙", { stats: { ...fighter("乙").stats, speed: 99.99999 } }), rng, { ...BATTLE_CONFIG, actionLimit: 1 })
    expect(ties).toBe(0)
  })
  it("变速保留已跑路程，立即改变剩余等待", () => {
    const slow: BuffDefinition = { ...buff("减速", 0), modifiers: [{ stat: "speed", kind: "percent", value: -0.5 }], duration: 10, reapply: "refresh" }
    const p = fighter("甲", { moves: [move({ enemyEffects: [{ type: "buff", chance: 1, buff: slow }] })] })
    const e = fighter("乙", { stats: { ...fighter("乙").stats, speed: 50 } })
    const actions = run(p, e, 4).facts.filter((f) => f.type === "action")
    // t100乙已跑5000，速度降25后还需200；甲t200再次施加但不叠速（刷新）。
    expect(actions[0]?.time).toBe(100)
    expect(actions[1]?.time).toBe(200)
    expect(actions.find((f) => f.actor === "乙")?.time).toBe(300)
  })
  it("回气完整计算一次取整，百分比项不乘效率", () => {
    expect(actionQiRecovery({ ...BASE_BATTLE_STATS, qiRecovery: 3, qiRecoveryFlat: 2, qiRecoveryEfficiency: 0.5, maxQi: 100, qiRecoveryPercent: 0.04 })).toBe(11)
    const p = fighter("甲", { qi: 7, stats: { ...fighter("甲").stats, qiRecovery: 3 }, moves: [move({ qiCost: 10 })] })
    const report = run(p, quiet(), 1)
    expect(releases(report)[0]?.move).toBe("招式"); expect(report.player.qi).toBe(0)
  })
  it("真气不足回退普攻，不额外回气；零消耗可连续释放", () => {
    const p = fighter("甲", { qi: 0, moves: [move({ qiCost: 1 })] })
    expect(releases(run(p, quiet(), 2)).map((f) => f.move)).toEqual(["普攻", "普攻"])
    expect(releases(run({ ...p, moves: [move()] }, quiet(), 2)).map((f) => f.move)).toEqual(["招式", "招式"])
  })
  it("CD2跳过行动2、3，行动4再用；新CD不当次扣", () => {
    expect(releases(run(fighter("甲", { moves: [move({ cooldown: 2 })] }), quiet(), 4)).map((f) => f.move)).toEqual(["招式", "普攻", "普攻", "招式"])
  })
  it.each([1, 2])("蓄力%d只准备时扣气，释放才开CD，每次等待仍回气", (charge) => {
    const report = run(fighter("甲", { qi: 20, stats: { ...fighter("甲").stats, qiRecovery: 1 }, moves: [move({ charge, qiCost: 10, cooldown: 2 })] }), quiet(), charge + 2)
    expect(report.facts.filter((f) => f.type === "move").map((f) => f.phase)).toEqual(charge === 1 ? ["prepare", "release", "release"] : ["prepare", "wait", "release", "release"])
    expect(report.player.qi).toBe(20 + charge + 2 - 10)
    expect(releases(report).map((f) => f.move)).toEqual(["招式", "普攻"])
  })
  it("正负主动Buff分别竞争、层数实时改变，常驻词条相加", () => {
    const base = { ...BASE_BATTLE_STATS, physicalAttack: 100 }
    const q = active(buff("琴心", 0.3)); const p = active(buff("破势", 0.05), 5)
    const mods = [{ stat: "physicalAttack" as const, kind: "flat" as const, value: 10 }, { stat: "physicalAttack" as const, kind: "flat" as const, value: 20 }]
    expect(deriveBattleStats(base, mods, [q, p]).physicalAttack).toBe(169)
    expect(deriveBattleStats(base, [], [q, { ...p, stacks: 7 }]).physicalAttack).toBe(135)
    expect(deriveBattleStats(base, [], [q, active(buff("负一", -0.1)), active(buff("负二", -0.2))]).physicalAttack).toBeCloseTo(110)
    expect(deriveBattleStats(base, [{ stat: "physicalAttack", kind: "flat", value: -200 }, { stat: "physicalAttack", kind: "percent", value: -2 }]).physicalAttack).toBe(0)
  })
  it("新Buff当次不扣、弱Buff继续存在，到期强者让位", () => {
    const p = fighter("甲", { moves: [move({ cooldown: 10, selfEffects: [{ type: "buff", buff: buff("短增益", 0.3, { duration: 1 }) }] })] })
    const facts = run(p, quiet(), 3).facts
    const expired = facts.findIndex((f) => f.type === "buff" && f.change === "expire")
    const second = facts.findIndex((f) => f.type === "action" && f.number === 2)
    expect(expired).toBeGreaterThan(second)
  })
  it("多段共享命中暴击，先增益/减防后逐段结算", () => {
    const p = fighter("甲", { stats: { ...fighter("甲").stats, physicalAttack: 10, critical: 400 }, moves: [move({ segments: [{ type: "physical", multiplier: 1 }, { type: "physical", multiplier: 1 }], selfEffects: [{ type: "buff", buff: buff("增攻", 1) }], enemyEffects: [{ type: "buff", chance: 1, buff: { ...buff("减防", 0), modifiers: [{ stat: "physicalDefense", kind: "flat", value: -50 }] } }] })] })
    const report = run(p, fighter("敌", { stats: { ...quiet().stats, physicalDefense: 100 } }), 1)
    expect(report.facts.filter((f) => f.type === "hit")).toHaveLength(1)
    expect(report.facts.filter((f) => f.type === "damage").map((f) => f.damage)).toEqual([20, 20])
    expect(report.actions).toBe(1)
  })
  it("超额穿透无额外收益，小数伤害取整允许0", () => {
    const p = fighter("甲", { stats: { ...fighter("甲").stats, physicalAttack: 10, physicalPenetration: 999 } })
    expect(run(p, quiet(), 1).facts.find((f) => f.type === "damage")?.damage).toBe(10)
    expect(run({ ...p, stats: { ...p.stats, physicalAttack: 0.99 } }, quiet(), 1).facts.find((f) => f.type === "damage")?.damage).toBe(0)
  })
  it("满血排除纯治疗；纯自身不判命中暴击且战报目标为自身", () => {
    const heal = move({ segments: [], selfEffects: [{ type: "heal", flat: 5, maxHpRatio: 0 }] })
    const p = fighter("甲", { moves: [heal] })
    expect(releases(run(p, quiet(), 1))[0]?.move).toBe("普攻")
    const report = run({ ...p, hp: 50 }, quiet(), 1)
    expect(report.facts.some((f) => f.type === "hit")).toBe(false)
    expect(releases(report)[0]?.target).toBe("甲"); expect(report.player.hp).toBe(55)
  })
  it("开场被动同类最大异类相加，较弱来源也发动；第二次自身行动到期", () => {
    const p = fighter("甲", { shields: [shield("弱", 40), shield("强", 60), shield("天赋", 30, "talent"), shield("装备", 10, "equipment")] })
    const report = run(p, quiet(), 4)
    const shields = report.facts.filter((f) => f.type === "shield")
    expect(shields[0]?.baseAdded).toBe(100); expect(shields[0]?.sources).toEqual(["弱", "强", "天赋", "装备"])
    expect(shields).toHaveLength(1)
    const expired = report.facts.findIndex((f) => f.type === "resource" && f.reason === "护盾到期")
    expect(expired).toBeGreaterThan(report.facts.findIndex((f) => f.type === "action" && f.number === 2))
  })
  it("主动新盾追加池；倍率改变只缩放余量，战后清空", () => {
    const p = fighter("甲", { shields: [shield("开场", 20)], moves: [move({ segments: [], selfEffects: [{ type: "shield", source: shield("新盾", 80, "active") }] })] })
    const report = run(p, quiet(), 1)
    expect(report.facts.filter((f) => f.type === "shield").map((f) => f.actual)).toEqual([20, 100])
    expect(report.player.shield).toBe(0)
  })
  it("盾吸收与气血损失不分开取整，保留伤害守恒", () => {
    const p = fighter("甲", { stats: { ...fighter("甲").stats, physicalAttack: 1 } })
    const e = fighter("敌", { stats: { ...quiet().stats, shieldPower: 0.6 }, shields: [shield("小盾", 1)] })
    const hit = run(p, e, 1).facts.find((f) => f.type === "damage")
    expect(hit?.absorbed).toBe(0.6); expect(hit?.hpLost).toBe(0.4)
    expect(hit && hit.absorbed + hit.hpLost + hit.overkill).toBe(hit?.damage)
  })
  it("盾倍率0不判破盾、不提早开始冷却", () => {
    const e = fighter("敌", { stats: { ...fighter("敌").stats, shieldPower: 0 }, shields: [shield("停用盾", 10)] })
    const report = run(fighter("甲", { stats: { ...fighter("甲").stats, physicalAttack: 1 } }), e, 3)
    expect(report.facts.filter((f) => f.type === "shield" && f.actor === "敌")).toHaveLength(1)
    expect(report.facts.some((f) => f.type === "resource" && f.reason === "护盾击破")).toBe(false)
  })
  it("行动上限包含准备与等待；死亡优先，多段击杀立即截断", () => {
    expect(run(fighter("甲", { moves: [move({ charge: 2 })] }), quiet(), 2).outcome).toBe("draw")
    const p = fighter("甲", { stats: { ...fighter("甲").stats, physicalAttack: 100 }, moves: [move({ segments: [{ type: "physical", multiplier: 1 }, { type: "physical", multiplier: 1 }] })] })
    const report = run(p, { ...quiet(), hp: 1 }, 1)
    expect(report.outcome).toBe("victory"); expect(report.facts.filter((f) => f.type === "damage")).toHaveLength(1)
  })
  it("坏配置不能生成NaN战报", () => {
    expect(() => run(fighter("甲", { modifiers: [{ stat: "physicalAttack", kind: "flat", value: NaN }] }))).toThrow("有限")
    expect(() => run(fighter("甲", { moves: [move({ selfEffects: [{ type: "buff", buff: buff("坏", 1, { duration: 0 }) }] })] }))).toThrow("期限")
  })
  it("明确打断不退款不开CD，下次行动重新准备，路程不重置", () => {
    const player = fighter("甲", { qi: 30, moves: [move({ charge: 2, qiCost: 10, cooldown: 9 })] })
    const enemy = fighter("乙", { stats: { ...fighter("乙").stats, speed: 75 }, moves: [move({ enemyEffects: [{ type: "interrupt", chance: 1 }] })] })
    const report = run(player, enemy, 3)
    expect(report.facts.filter((f): f is Extract<BattleFact, { type: "move" }> => f.type === "move" && f.actor === "甲").map((f) => f.phase)).toEqual(["prepare", "prepare"])
    expect(report.player.qi).toBe(10)
    expect(report.facts.filter((f): f is Extract<BattleFact, { type: "action" }> => f.type === "action" && f.actor === "甲").map((f) => f.time)).toEqual([100, 200])
    expect(report.facts.find((f) => f.type === "interrupt")?.cancelled).toBe(true)
  })
  it("未命中仍耗气开CD，敌方效果不触发", () => {
    const p = fighter("甲", { qi: 20, stats: { ...fighter("甲").stats, hit: 0 }, moves: [move({ qiCost: 5, cooldown: 2, enemyEffects: [{ type: "interrupt", chance: 1 }] })] })
    const report = simulateBattle(p, quiet(), { ...fixed(), chance: () => false }, { ...BATTLE_CONFIG, actionLimit: 4 })
    expect(releases(report).map((f) => f.move)).toEqual(["招式", "普攻", "普攻", "招式"])
    expect(report.player.qi).toBe(10)
    expect(report.facts.filter((f) => f.type === "hit").every((f) => !f.hit)).toBe(true)
    expect(report.facts.some((f) => f.type === "interrupt")).toBe(false)
  })
  it("强Buff结束后仍在的弱Buff重新贡献，不被删除或暂停", () => {
    const p = fighter("甲", { stats: { ...fighter("甲").stats, physicalAttack: 100 }, buffs: [active(buff("强", 0.5, { duration: 1 })), active(buff("弱", 0.2, { duration: 3 }))] })
    const report = run(p, quiet(), 3)
    expect(report.facts.filter((f) => f.type === "damage").map((f) => f.damage)).toEqual([150, 120, 120])
  })
  it("战报记录开场与每回合双方实时战斗数值快照（含Buff变化与跑条进度）", () => {
    const p = fighter("甲", {
      stats: { ...fighter("甲").stats, physicalAttack: 100, speed: 100 },
      buffs: [active(buff("强", 0.5, { duration: 1 })), active(buff("弱", 0.2, { duration: 3 }))],
    })
    const e = fighter("乙", { stats: { ...quiet().stats, speed: 50 } })
    const report = run(p, e, 2)
    expect(report.snapshots).toHaveLength(3)
    // 开场：强Buff(+50%)压过弱Buff(+20%)，物攻=150，跑条均为0
    expect(report.snapshots?.[0]?.turn).toBe(0)
    expect(report.snapshots?.[0]?.player.stats.physicalAttack).toBe(150)
    expect(report.snapshots?.[0]?.player.distance).toBe(0)
    expect(report.snapshots?.[0]?.enemy.distance).toBe(0)
    // 第1回合结束：强Buff已过期，仅剩弱Buff(+20%)，物攻回到120；甲跑条清0，乙保留5000
    expect(report.snapshots?.[1]?.turn).toBe(1)
    expect(report.snapshots?.[1]?.actorId).toBe("甲")
    expect(report.snapshots?.[1]?.player.stats.physicalAttack).toBe(120)
    expect(report.snapshots?.[1]?.player.distance).toBe(0)
    expect(report.snapshots?.[1]?.enemy.distance).toBe(5000)
    expect(report.snapshots?.[1]?.player.buffs.map((b) => b.name)).toEqual(["弱"])
  })
})

describe("五行属性强化/抗性（仿 DNF）与伤害属性跟随", () => {
  it("deriveBattleStats 保留负值属强/属抗，deriveAffinityElementModifiers 低于基准 220 产出负值且无 -0", () => {
    const derived = deriveBattleStats(
      { ...BASE_BATTLE_STATS },
      [
        { stat: "woodBoost", kind: "flat", value: -24 },
        { stat: "fireResist", kind: "flat", value: -30 },
      ],
      [active({ ...buff("减抗", 0), modifiers: [{ stat: "waterResist", kind: "flat", value: -18 }], duration: 2, reapply: "refresh" })],
    )
    expect(derived.woodBoost).toBe(-24)
    expect(derived.fireResist).toBe(-30)
    expect(derived.waterResist).toBe(-18)

    const affMods = deriveAffinityElementModifiers({
      wood: 720,   // +500 => boost +40, resist +30
      fire: 220,   // 0    => boost 0, resist 0
      earth: -30,  // -250 => boost -20, resist -15
      metal: 470,  // +250 => boost +20, resist +15
      water: 270,  // +50  => boost +4, resist +3
    })
    const map = new Map(affMods.map((m) => [m.stat, m.value]))
    expect(map.get("woodBoost")).toBe(40)
    expect(map.get("woodResist")).toBe(30)
    expect(Object.is(map.get("fireBoost"), 0)).toBe(true)
    expect(Object.is(map.get("fireResist"), 0)).toBe(true)
    expect(map.get("earthBoost")).toBe(-20)
    expect(map.get("earthResist")).toBe(-15)
  })

  it("DNF 属强/属抗倍率公式：+220 翻倍、负属强减伤、负属抗增伤、超高属抗保底 10%", () => {
    const cfg = { elementK: 220, elementMinMultiplier: 0.1 }
    expect(computeElementalMultiplier({ ...BASE_BATTLE_STATS, fireBoost: 220 }, { ...BASE_BATTLE_STATS, fireResist: 0 }, "火", cfg)).toBeCloseTo(2.0, 6)
    expect(computeElementalMultiplier({ ...BASE_BATTLE_STATS, woodBoost: -44 }, { ...BASE_BATTLE_STATS, woodResist: 0 }, "木", cfg)).toBeCloseTo(0.8, 6)
    expect(computeElementalMultiplier({ ...BASE_BATTLE_STATS, waterBoost: 0 }, { ...BASE_BATTLE_STATS, waterResist: -44 }, "水", cfg)).toBeCloseTo(1.2, 6)
    expect(computeElementalMultiplier({ ...BASE_BATTLE_STATS, earthBoost: 0 }, { ...BASE_BATTLE_STATS, earthResist: 500 }, "土", cfg)).toBeCloseTo(0.1, 6)
  })

  it("无属性武技跟随主修心法五行打出属性物理伤害；有属性武技固定自身五行；无心法保持无属性", () => {
    const playerWood = fighter("甲", {
      element: "木",
      stats: { ...BASE_BATTLE_STATS, physicalAttack: 100, physicalDefense: 0, magicalAttack: 100, woodBoost: 110, fireBoost: 0, speed: 100, hit: 999, critical: 0 },
      moves: [move({ id: "万剑归宗", name: "万剑归宗", artKind: "unattributed", weaponType: "剑", segments: [{ type: "physical", multiplier: 1 }] })],
    })
    const enemyWeakWood = fighter("敌", {
      stats: { ...BASE_BATTLE_STATS, maxHp: 1000, physicalDefense: 0, magicalDefense: 0, woodResist: -110, speed: 1 },
    })
    // 木强 110 - 木抗(-110) = 220 => 倍率 2.0 => 伤害 200（木属性物理伤害）
    const woodReport = run(playerWood, enemyWeakWood, 1)
    const woodDmg = woodReport.facts.find((f) => f.type === "damage")
    expect(woodDmg).toMatchObject({ damageType: "physical", element: "木", damage: 200 })

    // 有属性火武技覆盖自身木元素
    const fireCast = run(
      { ...playerWood, moves: [move({ id: "炎弹", name: "炎弹", artKind: "attributed", element: "火", segments: [{ type: "magical", multiplier: 1 }] })] },
      { ...enemyWeakWood, stats: { ...enemyWeakWood.stats, fireResist: 0 } },
      1,
    )
    expect(fireCast.facts.find((f) => f.type === "damage")).toMatchObject({ damageType: "magical", element: "火", damage: 100 })

    // 未设主修心法时无属性武技不带 element 字段
    const neutral = run({ ...playerWood, element: undefined }, enemyWeakWood, 1)
    const neutralDmg = neutral.facts.find((f) => f.type === "damage")
    expect(neutralDmg?.type === "damage" ? neutralDmg.element : "unexpected").toBeUndefined()
    expect(neutralDmg?.damage).toBe(100)

    // 非法 elementK / elementMinMultiplier 被拒绝
    expect(() => simulateBattle(playerWood, enemyWeakWood, fixed(), { ...BATTLE_CONFIG, elementK: 0 })).toThrow(/缩放常数/)
    expect(() => simulateBattle(playerWood, enemyWeakWood, fixed(), { ...BATTLE_CONFIG, elementMinMultiplier: 1.5 })).toThrow(/保底倍率/)
  })
})
