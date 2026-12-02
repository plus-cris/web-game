import { emitEvent } from "../../core/index.ts"
import type { GameModule, ModuleBus } from "../../core/index.ts"
import { flagsSet } from "./Command.ts"
import { flagSet, flagUnset } from "./Events.ts"
import { flagsStateQuery } from "./Query.ts"
import type { FlagsState } from "./StateSchema.ts"

export class FlagsModule implements GameModule {
  private state: FlagsState

  constructor(state: FlagsState = {}) {
    this.state = Object.freeze({ ...state })
  }

  register(bus: ModuleBus): void {
    bus.registerQuery(flagsStateQuery, () => this.state)
    bus.registerCommand(flagsSet, ({ key, value }) => {
      this.state = Object.freeze({ ...this.state, [key]: value })
      bus.publishEvent(emitEvent(value ? flagSet : flagUnset, { key }))
    })
  }
}
