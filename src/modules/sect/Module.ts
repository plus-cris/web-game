import { emitEvent } from "../../core/index.ts"
import type { Command, GameModule, ModuleBus, Query } from "../../core/index.ts"
import type { BattleReport } from "../battle/index.ts"
import { SECT_CONFIG } from "../../data/module/sect/index.ts"
import {
  sectAddContribution,
  sectAdvanceSeason,
  sectBuyTreasury,
  sectExecuteMission,
  sectInitialize,
  sectJoin,
  sectLearnScripture,
  sectLeave,
  sectPromote,
  sectSettlePending,
} from "./Command.ts"
import {
  sectContributionChanged,
  sectJoined,
  sectLeft,
  sectMissionCompleted,
  sectPromoted,
  sectTreasuryPurchased,
} from "./Events.ts"
import { querySectLoadout, sectLoadoutQuery, sectStateQuery } from "./Query.ts"
import {
  createEmptySectState,
  isolateSectState,
} from "./StateSchema.ts"
import type {
  SectConfig,
  SectContext,
  SectDefinition,
  SectElementKey,
  SectMissionDefinition,
  SectScriptureListing,
  SectState,
  SectTreasuryListing,
} from "./StateSchema.ts"
import { validateSectConfig } from "./validateSectConfig.ts"

const AFFINITY_ELEMENT_LABELS: Readonly<Record<SectElementKey, string>> = {
  wood: "木",
  fire: "火",
  earth: "土",
  metal: "金",
  water: "水",
}

export interface SectModuleOptions {
  readonly config?: SectConfig
  readonly enforceFullCoverage?: boolean
  readonly blocker?: Query<string, void, { readonly reason: string } | null>
  readonly getContext?: Query<string, void, SectContext>
  readonly getCurrentSeason?: Query<string, void, number>
  readonly spendStones?: (amount: number) => Command<string, unknown, boolean>
  readonly addStones?: (amount: number) => Command<string, unknown, unknown>
  readonly addExp?: (baseAmount: number) => Command<string, unknown, unknown>
  readonly addItem?: (itemId: string, amount: number) => Command<string, unknown, unknown>
  readonly consumeItem?: (itemId: string, amount: number) => Command<string, unknown, boolean>
  readonly addCurrency?: (currencyId: string, amount: number) => Command<string, unknown, unknown>
  readonly learnTechnique?: (techniqueId: string) => Command<string, unknown, { readonly alreadyKnown: boolean }>
  readonly learnArt?: (artId: string) => Command<string, unknown, { readonly alreadyKnown: boolean }>
  readonly unlockBeast?: (beastId: string) => Command<string, unknown, unknown>
  readonly startBattle?: (enemyId: string) => Command<string, unknown, BattleReport>
  readonly changed?: () => void
}

