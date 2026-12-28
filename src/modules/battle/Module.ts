import { emitEvent } from "../../core/index.ts"
import type { GameModule, ModuleBus } from "../../core/index.ts"
import type { RandomSource } from "../rng/index.ts"
import { BusRandomSource, weightedPick } from "../rng/index.ts"
import { BATTLE_CONFIG } from "../../data/module/battle/index.ts"
import { battleStart, battleReveal, battleClose } from "./Command.ts"
import { battleResolved } from "./Events.ts"
import { battleStateQuery } from "./Query.ts"
import { emptyBattleState } from "./StateSchema.ts"
import type { ActiveBuff, BattleConfig, BattleFact, BattleMove, BattleReport, BattleState, BattleTurnSnapshot, BuffDefinition, FighterInput, FighterTurnState, ResourceSnapshot, ShieldSource } from "./StateSchema.ts"
import { actionQiRecovery, computeElementalMultiplier, deriveBattleStats, shieldBatchBase } from "./Attributes.ts"

interface Fighter {
  input: FighterInput; hp: number; qi: number; distance: number; actions: number
  buffs: ActiveBuff[]; readyAt: Record<string, number>
  charge: { move: BattleMove; releaseAt: number } | null
  shieldBase: number; shieldExpiresAt: number
  passives: { source: ShieldSource; waiting: boolean; readyAt: number }[]
  passiveTriggers: Record<string, number>
}
const BASIC_ATTACK: BattleMove = {
  id: "普攻", name: "普攻", weight: 0, qiCost: 0, cooldown: 0, charge: 0,
  segments: [{ type: "physical", multiplier: 1 }], selfEffects: [], enemyEffects: [],
}
const statsOf = (fighter: Fighter) => deriveBattleStats(fighter.input.stats, fighter.input.modifiers, fighter.buffs)
const snapshot = (fighter: Fighter): ResourceSnapshot => ({ hp: fighter.hp, qi: fighter.qi, shield: fighter.shieldBase * statsOf(fighter).shieldPower })
const moveTarget = (actor: Fighter, target: Fighter, move: BattleMove): string => move.segments.length === 0 && move.enemyEffects.length === 0 ? actor.input.id : target.input.id

