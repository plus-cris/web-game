import type { CoreBus } from "../../core/bus/CoreBus.ts"
import { reincarnate } from "../../systems/reincarnation/reincarnation.ts"
import { BusRandomSource } from "../rng/index.ts"
import { reincarnationReincarnate } from "./Command.ts"

/**
 * Reincarnation Module：先天命格生成器（Stateless）。
 *
 * 职责边界：
 * - 投胎公式的唯一 Owner（八字 / 属性 / 亲和 / 天赋）；
 * - 每次调用经 RNG Module 公开命令取数，消耗顺序与旧 reincarnate
 *   完全一致（直接复用旧纯函数 + BusRandomSource 桥接，零漂移）；
 * - 自身不持有持久 State——生成结果由 character Module 经
 *   character.initialize 落地为它自己的 State Slice；
 * - 不发布事件、不读写其他模块 State。
 *
 * 迁移期说明：reincarnate 纯函数暂从 systems/reincarnation/ 引用，
 * 切片 5 物理搬移时归位到本模块目录。
 */
export class ReincarnationModule {
  register(bus: CoreBus): void {
    bus.registerCommand(reincarnationReincarnate, () =>
      reincarnate(new BusRandomSource(bus)),
    )
  }
}