function extractExpGained(rawResult: unknown, fallback: number): number {
  if (!Array.isArray(rawResult)) return fallback
  const found = rawResult.find(
    (entry): entry is { readonly type: string; readonly amount?: number } =>
      entry !== null && typeof entry === "object" && (entry as { readonly type?: unknown }).type === "cultivation.gained",
  )
  return typeof found?.amount === "number" ? found.amount : fallback
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

interface DefaultSectBundle {
  readonly config: SectConfig
  readonly sectsById: ReadonlyMap<string, SectDefinition>
  readonly sectIds: ReadonlySet<string>
  readonly guardianIds: ReadonlySet<string>
  readonly missionsById: ReadonlyMap<string, SectMissionDefinition>
  readonly treasuryById: ReadonlyMap<string, SectTreasuryListing>
  readonly scripturesById: ReadonlyMap<string, SectScriptureListing>
}

let cachedDefaultSect: DefaultSectBundle | null = null

function getDefaultSectBundle(): DefaultSectBundle {
  if (cachedDefaultSect !== null) return cachedDefaultSect
  const config = freezeDeep(structuredClone(SECT_CONFIG))
  const errors = validateSectConfig(config, { enforceFullCoverage: true })
  if (errors.length > 0) {
    throw new RangeError(`宗门配置非法：${errors.join("；")}`)
  }
  const sectsById = new Map(config.sects.map((s) => [s.id, s]))
  cachedDefaultSect = Object.freeze({
    config,
    sectsById,
    sectIds: new Set(sectsById.keys()),
    guardianIds: new Set(Object.keys(config.guardians)),
    missionsById: new Map(config.missions.map((m) => [m.id, m])),
    treasuryById: new Map(config.treasury.map((t) => [t.id, t])),
    scripturesById: new Map(config.scriptures.map((s) => [s.id, s])),
  })
  return cachedDefaultSect
}

/**
 * Sect Module：八大宗门拜入、职阶晋升试炼、任务悬赏、宝库兑换、藏经阁传功与季俸的唯一 Owner。
 */
export class SectModule implements GameModule {
  private state: SectState | null = null
  private readonly config: SectConfig
  private readonly sectsById: ReadonlyMap<string, SectDefinition>
  private readonly sectIds: ReadonlySet<string>
  private readonly guardianIds: ReadonlySet<string>
  private readonly missionsById: ReadonlyMap<string, SectMissionDefinition>
  private readonly treasuryById: ReadonlyMap<string, SectTreasuryListing>
  private readonly scripturesById: ReadonlyMap<string, SectScriptureListing>

  constructor(private readonly options: SectModuleOptions = {}) {
    const useDefault = options.config === undefined && (options.enforceFullCoverage ?? true) === true
    if (useDefault) {
      const bundle = getDefaultSectBundle()
      this.config = bundle.config
      this.sectsById = bundle.sectsById
      this.sectIds = bundle.sectIds
      this.guardianIds = bundle.guardianIds
      this.missionsById = bundle.missionsById
      this.treasuryById = bundle.treasuryById
      this.scripturesById = bundle.scripturesById
    } else {
      this.config = structuredClone(options.config ?? SECT_CONFIG)
      const errors = validateSectConfig(this.config, {
        enforceFullCoverage: options.enforceFullCoverage ?? options.config === undefined,
      })
      if (errors.length > 0) {
        throw new RangeError(`宗门配置非法：${errors.join("；")}`)
      }
      this.sectsById = new Map(this.config.sects.map((s) => [s.id, s]))
      this.sectIds = new Set(this.sectsById.keys())
      this.guardianIds = new Set(Object.keys(this.config.guardians))
      this.missionsById = new Map(this.config.missions.map((m) => [m.id, m]))
      this.treasuryById = new Map(this.config.treasury.map((t) => [t.id, t]))
      this.scripturesById = new Map(this.config.scriptures.map((s) => [s.id, s]))
    }
  }

  restore(state: SectState): void {
    this.state = isolateSectState(state, this.sectIds, this.guardianIds)
  }

  getState(): SectState | null {
    return this.state
  }

  private setState(next: SectState): SectState {
    const isolated = isolateSectState(next, this.sectIds, this.guardianIds)
    this.state = isolated
    this.options.changed?.()
    return isolated
  }

  private requireState(): SectState {
    if (this.state === null) {
      throw new RangeError("Sect 尚未初始化（缺 sect.initialize 或 restore）")
    }
    return this.state
  }

  private requireActiveSect(state: SectState): SectDefinition {
    if (state.currentSectId === null) {
      throw new RangeError("当前尚未拜入任何宗门")
    }
    const sect = this.sectsById.get(state.currentSectId)
    if (!sect) {
      throw new RangeError(`当前宗门不存在：${state.currentSectId}`)
    }
    return sect
  }

  private ensureNotBlocked(bus: ModuleBus): void {
    const block = this.options.blocker ? bus.executeQuery(this.options.blocker) : null
    if (block) throw new RangeError(block.reason)
  }

  private currentSeason(bus: ModuleBus): number {
    return this.options.getCurrentSeason ? bus.executeQuery(this.options.getCurrentSeason) : 0
  }

  private dispatchExpReward(bus: ModuleBus, amount: number): number {
    if (amount <= 0) return 0
    if (!this.options.addExp) return amount
    const res = bus.dispatchCommand(this.options.addExp(amount))
    return extractExpGained(res, amount)
  }

  private dispatchStonesReward(bus: ModuleBus, amount: number): number {
    if (amount <= 0) return 0
    if (this.options.addStones) bus.dispatchCommand(this.options.addStones(amount))
    return amount
  }

  register(bus: ModuleBus): void {
    bus.registerQuery(sectStateQuery, () => this.requireState())
    bus.registerQuery(sectLoadoutQuery, () => querySectLoadout(this.requireState(), this.config))

    bus.registerCommand(sectInitialize, () => {
      if (this.state !== null) {
        throw new RangeError("sect.initialize 不允许重复初始化")
      }
      this.setState(createEmptySectState())
    })

    bus.registerCommand(sectJoin, ({ sectId }) => {
      const state = this.requireState()
      this.ensureNotBlocked(bus)
      if (state.pendingBattle !== null) {
        throw new RangeError("尚有未结算的宗门战报，请先完成结算")
      }
      if (state.currentSectId !== null) {
        throw new RangeError(`当前已属「${state.currentSectId}」，须先退出方可改投他宗`)
      }
      const sect = this.sectsById.get(sectId)
      if (!sect) {
        throw new RangeError(`未知宗门：${sectId}`)
      }
      if (this.options.getContext) {
        const ctx = bus.executeQuery(this.options.getContext)
        if (ctx.realmIndex < sect.entry.minRealmIndex) {
          throw new RangeError(`境界不足，无法拜入「${sect.name}」`)
        }
        const rep = ctx.reputation ?? 0
        if (sect.entry.minReputation !== undefined && rep < sect.entry.minReputation) {
          throw new RangeError(`声望不足（需 ≥ ${sect.entry.minReputation}），无法拜入「${sect.name}」`)
        }
        if (sect.entry.maxReputation !== undefined && rep > sect.entry.maxReputation) {
          throw new RangeError(`声望过高（需 ≤ ${sect.entry.maxReputation}），「${sect.name}」不纳此辈`)
        }
        if (sect.entry.minAffinity) {
          for (const [key, minVal] of Object.entries(sect.entry.minAffinity) as [SectElementKey, number | undefined][]) {
            if (minVal === undefined) continue
            const currentAffinity = ctx.affinity?.[key] ?? 0
            if (currentAffinity < minVal) {
              throw new RangeError(`${AFFINITY_ELEMENT_LABELS[key]}行亲和不足（需 ≥ ${minVal}），无法拜入「${sect.name}」`)
            }
          }
        }
      }
      const season = this.currentSeason(bus)
      const rank = sect.ranks[0]!
      this.setState({
        ...state,
        currentSectId: sect.id,
        rankIndex: 0,
        contribution: 0,
        totalEarnedContribution: 0,
        joinedSeason: season,
        missionCooldowns: {},
        pendingBattle: null,
      })
      bus.publishEvent(
        emitEvent(sectJoined, {
          sectId: sect.id,
          sectName: sect.name,
          rankIndex: 0,
          rankName: rank.rankName,
          joinedSeason: season,
        }),
      )
    })

    bus.registerCommand(sectLeave, () => {
      const state = this.requireState()
      this.ensureNotBlocked(bus)
      if (state.pendingBattle !== null) {
        throw new RangeError("尚有未结算的宗门战报，请先完成结算")
      }
      const sect = this.requireActiveSect(state)
      const previousRankIndex = state.rankIndex
      this.setState({
        ...state,
        currentSectId: null,
        rankIndex: 0,
        contribution: 0,
        totalEarnedContribution: 0,
        joinedSeason: null,
        missionCooldowns: {},
        pendingBattle: null,
      })
      bus.publishEvent(
        emitEvent(sectLeft, {
          previousSectId: sect.id,
          previousRankIndex,
        }),
      )
    })

    bus.registerCommand(sectAddContribution, ({ amount }) => {
      const state = this.requireState()
      const sect = this.requireActiveSect(state)
      if (!Number.isSafeInteger(amount) || amount === 0) {
        throw new RangeError("宗门贡献变动量必须为非零安全整数")
      }
      const nextContribution = state.contribution + amount
      if (nextContribution < 0) {
        throw new RangeError("宗门贡献不足，无法扣除")
      }
      const nextTotal = amount > 0 ? state.totalEarnedContribution + amount : state.totalEarnedContribution
      this.setState({
        ...state,
        contribution: nextContribution,
        totalEarnedContribution: nextTotal,
      })
      bus.publishEvent(
        emitEvent(sectContributionChanged, {
          sectId: sect.id,
          delta: amount,
          after: nextContribution,
          reason: amount > 0 ? "贡献赐予" : "贡献扣除",
        }),
      )
      return nextContribution
    })

    bus.registerCommand(sectPromote, () => {
      const state = this.requireState()
      this.ensureNotBlocked(bus)
      if (state.pendingBattle !== null) {
        throw new RangeError("尚有未结算的宗门战报，请先完成结算")
      }
      const sect = this.requireActiveSect(state)
      const nextRankIndex = state.rankIndex + 1
      const targetRank = sect.ranks[nextRankIndex]
      if (!targetRank) {
        throw new RangeError("已至宗门最高职阶：太上长老")
      }
      if (state.contribution < targetRank.requiredContribution) {
        throw new RangeError(`贡献不足（晋升「${targetRank.rankName}」需 ${targetRank.requiredContribution}）`)
      }
      if (this.options.getContext) {
        const ctx = bus.executeQuery(this.options.getContext)
        if (ctx.realmIndex < targetRank.requiredRealmIndex) {
          throw new RangeError(`境界不足，无法晋升「${targetRank.rankName}」`)
        }
      }

      if (targetRank.trialGuardianId) {
        if (!this.options.startBattle) {
          throw new RangeError("宗门模块缺少战斗启动端口，无法开启晋升试炼")
        }
        const report = bus.dispatchCommand(this.options.startBattle(targetRank.trialGuardianId))
        const afterBattle = this.requireState()
        this.setState({
          ...afterBattle,
          pendingBattle: {
            kind: "promotion",
            targetId: `${sect.id}:${nextRankIndex}`,
            enemyId: targetRank.trialGuardianId,
            outcome: report.outcome,
          },
        })
        return {
          status: "battle_started" as const,
          targetRankIndex: nextRankIndex,
          targetRankName: targetRank.rankName,
          guardianId: targetRank.trialGuardianId,
          outcome: report.outcome,
        }
      }

      const nextContribution = state.contribution - targetRank.requiredContribution
      const fromRankIndex = state.rankIndex
      this.setState({
        ...state,
        rankIndex: nextRankIndex,
        contribution: nextContribution,
      })
      bus.publishEvent(
        emitEvent(sectContributionChanged, {
          sectId: sect.id,
          delta: -targetRank.requiredContribution,
          after: nextContribution,
          reason: `晋升${targetRank.rankName}`,
        }),
      )
      bus.publishEvent(
        emitEvent(sectPromoted, {
          sectId: sect.id,
          fromRankIndex,
          toRankIndex: nextRankIndex,
          rankName: targetRank.rankName,
        }),
      )
      return {
        status: "promoted" as const,
        targetRankIndex: nextRankIndex,
        targetRankName: targetRank.rankName,
      }
    })

    bus.registerCommand(sectExecuteMission, ({ missionId }) => {
      const state = this.requireState()
      this.ensureNotBlocked(bus)
      if (state.pendingBattle !== null) {
        throw new RangeError("尚有未结算的宗门战报，请先完成结算")
      }
      const sect = this.requireActiveSect(state)
      const mission = this.missionsById.get(missionId)
      if (!mission) {
        throw new RangeError(`未知宗门任务：${missionId}`)
      }
      if (mission.sectId !== null && mission.sectId !== sect.id) {
        throw new RangeError(`任务「${mission.name}」仅限「${mission.sectId}」弟子接取`)
      }
      if (state.rankIndex < mission.minRankIndex) {
        throw new RangeError(`职阶不足，无法接取任务「${mission.name}」`)
      }
      const season = this.currentSeason(bus)
      const readyAt = state.missionCooldowns[mission.id] ?? 0
      if (readyAt > season) {
        throw new RangeError(`任务「${mission.name}」冷却中（第 ${readyAt} 季后可再接取）`)
      }

      if (mission.kind === "alchemy") {
        if (!mission.requiredItemId || !mission.requiredItemCount) {
          throw new RangeError(`丹药/材料任务「${mission.name}」配置不完整`)
        }
        if (this.options.consumeItem) {
          const ok = bus.dispatchCommand(this.options.consumeItem(mission.requiredItemId, mission.requiredItemCount))
          if (!ok) {
            throw new RangeError(`材料不足：需「${mission.requiredItemId}」×${mission.requiredItemCount}`)
          }
        }
      } else if (mission.kind === "donation") {
        if (!mission.requiredStones) {
          throw new RangeError(`灵石捐献任务「${mission.name}」配置不完整`)
        }
        if (this.options.spendStones) {
          const ok = bus.dispatchCommand(this.options.spendStones(mission.requiredStones))
          if (!ok) {
            throw new RangeError(`灵石不足：需 ${mission.requiredStones} 灵石`)
          }
        }
      } else if (mission.kind === "bounty") {
        if (!mission.enemyId) {
          throw new RangeError(`悬赏任务「${mission.name}」缺少敌人 ID`)
        }
        if (!this.options.startBattle) {
          throw new RangeError("宗门模块缺少战斗启动端口，无法接取悬赏任务")
        }
        const report = bus.dispatchCommand(this.options.startBattle(mission.enemyId))
        const afterBattle = this.requireState()
        this.setState({
          ...afterBattle,
          pendingBattle: {
            kind: "mission",
            targetId: mission.id,
            enemyId: mission.enemyId,
            outcome: report.outcome,
          },
        })
        return {
          status: "battle_started" as const,
          missionId: mission.id,
          contributionGained: 0,
          stonesGained: 0,
          expGained: 0,
          enemyId: mission.enemyId,
          outcome: report.outcome,
        }
      }

      const stonesGained = this.dispatchStonesReward(bus, mission.stoneReward)
      const expGained = this.dispatchExpReward(bus, mission.expReward)
      const current = this.requireState()
      const nextContribution = current.contribution + mission.contributionReward
      const nextTotal = current.totalEarnedContribution + mission.contributionReward
      const nextCooldowns =
        mission.cooldownSeasons > 0
          ? { ...current.missionCooldowns, [mission.id]: season + mission.cooldownSeasons }
          : current.missionCooldowns

      this.setState({
        ...current,
        contribution: nextContribution,
        totalEarnedContribution: nextTotal,
        missionCooldowns: nextCooldowns,
      })

      if (mission.contributionReward > 0) {
        bus.publishEvent(
          emitEvent(sectContributionChanged, {
            sectId: sect.id,
            delta: mission.contributionReward,
            after: nextContribution,
            reason: `任务：${mission.name}`,
          }),
        )
      }
      bus.publishEvent(
        emitEvent(sectMissionCompleted, {
          sectId: sect.id,
          missionId: mission.id,
          outcome: "victory",
          contributionGained: mission.contributionReward,
          stonesGained,
          expGained,
        }),
      )
      return {
        status: "completed" as const,
        missionId: mission.id,
        contributionGained: mission.contributionReward,
        stonesGained,
        expGained,
      }
    })

    bus.registerCommand(sectSettlePending, () => {
      const state = this.requireState()
      const pending = state.pendingBattle
      if (!pending) return null

      const sect = this.requireActiveSect(state)
      // 先清空待结算标记，避免重入或外部端口异常导致重复发奖。
      this.setState({ ...state, pendingBattle: null })

      if (pending.kind === "promotion") {
        const parts = pending.targetId.split(":")
        const targetRankIndex = Number(parts[parts.length - 1])
        const targetRank = sect.ranks[targetRankIndex]
        if (!targetRank) {
          throw new RangeError(`晋升试炼引用非法职阶：${pending.targetId}`)
        }
        if (pending.outcome !== "victory") {
          return {
            kind: "promotion" as const,
            targetId: pending.targetId,
            enemyId: pending.enemyId,
            outcome: pending.outcome,
            succeeded: false,
            contributionDelta: 0,
            stonesGained: 0,
            expGained: 0,
          }
        }
        const current = this.requireState()
        if (current.contribution < targetRank.requiredContribution) {
          throw new RangeError(`晋升结算时贡献不足（需 ${targetRank.requiredContribution}）`)
        }
        const fromRankIndex = current.rankIndex
        const nextContribution = current.contribution - targetRank.requiredContribution
        this.setState({
          ...current,
          rankIndex: targetRankIndex,
          contribution: nextContribution,
        })
        bus.publishEvent(
          emitEvent(sectContributionChanged, {
            sectId: sect.id,
            delta: -targetRank.requiredContribution,
            after: nextContribution,
            reason: `晋升${targetRank.rankName}`,
          }),
        )
        bus.publishEvent(
          emitEvent(sectPromoted, {
            sectId: sect.id,
            fromRankIndex,
            toRankIndex: targetRankIndex,
            rankName: targetRank.rankName,
          }),
        )
        return {
          kind: "promotion" as const,
          targetId: pending.targetId,
          enemyId: pending.enemyId,
          outcome: "victory" as const,
          succeeded: true,
          contributionDelta: -targetRank.requiredContribution,
          stonesGained: 0,
          expGained: 0,
          promotedToRankIndex: targetRankIndex,
          promotedToRankName: targetRank.rankName,
        }
      }

      const mission = this.missionsById.get(pending.targetId)
      if (!mission) {
        throw new RangeError(`悬赏结算引用未知任务：${pending.targetId}`)
      }
      if (pending.outcome !== "victory") {
        bus.publishEvent(
          emitEvent(sectMissionCompleted, {
            sectId: sect.id,
            missionId: mission.id,
            outcome: pending.outcome,
            contributionGained: 0,
            stonesGained: 0,
            expGained: 0,
          }),
        )
        return {
          kind: "mission" as const,
          targetId: mission.id,
          enemyId: pending.enemyId,
          outcome: pending.outcome,
          succeeded: false,
          contributionDelta: 0,
          stonesGained: 0,
          expGained: 0,
        }
      }

      const season = this.currentSeason(bus)
      const stonesGained = this.dispatchStonesReward(bus, mission.stoneReward)
      const expGained = this.dispatchExpReward(bus, mission.expReward)
      const current = this.requireState()
      const nextContribution = current.contribution + mission.contributionReward
      const nextTotal = current.totalEarnedContribution + mission.contributionReward
      const nextCooldowns =
        mission.cooldownSeasons > 0
          ? { ...current.missionCooldowns, [mission.id]: season + mission.cooldownSeasons }
          : current.missionCooldowns
      this.setState({
        ...current,
        contribution: nextContribution,
        totalEarnedContribution: nextTotal,
        missionCooldowns: nextCooldowns,
      })
      if (mission.contributionReward > 0) {
        bus.publishEvent(
          emitEvent(sectContributionChanged, {
            sectId: sect.id,
            delta: mission.contributionReward,
            after: nextContribution,
            reason: `悬赏：${mission.name}`,
          }),
        )
      }
      bus.publishEvent(
        emitEvent(sectMissionCompleted, {
          sectId: sect.id,
          missionId: mission.id,
          outcome: "victory",
          contributionGained: mission.contributionReward,
          stonesGained,
          expGained,
        }),
      )
      return {
        kind: "mission" as const,
        targetId: mission.id,
        enemyId: pending.enemyId,
        outcome: "victory" as const,
        succeeded: true,
        contributionDelta: mission.contributionReward,
        stonesGained,
        expGained,
      }
    })

    bus.registerCommand(sectBuyTreasury, ({ listingId }) => {
      const state = this.requireState()
      this.ensureNotBlocked(bus)
      if (state.pendingBattle !== null) {
        throw new RangeError("尚有未结算的宗门战报，请先完成结算")
      }
      const sect = this.requireActiveSect(state)
      const listing = this.treasuryById.get(listingId)
      if (!listing) {
        throw new RangeError(`未知宝库条目：${listingId}`)
      }
      if (listing.sectId !== null && listing.sectId !== sect.id) {
        throw new RangeError(`珍宝「${listing.name}」仅限「${listing.sectId}」弟子兑换`)
      }
      if (state.rankIndex < listing.minRankIndex) {
        throw new RangeError(`职阶不足，无法兑换「${listing.name}」`)
      }
      if (listing.once && state.purchasedOnceIds.includes(listing.id)) {
        throw new RangeError(`「${listing.name}」为唯一珍宝，已兑换过不可重复获取`)
      }
      if (state.contribution < listing.costContribution) {
        throw new RangeError(`贡献不足（需 ${listing.costContribution}）`)
      }

      switch (listing.category) {
        case "currency":
          if (this.options.addCurrency) bus.dispatchCommand(this.options.addCurrency(listing.targetId, listing.amount))
          break
        case "material":
        case "consumable":
        case "equipment":
          if (this.options.addItem) bus.dispatchCommand(this.options.addItem(listing.targetId, listing.amount))
          break
        case "beast_token":
          if (this.options.unlockBeast) bus.dispatchCommand(this.options.unlockBeast(listing.targetId))
          break
        default: {
          const exhaustive: never = listing.category
          throw new RangeError(`未知宝库分类：${String(exhaustive)}`)
        }
      }

      const current = this.requireState()
      const nextContribution = current.contribution - listing.costContribution
      const nextOnce =
        listing.once && !current.purchasedOnceIds.includes(listing.id)
          ? [...current.purchasedOnceIds, listing.id]
          : current.purchasedOnceIds
      this.setState({
        ...current,
        contribution: nextContribution,
        purchasedOnceIds: nextOnce,
      })
      bus.publishEvent(
        emitEvent(sectContributionChanged, {
          sectId: sect.id,
          delta: -listing.costContribution,
          after: nextContribution,
          reason: `宝库兑换：${listing.name}`,
        }),
      )
      bus.publishEvent(
        emitEvent(sectTreasuryPurchased, {
          sectId: sect.id,
          listingId: listing.id,
          category: listing.category,
          targetId: listing.targetId,
          amount: listing.amount,
          costContribution: listing.costContribution,
        }),
      )
      return {
        listingId: listing.id,
        category: listing.category,
        targetId: listing.targetId,
        amount: listing.amount,
        contributionSpent: listing.costContribution,
      }
    })

    bus.registerCommand(sectLearnScripture, ({ listingId }) => {
      const state = this.requireState()
      this.ensureNotBlocked(bus)
      if (state.pendingBattle !== null) {
        throw new RangeError("尚有未结算的宗门战报，请先完成结算")
      }
      const sect = this.requireActiveSect(state)
      const listing = this.scripturesById.get(listingId)
      if (!listing) {
        throw new RangeError(`未知藏经阁典籍：${listingId}`)
      }
      if (listing.sectId !== sect.id) {
        throw new RangeError(`典籍「${listing.name}」仅限「${listing.sectId}」弟子参悟`)
      }
      if (state.rankIndex < listing.minRankIndex) {
        throw new RangeError(`职阶不足，无法参悟「${listing.name}」`)
      }
      if (state.contribution < listing.costContribution) {
        throw new RangeError(`贡献不足（需 ${listing.costContribution}）`)
      }

      let alreadyKnown = false
      if (listing.kind === "technique" && this.options.learnTechnique) {
        alreadyKnown = bus.dispatchCommand(this.options.learnTechnique(listing.targetId)).alreadyKnown
      } else if (listing.kind === "art" && this.options.learnArt) {
        alreadyKnown = bus.dispatchCommand(this.options.learnArt(listing.targetId)).alreadyKnown
      }
      if (alreadyKnown) {
        return {
          listingId: listing.id,
          kind: listing.kind,
          targetId: listing.targetId,
          alreadyKnown: true,
          contributionSpent: 0,
        }
      }

      const current = this.requireState()
      const nextContribution = current.contribution - listing.costContribution
      this.setState({
        ...current,
        contribution: nextContribution,
      })
      bus.publishEvent(
        emitEvent(sectContributionChanged, {
          sectId: sect.id,
          delta: -listing.costContribution,
          after: nextContribution,
          reason: `藏经阁参悟：${listing.name}`,
        }),
      )
      bus.publishEvent(
        emitEvent(sectTreasuryPurchased, {
          sectId: sect.id,
          listingId: listing.id,
          category: "scripture",
          targetId: listing.targetId,
          amount: 1,
          costContribution: listing.costContribution,
        }),
      )
      return {
        listingId: listing.id,
        kind: listing.kind,
        targetId: listing.targetId,
        alreadyKnown: false,
        contributionSpent: listing.costContribution,
      }
    })

    bus.registerCommand(sectAdvanceSeason, () => {
      const state = this.requireState()
      if (state.currentSectId === null) {
        return { paid: false, stonesGained: 0, contributionGained: 0 }
      }
      const sect = this.requireActiveSect(state)
      const rank = sect.ranks[state.rankIndex]!
      const stonesGained = this.dispatchStonesReward(bus, rank.stipendStones)
      const contributionGained = rank.stipendContribution
      const current = this.requireState()
      const nextContribution = current.contribution + contributionGained
      const nextTotal = current.totalEarnedContribution + contributionGained
      if (contributionGained > 0) {
        this.setState({
          ...current,
          contribution: nextContribution,
          totalEarnedContribution: nextTotal,
        })
        bus.publishEvent(
          emitEvent(sectContributionChanged, {
            sectId: sect.id,
            delta: contributionGained,
            after: nextContribution,
            reason: `季俸（${rank.rankName}）`,
          }),
        )
      }
      return { paid: true, stonesGained, contributionGained }
    })
  }
}
