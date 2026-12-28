import { queryCultivationConfig } from "../cultivation/index.ts"
import { queryInventoryTable } from "../inventory/index.ts"
import { queryMartialArts, queryTechniqueTable } from "../techniques/index.ts"
import { SECT_IDS, SECT_RANKS } from "./StateSchema.ts"
import type { SectConfig } from "./StateSchema.ts"

const VALID_FORGING_CURRENCIES: ReadonlySet<string> = new Set([
  "点灵石",
  "天工玉",
  "洗练砂",
  "崇高灵粹",
  "锁词符",
  "淬灵晶",
])

const VALID_SPIRIT_BEASTS: ReadonlySet<string> = new Set([
  "青鸾灵雀",
  "碧眼灵狐",
  "建木灵鹿",
  "赤焰火鸦",
  "离火金猊",
  "九天朱雀",
  "玄岩灵龟",
  "撼地金犀",
  "厚土麒麟",
  "庚金白虎",
  "裂空金雕",
  "太白剑灵",
  "玄冰灵蛟",
  "沧海鲲鹏",
  "九幽冥蛇",
])

/**
 * 校验宗门系统配置完整性：
 * - 八大宗门 ID 与六大职阶完整唯一；
 * - 守关者战斗模板合法；
 * - 所有任务的物品/灵石/悬赏守关者引用真实有效；
 * - 所有宝库物资（货币、材料、丹药、装备、灵兽令）与藏经阁典籍（心法、武技）均真实存在。
 */