/** 同一同步模拟用于生产、Simulator 与测试；只消费传入 RNG，绝不推进世界 Tick。 */
export function simulateBattle(player: FighterInput, enemy: FighterInput, rng: RandomSource, config: BattleConfig = BATTLE_CONFIG): BattleReport {
  validateBattle(config, [player, enemy])
  const facts: BattleFact[] = []
  const create = (input: FighterInput): Fighter => ({
    input: structuredClone(input), hp: input.hp, qi: input.qi, distance: 0, actions: 0,
    buffs: structuredClone([...(input.buffs ?? [])]), readyAt: {}, charge: null,
    shieldBase: 0, shieldExpiresAt: 0,
    passives: (input.shields ?? []).map((source) => ({ source, waiting: false, readyAt: 0 })),
    passiveTriggers: {},
  })
  const left = create(player); const right = create(enemy)
  const snapshots: BattleTurnSnapshot[] = []
  const captureFighter = (f: Fighter): FighterTurnState => {
    const stats = statsOf(f)
    return {
      id: f.input.id,
      name: f.input.name,
      hp: f.hp,
      qi: f.qi,
      shield: f.shieldBase * stats.shieldPower,
      distance: f.distance,
      stats: { ...stats },
      buffs: f.buffs.map((b) => ({
        id: b.definition.id,
        name: b.definition.name,
        stacks: b.stacks,
        remaining: b.remaining,
        ...(b.world ? { world: true } : {}),
        modifiers: b.definition.modifiers.map((m) => ({ ...m })),
      })),
      ...(f.input.passives && f.input.passives.length > 0
        ? { passives: f.input.passives.map((p) => ({ ...p })) }
        : {}),
    }
  }
  let actions = 0; let elapsed = 0
  const resource = (f: Fighter, reason: string, change: () => void) => {
    const before = snapshot(f)
    change()
    const after = snapshot(f)
    if (before.hp !== after.hp || before.qi !== after.qi || before.shield !== after.shield) facts.push({ type: "resource", actor: f.input.id, reason, before, after })
  }
  const clamp = (f: Fighter) => resource(f, "上限截断", () => {
    const stats = statsOf(f)
    f.hp = Math.min(f.hp, stats.maxHp); f.qi = Math.min(f.qi, stats.maxQi)
  })
  const clearShield = (f: Fighter, reason: string) => {
    resource(f, reason, () => { f.shieldBase = 0 })
    f.shieldExpiresAt = 0
    for (const passive of f.passives) if (passive.waiting) {
      passive.waiting = false
      passive.readyAt = f.actions + passive.source.cooldownActions + (passive.source.cooldownActions > 0 ? 1 : 0)
    }
  }
  const addShields = (f: Fighter, sources: readonly ShieldSource[], opening: boolean) => {
    if (sources.length === 0) return
    const baseAdded = shieldBatchBase(sources, statsOf(f).maxHp)
    f.shieldBase += baseAdded
    f.shieldExpiresAt = f.actions + Math.max(...sources.map((s) => s.retainActions ?? (opening ? 2 : 1)))
    facts.push({ type: "shield", actor: f.input.id, sources: sources.map((s) => s.id), baseAdded, actual: snapshot(f).shield, expiresAtAction: f.shieldExpiresAt })
  }
  const passives = (f: Fighter, opening: boolean) => {
    if (snapshot(f).shield !== 0) return
    const ready = f.passives.filter((p) => !p.waiting && p.readyAt <= f.actions)
    for (const passive of ready) passive.waiting = true
    addShields(f, ready.map((p) => p.source), opening)
    // 数值为零也算发动；只在期限到达时开始冷却，不反复触发。
  }
  const applyBuff = (actor: Fighter, target: Fighter, definition: BuffDefinition) => {
    let buff = target.buffs.find((b) => b.definition.id === definition.id && !b.world)
    if (buff?.definition.reapply === "ignore") return
    if (buff === undefined) {
      buff = { definition, stacks: 1, remaining: definition.duration, appliedAtAction: target.actions }
      target.buffs.push(buff)
    } else {
      if (definition.reapply === "stack") buff.stacks = Math.min(definition.maxStacks, buff.stacks + 1)
      buff.remaining = definition.duration
      buff.appliedAtAction = target.actions
    }
    facts.push({ type: "buff", actor: actor.input.id, target: target.input.id, buff: definition.name, stacks: buff.stacks, change: "apply" })
    clamp(target)
  }
  const dead = () => left.hp <= 0 || right.hp <= 0
  const release = (actor: Fighter, target: Fighter, move: BattleMove) => {
    facts.push({ type: "move", actor: actor.input.id, target: moveTarget(actor, target, move), move: move.name, phase: "release" })
    actor.readyAt[move.id] = actor.actions + move.cooldown + 1
    // 一次释放的自身增益先全部落地；同批主动盾按类别聚合。
    const shields: ShieldSource[] = []
    for (const effect of move.selfEffects) {
      if (effect.type === "buff") applyBuff(actor, actor, effect.buff)
      else if (effect.type === "heal") resource(actor, "治疗", () => {
        const stats = statsOf(actor)
        actor.hp = Math.min(stats.maxHp, actor.hp + effect.flat + stats.maxHp * effect.maxHpRatio)
      })
      else shields.push(effect.source)
    }
    addShields(actor, shields, false)
    if (move.segments.length === 0 && move.enemyEffects.length === 0) return
    const attackStats = statsOf(actor); const defenseStats = statsOf(target)
    const hitChance = 0.8 + 0.2 * Math.sqrt(attackStats.hit / (defenseStats.evasion + config.hitK))
    const hit = hitChance >= 1 || rng.chance(hitChance)
    const critChance = Math.sqrt(Math.max(0, attackStats.critical) / config.criticalK)
    const critical = hit && (critChance >= 1 || (critChance > 0 && rng.chance(critChance)))
    facts.push({ type: "hit", actor: actor.input.id, target: target.input.id, hit, critical })
    if (!hit) return
    for (const effect of move.enemyEffects) {
      if (effect.chance < 1 && !rng.chance(effect.chance)) continue
      if (effect.type === "buff") applyBuff(actor, target, effect.buff)
      else {
        const cancelled = target.charge !== null
        target.charge = null
        facts.push({ type: "interrupt", actor: actor.input.id, target: target.input.id, cancelled })
      }
    }
    for (const [index, segment] of move.segments.entries()) {
      const a = statsOf(actor); const d = statsOf(target)
      const attack = segment.type === "physical" ? a.physicalAttack : a.magicalAttack
      const defense = segment.type === "physical" ? d.physicalDefense : d.magicalDefense
      const penetration = segment.type === "physical" ? a.physicalPenetration : a.magicalPenetration
      const effectiveElement = move.element ?? actor.input.element
      const elementMultiplier = effectiveElement !== undefined ? computeElementalMultiplier(a, d, effectiveElement, config) : 1
      const damage = Math.floor(attack * segment.multiplier * config.defenseK / (Math.max(0, defense - penetration) + config.defenseK) * (critical ? a.criticalDamage : 1) * elementMultiplier)
      const actualShield = target.shieldBase * d.shieldPower
      const absorbed = Math.min(actualShield, damage)
      if (absorbed > 0) {
        target.shieldBase = absorbed === actualShield ? 0 : Math.max(0, target.shieldBase - absorbed / d.shieldPower)
        if (target.shieldBase === 0) clearShield(target, "护盾击破")
      }
      const hpLost = Math.min(target.hp, damage - absorbed)
      target.hp -= hpLost
      facts.push({
        type: "damage",
        actor: actor.input.id,
        target: target.input.id,
        segment: index + 1,
        damageType: segment.type,
        ...(effectiveElement !== undefined ? { element: effectiveElement } : {}),
        damage,
        absorbed,
        hpLost,
        overkill: damage - absorbed - hpLost,
        after: snapshot(target),
      })
      if (target.hp <= 0) {
        facts.push({ type: "death", actor: target.input.id })
        return
      }
    }
  }
  const act = (actor: Fighter, target: Fighter) => {
    actor.actions++; actions++
    facts.push({ type: "action", actor: actor.input.id, number: actor.actions, time: elapsed, distance: actor.distance })
    if (actor.shieldExpiresAt > 0 && actor.actions >= actor.shieldExpiresAt) clearShield(actor, "护盾到期")
    passives(actor, false)
    resource(actor, "行动回气", () => { actor.qi = Math.min(statsOf(actor).maxQi, actor.qi + actionQiRecovery(statsOf(actor))) })
    if (actor.charge !== null) {
      const { move, releaseAt } = actor.charge
      if (actor.actions >= releaseAt) { actor.charge = null; release(actor, target, move) }
      else facts.push({ type: "move", actor: actor.input.id, target: moveTarget(actor, target, move), move: move.name, phase: "wait" })
    } else {
      const available = actor.input.moves.filter((move) => {
        const healingOnly = move.segments.length === 0 && move.enemyEffects.length === 0 && move.selfEffects.length > 0 && move.selfEffects.every((effect) => effect.type === "heal")
        return move.weight > 0 && (actor.readyAt[move.id] ?? 0) <= actor.actions && move.qiCost <= actor.qi && !(healingOnly && actor.hp >= statsOf(actor).maxHp)
      })
      const move = weightedPick(available, (m) => m.weight, rng) ?? BASIC_ATTACK
      resource(actor, "招式消耗", () => { actor.qi -= move.qiCost })
      if (move.charge > 0) {
        actor.charge = { move, releaseAt: actor.actions + move.charge }
        facts.push({ type: "move", actor: actor.input.id, target: moveTarget(actor, target, move), move: move.name, phase: "prepare" })
      } else release(actor, target, move)
    }
    actor.distance = 0
    if (dead()) return
    // 自身行动被动（如二阶段觉醒/周期叠攻/护盾/回春）：严格零 RNG
    for (const passive of actor.input.passives ?? []) {
      if (passive.trigger !== "on_self_action") continue
      const triggered = actor.passiveTriggers[passive.id] ?? 0
      if (passive.maxTriggers !== undefined && triggered >= passive.maxTriggers) continue
      if (actor.actions % (passive.everyActions ?? 1) !== 0) continue
      if (passive.hpBelowRatio !== undefined && actor.hp > statsOf(actor).maxHp * passive.hpBelowRatio) continue
      actor.passiveTriggers[passive.id] = triggered + 1
      const healRatio = passive.selfHealRatio
      if (healRatio !== undefined && healRatio > 0) {
        resource(actor, "被动回春", () => {
          const s = statsOf(actor)
          actor.hp = Math.min(s.maxHp, actor.hp + Math.floor(s.maxHp * healRatio))
        })
      }
      if (passive.selfBuff) applyBuff(actor, actor, passive.selfBuff)
      if (passive.selfShield) addShields(actor, [passive.selfShield], false)
    }
    // 对手被动（如雷劫化形、首领领域光环）：在当前行动者完成出手且对手仍存活时，造成固定元素属性伤害（严格零 RNG）
    for (const passive of target.input.passives ?? []) {
      if (passive.trigger !== "on_opponent_action") continue
      let damage = passive.fixedDamage
      if (passive.scaleWithTargetResist) {
        damage = Math.max(1, Math.floor(damage * computeElementalMultiplier(statsOf(target), statsOf(actor), passive.element, config)))
      }
      if (passive.unshieldedMultiplier !== undefined && actor.shieldBase <= 0) {
        damage = Math.max(1, Math.floor(damage * passive.unshieldedMultiplier))
      }
      const d = statsOf(actor)
      const actualShield = actor.shieldBase * d.shieldPower
      const absorbed = Math.min(actualShield, damage)
      if (absorbed > 0) {
        actor.shieldBase = absorbed === actualShield ? 0 : Math.max(0, actor.shieldBase - absorbed / d.shieldPower)
        if (actor.shieldBase === 0) clearShield(actor, "护盾击破")
      }
      const hpLost = Math.min(actor.hp, damage - absorbed)
      actor.hp -= hpLost
      facts.push({
        type: "passive_damage",
        actor: target.input.id,
        target: actor.input.id,
        passive: passive.name,
        element: passive.element,
        damage,
        absorbed,
        hpLost,
        overkill: damage - absorbed - hpLost,
        after: snapshot(actor),
      })
      if (actor.hp <= 0) {
        facts.push({ type: "death", actor: actor.input.id })
        return
      }
    }
    for (const buff of actor.buffs) if (!buff.world && buff.appliedAtAction < actor.actions) buff.remaining--
    for (const buff of actor.buffs.filter((b) => !b.world && b.remaining <= 0)) facts.push({ type: "buff", actor: actor.input.id, target: actor.input.id, buff: buff.definition.name, stacks: 0, change: "expire" })
    actor.buffs = actor.buffs.filter((buff) => buff.world || buff.remaining > 0)
    clamp(actor)
  }
  clamp(left); clamp(right)
  if (!dead()) { passives(left, true); passives(right, true) }
  else for (const f of [left, right]) if (f.hp <= 0) facts.push({ type: "death", actor: f.input.id })
  snapshots.push({
    turn: 0,
    factStartIndex: 0,
    factEndIndex: facts.length,
    actorId: null,
    time: 0,
    distanceMax: config.distance,
    player: captureFighter(left),
    enemy: captureFighter(right),
  })
  while (!dead() && actions < config.actionLimit) {
    const ls = statsOf(left).speed; const rs = statsOf(right).speed
    const lw = Math.max(0, config.distance - left.distance) / ls
    const rw = Math.max(0, config.distance - right.distance) / rs
    const wait = Math.min(lw, rw)
    elapsed += wait
    left.distance = Math.min(config.distance, left.distance + wait * ls)
    right.distance = Math.min(config.distance, right.distance + wait * rs)
    // 仅容纳浮点运算的机器精度误差，不使用游戏时间级别的宽容差。
    const simultaneous = Math.abs(lw - rw) <= Number.EPSILON * 8 * Math.max(1, elapsed, lw, rw)
    if (simultaneous) { left.distance = config.distance; right.distance = config.distance }
    const first = simultaneous ? (rng.chance(0.5) ? left : right) : (lw < rw ? left : right)
    const factStartIndex = facts.length
    act(first, first === left ? right : left)
    snapshots.push({
      turn: actions,
      factStartIndex,
      factEndIndex: facts.length,
      actorId: first.input.id,
      time: elapsed,
      distanceMax: config.distance,
      player: captureFighter(left),
      enemy: captureFighter(right),
    })
  }
  const outcome = left.hp <= 0 ? "defeat" : right.hp <= 0 ? "victory" : "draw"
  // 战斗盾和战斗 Buff 不持久化。战斗内临时上限消失后只截超额，不补资源。
  for (const f of [left, right]) { f.buffs = f.buffs.filter((b) => b.world); clamp(f); clearShield(f, "战斗结束") }
  return { participants: { [player.id]: player.name, [enemy.id]: enemy.name }, outcome, actions, elapsed, player: snapshot(left), enemy: snapshot(right), facts, snapshots }
}

