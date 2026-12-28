import { emitEvent } from "../../core/index.ts"
import type { GameModule, ModuleBus } from "../../core/index.ts"
import { flagsSet, flagsUnset } from "./Command.ts"
import { flagSet, flagUnset } from "./Events.ts"
import { flagsStateQuery } from "./Query.ts"
import { isolateFlags } from "./StateSchema.ts"
import type { FlagsState } from "./StateSchema.ts"

/** 剧情标记唯一 Owner；同步写入后发布事实，后续抽取立即可见。 */
export class FlagsModule implements GameModule {
  private state: FlagsState = isolateFlags({})
  restore(state: FlagsState): void { this.state = isolateFlags(state) }
  register(bus: ModuleBus): void {
    const write = (key: string, value: boolean): void => {
      if (typeof key !== "string" || key.length === 0) throw new RangeError("剧情标记不能为空")
      this.state = isolateFlags({ ...this.state, [key]: value })
      bus.publishEvent(emitEvent(value ? flagSet : flagUnset, { key }))
    }
    bus.registerCommand(flagsSet, ({ key }) => write(key, true))
    bus.registerCommand(flagsUnset, ({ key }) => write(key, false))
    bus.registerQuery(flagsStateQuery, () => this.state)
  }
}
