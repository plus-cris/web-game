import type { GameModule, ModuleBus } from "../../core/index.ts"
import { BusRandomSource } from "../rng/index.ts"
import { rebirthReincarnate, reincarnationReincarnate } from "./Command.ts"
import { reincarnate } from "./reincarnation.ts"

/** 命格生成规则 Owner；无持久状态，生成结果交由 Character 接收。 */
export class RebirthModule implements GameModule {
  register(bus: ModuleBus): void {
    const generate = () => reincarnate(new BusRandomSource(bus))
    bus.registerCommand(rebirthReincarnate, generate)
    bus.registerCommand(reincarnationReincarnate, generate)
  }
}
