import type { CoreBus } from "../../core/bus/CoreBus.ts"
import { issueCommand } from "../../core/contracts/command.ts"
import { runQuery } from "../../core/contracts/query.ts"
import { characterInitialize, characterInnateQuery, characterSnapshotQuery } from "../character/index.ts"
import { lifeInitialize, lifeSettleInitialLifespan } from "../life/index.ts"
import { rebirthReincarnate } from "../rebirth/index.ts"
import { worldGenerate } from "../world/index.ts"
import { genesisNewGame } from "./Command.ts"

/**
 * Genesis Module：投胎编排器（Stateless）。
 *
 * 职责边界：
 * - 唯一开局编排 Owner：只经总线派发各 Owner Module 的公开命令，
 *   不直接读写任何 State Slice、不含生成公式（公式在 rebirth
 *   / life / world 各自模块内）；
 * - RNG 消耗序与旧 generateCharacterGenesis 逐点一致：
 *   投胎若干次 → 寿元恰好 1 次 rng.int → 世界恰好 2 次 rng.next；
 * - 一个 Runtime 实例一局：重复 new_game 因 character.initialize
 *   的不变量自然显式失败；
 * - 不发布事件。
 *
 * 迁移期说明：cultivation / resources / techniques / flags /
 * life-events 各自的初始切片命令随模块迁移并入本编排
 * （见 DEVELOPMENT_STATUS 切片 4 进度）。
 */
export class GenesisModule {
  register(bus: CoreBus): void {
    bus.registerCommand(genesisNewGame, () => {
      // 前置检查先于任何 RNG 消耗：重复开局零消耗显式失败
      if (bus.executeQuery(runQuery(characterSnapshotQuery, undefined)) !== null) {
        throw new RangeError("genesis.new_game 不允许重复开局（一个 Runtime 一局）")
      }
      const innate = bus.dispatchCommand(issueCommand(rebirthReincarnate, undefined))
      const initialLifespan = bus.dispatchCommand(
        issueCommand(lifeSettleInitialLifespan, {
          constitution: innate.attributes.constitution,
        }),
      )
      bus.dispatchCommand(issueCommand(characterInitialize, { innate }))
      bus.dispatchCommand(
        issueCommand(lifeInitialize, { naturalLifespan: initialLifespan.total }),
      )
      const world = bus.dispatchCommand(issueCommand(worldGenerate, undefined))
      // 返回 Owner 已接收的命格，保持结果与公开查询一致，避免泄露初始化输入别名。
      return { innate: bus.executeQuery(runQuery(characterInnateQuery, undefined)), initialLifespan, world }
    })
  }
}
