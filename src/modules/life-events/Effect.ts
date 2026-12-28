import type { DeathCause } from "../character/index.ts"
import type { ResourceId } from "../resources/index.ts"
type TechniqueId = string

/**
 * Effect 是「内容要求产生什么游戏效果」（如 cultivation.add +10），
 * 不允许直接修改 State——模块通过命令请求目标 Owner 同步结算。
 */
export type Effect =
  | { type: "battle.encounter"; enemyId: string; victory: readonly Effect[]; draw?: readonly Effect[] }
  | { type: "inventory.add_item"; itemId: string; amount: number }
  | { type: "inventory.equip_item"; itemId: string }
  | { type: "resource.restore_percent"; resource: "气血" | "真气"; ratio: number }
  | { type: "technique.learn_art"; artId: string }
  | { type: "technique.equip_arts"; artIds: readonly string[] }
  | {
      type: "cultivation.add"
      amount: number
    }
  | {
      /**
       * 后天资源变化（v0.9）：amount 为增量（负数即扣除）。
       * 结算按注入的资源配置截断，恰好产生一条 resource.changed
       * （即使截断后 appliedDelta 为 0）。
       */
      /** 仅显式伤害可由战外盾吸收；普通气血成本不可抵扣。 */
      shieldable?: boolean
      type: "resource.change"
      resource: ResourceId
      amount: number
    }
  | {
      /**
       * 学得功法（v0.15）：入 knownTechniqueIds；当时无主修则自动成为主修。
       * 功法 ID 是否存在由派生器查表快速失败，内容表校验只拦非空字符串。
       */
      type: "technique.learn"
      techniqueId: TechniqueId
    }
  | {
      type: "flag.set"
      key: string
    }
  | {
      type: "flag.unset"
      key: string
    }
  | {
      type: "character.die"
      cause: DeathCause
    }
  | {
      /** 小境界突破事件成功分支：推进一个小境界（零 RNG）。 */
      type: "cultivation.advance_phase"
    }
  | {
      /** 寿尽渡劫等事件强制发起跨大境界突破（进入雷劫化形战斗）。 */
      type: "cultivation.major_breakthrough"
    }
  | {
      /** 发放炼器通货（点灵石/天工玉/洗练砂/崇高灵粹/锁词符/淬灵晶）。 */
      type: "forging.add_currency"
      currencyId: string
      amount: number
    }
  | {
      /** 增减宗门贡献度（正安全整数增量）。 */
      type: "sect.add_contribution"
      amount: number
    }
  | {
      /** 解锁指定灵兽（洞府灵兽园）。 */
      type: "sanctuary.unlock_beast"
      beastId: string
    }