function validateBattle(config: BattleConfig, inputs: readonly FighterInput[]): void {
  const nonnegative = (n: number, label: string) => { if (!Number.isFinite(n) || n < 0) throw new RangeError(`${label}必须是非负有限数`) }
  const integer = (n: number, min: number, label: string) => { if (!Number.isSafeInteger(n) || n < min) throw new RangeError(`${label}必须是至少${min}的安全整数`) }
  const modifiers = (mods: readonly import("./StateSchema.ts").StatModifier[]) => {
    for (const mod of mods) if (!Number.isFinite(mod.value)) throw new RangeError("属性加值必须是有限数")
  }
  const buff = (b: BuffDefinition) => { integer(b.duration, 1, "增益期限"); integer(b.maxStacks, 1, "增益层数"); modifiers(b.modifiers) }
  const shield = (s: ShieldSource) => {
    nonnegative(s.amount, "护盾量"); nonnegative(s.maxHpRatio ?? 0, "护盾比例")
    integer(s.cooldownActions, 0, "护盾行动冷却"); integer(s.cooldownSeasons, 1, "护盾季度冷却")
    if (s.cooldownSeasons > 6) throw new RangeError("护盾季度冷却不能超过6")
    if (s.retainActions !== undefined) integer(s.retainActions, 1, "护盾保留次数")
  }
  if (!Number.isSafeInteger(config.actionLimit) || config.actionLimit < 1) throw new RangeError("战斗行动上限必须是正整数")
  for (const n of [config.distance, config.defenseK, config.hitK, config.criticalK]) if (!Number.isFinite(n) || n <= 0) throw new RangeError("战斗公式常量必须为正有限数")
  if (config.elementK !== undefined && (!Number.isFinite(config.elementK) || config.elementK <= 0)) throw new RangeError("属性强化缩放常数必须为正有限数")
  if (config.elementMinMultiplier !== undefined && (!Number.isFinite(config.elementMinMultiplier) || config.elementMinMultiplier <= 0 || config.elementMinMultiplier > 1)) throw new RangeError("属性最低保底倍率必须在 (0, 1] 内")
  if (inputs[0]?.id === inputs[1]?.id) throw new RangeError("双方战斗标识必须不同")
  for (const f of inputs) {
    for (const n of [...Object.values(f.stats), f.hp, f.qi]) if (!Number.isFinite(n)) throw new RangeError("战斗输入包含非有限数")
    if (f.hp < 0 || f.qi < 0) throw new RangeError("当前气血和真气不能为负")
    modifiers(f.modifiers ?? [])
    for (const b of f.buffs ?? []) { buff(b.definition); integer(b.stacks, 1, "当前层数"); integer(b.remaining, 1, "剩余期限") }
    for (const s of f.shields ?? []) shield(s)
    if (new Set((f.passives ?? []).map((p) => p.id)).size !== (f.passives ?? []).length) throw new RangeError("被动技能标识重复")
    for (const p of f.passives ?? []) {
      if (!p.id || !p.name) throw new RangeError("被动技能标识与名称不能为空")
      switch (p.trigger) {
        case "on_opponent_action": {
          if (!Number.isFinite(p.fixedDamage) || p.fixedDamage <= 0) throw new RangeError(`被动固定伤害必须为正有限数：${p.id}`)
          if (p.unshieldedMultiplier !== undefined && (!Number.isFinite(p.unshieldedMultiplier) || p.unshieldedMultiplier <= 0)) {
            throw new RangeError(`被动无盾增伤倍率必须为正有限数：${p.id}`)
          }
          break
        }
        case "on_self_action": {
          if (p.everyActions !== undefined) integer(p.everyActions, 1, "被动触发间隔")
          if (p.hpBelowRatio !== undefined && (!Number.isFinite(p.hpBelowRatio) || p.hpBelowRatio <= 0 || p.hpBelowRatio > 1)) {
            throw new RangeError(`被动气血阈值必须在 (0, 1] 内：${p.id}`)
          }
          if (p.maxTriggers !== undefined) integer(p.maxTriggers, 1, "被动最大触发次数")
          if (p.selfHealRatio !== undefined && (!Number.isFinite(p.selfHealRatio) || p.selfHealRatio <= 0 || p.selfHealRatio > 1)) {
            throw new RangeError(`被动回春比例必须在 (0, 1] 内：${p.id}`)
          }
          if (p.selfBuff === undefined && p.selfShield === undefined && p.selfHealRatio === undefined) {
            throw new RangeError(`自身行动被动至少需配置增益、护盾或回春之一：${p.id}`)
          }
          if (p.selfBuff !== undefined) buff(p.selfBuff)
          if (p.selfShield !== undefined) shield(p.selfShield)
          break
        }
        default: {
          const exhaustive: never = p
          throw new RangeError(`未知被动触发类型：${JSON.stringify(exhaustive)}`)
        }
      }
    }
    if (new Set(f.moves.map((m) => m.id)).size !== f.moves.length || new Set((f.shields ?? []).map((s) => s.id)).size !== (f.shields ?? []).length) throw new RangeError("武技或被动护盾标识重复")
    for (const m of f.moves) {
      if (!Number.isFinite(m.weight) || m.weight < 0 || !Number.isFinite(m.qiCost) || m.qiCost < 0 || !Number.isSafeInteger(m.cooldown) || m.cooldown < 0 || !Number.isSafeInteger(m.charge) || m.charge < 0) throw new RangeError(`武技参数非法：${m.id}`)
      for (const segment of m.segments) if (!Number.isFinite(segment.multiplier) || segment.multiplier < 0) throw new RangeError(`伤害倍率非法：${m.id}`)
      for (const effect of m.enemyEffects) if (!Number.isFinite(effect.chance) || effect.chance < 0 || effect.chance > 1) throw new RangeError(`附带效果概率非法：${m.id}`)
      for (const effect of m.selfEffects) {
        if (effect.type === "buff") buff(effect.buff)
        else if (effect.type === "heal") { nonnegative(effect.flat, "治疗量"); nonnegative(effect.maxHpRatio, "治疗比例") }
        else shield(effect.source)
      }
      for (const effect of m.enemyEffects) if (effect.type === "buff") buff(effect.buff)
    }
  }
}