export function validateSectConfig(
  config: SectConfig,
  options: { readonly enforceFullCoverage?: boolean } = {},
): string[] {
  const errors: string[] = []
  const enforceFullCoverage = options.enforceFullCoverage ?? true
  const maxRealmIndex = Math.max(0, queryCultivationConfig().nodes.length - 1)
  const inventoryById = new Map(queryInventoryTable().items.map((item) => [item.id, item]))
  const techniqueIds = new Set(queryTechniqueTable().techniques.map((tech) => tech.id))
  const artIds = new Set(queryMartialArts().map((art) => art.id))

  const guardianIds = new Set<string>()
  for (const [guardianId, fighter] of Object.entries(config.guardians)) {
    if (!guardianId || !fighter) {
      errors.push(`守关者配置非法：${guardianId}`)
      continue
    }
    guardianIds.add(guardianId)
    if (!Number.isFinite(fighter.hp) || fighter.hp <= 0 || fighter.stats.maxHp <= 0) {
      errors.push(`守关者 ${guardianId} 气血必须大于 0`)
    }
  }

  const sectIds = new Set<string>()
  for (const sect of config.sects) {
    if (!sect.id || sectIds.has(sect.id)) {
      errors.push(`宗门 id 非法或重复：${sect.id}`)
      continue
    }
    sectIds.add(sect.id)
    if (!Number.isSafeInteger(sect.entry.minRealmIndex) || sect.entry.minRealmIndex < 0 || sect.entry.minRealmIndex > maxRealmIndex) {
      errors.push(`宗门 ${sect.id} 入宗境界下标非法：${String(sect.entry.minRealmIndex)}`)
    }
    if (sect.ranks.length !== SECT_RANKS.length) {
      errors.push(`宗门 ${sect.id} 职阶数量必须为 ${SECT_RANKS.length}，收到 ${sect.ranks.length}`)
    }
    let prevContrib = -1
    let prevRealm = -1
    for (let i = 0; i < sect.ranks.length; i++) {
      const rank = sect.ranks[i]!
      if (rank.rankIndex !== i || rank.rankName !== SECT_RANKS[i]) {
        errors.push(`宗门 ${sect.id} 职阶定义错位：index=${rank.rankIndex}, name=${rank.rankName}`)
      }
      if (!Number.isSafeInteger(rank.requiredContribution) || rank.requiredContribution < 0 || rank.requiredContribution < prevContrib) {
        errors.push(`宗门 ${sect.id} 职阶 ${rank.rankName} 贡献门槛非法`)
      }
      if (!Number.isSafeInteger(rank.requiredRealmIndex) || rank.requiredRealmIndex < 0 || rank.requiredRealmIndex > maxRealmIndex || rank.requiredRealmIndex < prevRealm) {
        errors.push(`宗门 ${sect.id} 职阶 ${rank.rankName} 境界门槛非法`)
      }
      if (!Number.isSafeInteger(rank.stipendStones) || rank.stipendStones < 0 || !Number.isSafeInteger(rank.stipendContribution) || rank.stipendContribution < 0) {
        errors.push(`宗门 ${sect.id} 职阶 ${rank.rankName} 季俸必须为非负安全整数`)
      }
      if (rank.trialGuardianId !== undefined && !guardianIds.has(rank.trialGuardianId)) {
        errors.push(`宗门 ${sect.id} 职阶 ${rank.rankName} 引用未知试炼守关者：${rank.trialGuardianId}`)
      }
      prevContrib = rank.requiredContribution
      prevRealm = rank.requiredRealmIndex
    }
  }

  if (enforceFullCoverage) {
    for (const id of SECT_IDS) {
      if (!sectIds.has(id)) {
        errors.push(`缺少规范宗门定义：${id}`)
      }
    }
    if (guardianIds.size !== 24) {
      errors.push(`宗门试炼守关者数量应为 24，实际为 ${guardianIds.size}`)
    }
  }

  const missionIds = new Set<string>()
  for (const mission of config.missions) {
    if (!mission.id || missionIds.has(mission.id)) {
      errors.push(`宗门任务 id 非法或重复：${mission.id}`)
      continue
    }
    missionIds.add(mission.id)
    if (mission.sectId !== null && !sectIds.has(mission.sectId)) {
      errors.push(`宗门任务 ${mission.id} 引用未知宗门：${mission.sectId}`)
    }
    if (!Number.isSafeInteger(mission.minRankIndex) || mission.minRankIndex < 0 || mission.minRankIndex >= SECT_RANKS.length) {
      errors.push(`宗门任务 ${mission.id} 职阶门槛非法`)
    }
    if (!Number.isSafeInteger(mission.cooldownSeasons) || mission.cooldownSeasons < 0) {
      errors.push(`宗门任务 ${mission.id} 冷却季数非法`)
    }
    if (
      !Number.isSafeInteger(mission.contributionReward) || mission.contributionReward < 0 ||
      !Number.isSafeInteger(mission.stoneReward) || mission.stoneReward < 0 ||
      !Number.isSafeInteger(mission.expReward) || mission.expReward < 0
    ) {
      errors.push(`宗门任务 ${mission.id} 奖励数值非法`)
    }
    switch (mission.kind) {
      case "patrol":
        break
      case "alchemy": {
        if (!mission.requiredItemId || !inventoryById.has(mission.requiredItemId)) {
          errors.push(`丹药/材料任务 ${mission.id} 引用未知物品：${String(mission.requiredItemId)}`)
        }
        if (!Number.isSafeInteger(mission.requiredItemCount) || (mission.requiredItemCount ?? 0) <= 0) {
          errors.push(`丹药/材料任务 ${mission.id} 需求数量非法`)
        }
        break
      }
      case "donation": {
        if (!Number.isSafeInteger(mission.requiredStones) || (mission.requiredStones ?? 0) <= 0) {
          errors.push(`灵石捐献任务 ${mission.id} 需求灵石非法`)
        }
        break
      }
      case "bounty": {
        if (!mission.enemyId || !guardianIds.has(mission.enemyId)) {
          errors.push(`悬赏任务 ${mission.id} 引用未知守关者/敌人：${String(mission.enemyId)}`)
        }
        break
      }
      default: {
        const exhaustive: never = mission.kind
        errors.push(`宗门任务 ${mission.id} 类型非法：${String(exhaustive)}`)
      }
    }
  }

  const treasuryIds = new Set<string>()
  for (const item of config.treasury) {
    if (!item.id || treasuryIds.has(item.id)) {
      errors.push(`宗门宝库 id 非法或重复：${item.id}`)
      continue
    }
    treasuryIds.add(item.id)
    if (item.sectId !== null && !sectIds.has(item.sectId)) {
      errors.push(`宗门宝库 ${item.id} 引用未知宗门：${item.sectId}`)
    }
    if (!Number.isSafeInteger(item.minRankIndex) || item.minRankIndex < 0 || item.minRankIndex >= SECT_RANKS.length) {
      errors.push(`宗门宝库 ${item.id} 职阶门槛非法`)
    }
    if (!Number.isSafeInteger(item.costContribution) || item.costContribution <= 0) {
      errors.push(`宗门宝库 ${item.id} 兑换贡献必须为正安全整数`)
    }
    if (!Number.isSafeInteger(item.amount) || item.amount <= 0) {
      errors.push(`宗门宝库 ${item.id} 兑换数量必须为正安全整数`)
    }
    switch (item.category) {
      case "currency":
        if (!VALID_FORGING_CURRENCIES.has(item.targetId)) {
          errors.push(`宗门宝库 ${item.id} 引用未知锻造货币：${item.targetId}`)
        }
        break
      case "material":
      case "consumable":
      case "equipment": {
        const inv = inventoryById.get(item.targetId)
        if (!inv || inv.category !== item.category) {
          errors.push(`宗门宝库 ${item.id} 引用非法物品或分类不符：${item.category}:${item.targetId}`)
        }
        break
      }
      case "beast_token":
        if (!VALID_SPIRIT_BEASTS.has(item.targetId)) {
          errors.push(`宗门宝库 ${item.id} 引用未知灵兽 ID：${item.targetId}`)
        }
        break
      default: {
        const exhaustive: never = item.category
        errors.push(`宗门宝库 ${item.id} 分类非法：${String(exhaustive)}`)
      }
    }
  }

  const scriptureIds = new Set<string>()
  for (const scripture of config.scriptures) {
    if (!scripture.id || scriptureIds.has(scripture.id)) {
      errors.push(`藏经阁典籍 id 非法或重复：${scripture.id}`)
      continue
    }
    scriptureIds.add(scripture.id)
    if (!sectIds.has(scripture.sectId)) {
      errors.push(`藏经阁典籍 ${scripture.id} 引用未知宗门：${scripture.sectId}`)
    }
    if (!Number.isSafeInteger(scripture.minRankIndex) || scripture.minRankIndex < 0 || scripture.minRankIndex >= SECT_RANKS.length) {
      errors.push(`藏经阁典籍 ${scripture.id} 职阶门槛非法`)
    }
    if (!Number.isSafeInteger(scripture.costContribution) || scripture.costContribution <= 0) {
      errors.push(`藏经阁典籍 ${scripture.id} 兑换贡献必须为正安全整数`)
    }
    switch (scripture.kind) {
      case "technique":
        if (!techniqueIds.has(scripture.targetId)) {
          errors.push(`藏经阁心法 ${scripture.id} 引用未知功法：${scripture.targetId}`)
        }
        break
      case "art":
        if (!artIds.has(scripture.targetId)) {
          errors.push(`藏经阁武技 ${scripture.id} 引用未知武技：${scripture.targetId}`)
        }
        break
      default: {
        const exhaustive: never = scripture.kind
        errors.push(`藏经阁典籍 ${scripture.id} 类型非法：${String(exhaustive)}`)
      }
    }
  }

  return errors
}