function isolate(state: BattleState): BattleState {
  const copy = structuredClone(state)
  const freeze = (value: unknown): void => {
    if (value === null || typeof value !== "object") return
    Object.values(value).forEach(freeze); Object.freeze(value)
  }
  freeze(copy); return copy
}

export class BattleModule implements GameModule {
  private state: BattleState = isolate(emptyBattleState())
  constructor(private readonly config: BattleConfig = BATTLE_CONFIG) {}
  restore(state: BattleState): void {
    if (!Number.isSafeInteger(state.visible) || state.visible < 0 || state.visible > (state.report?.facts.length ?? 0)) throw new RangeError("战报播放位置非法")
    this.state = isolate(state)
  }
  getState(): BattleState { return this.state }
  start(player: FighterInput, enemy: FighterInput, rng: RandomSource): BattleReport {
    if (this.state.report !== null) throw new RangeError("战报尚未结束")
    const report = simulateBattle(player, enemy, rng, this.config)
    this.state = isolate({ report, visible: 0 }); return this.state.report!
  }
  reveal(all = false): void {
    const length = this.state.report?.facts.length ?? 0
    const visible = all ? length : Math.min(this.state.visible + 1, length)
    this.state = Object.freeze({ report: this.state.report, visible })
  }
  close(): void {
    if (this.state.report === null || this.state.visible < this.state.report.facts.length) throw new RangeError("请先看完战报或显示全部")
    this.state = isolate(emptyBattleState())
  }
  register(bus: ModuleBus): void {
    bus.registerCommand(battleStart, ({ player, enemy }) => {
      const report = this.start(player, enemy, new BusRandomSource(bus))
      bus.publishEvent(emitEvent(battleResolved, { report })); return report
    })
    bus.registerCommand(battleReveal, ({ all }) => this.reveal(all))
    bus.registerCommand(battleClose, () => this.close())
    bus.registerQuery(battleStateQuery, () => this.getState())
  }
}
