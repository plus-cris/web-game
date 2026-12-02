import { defineCommand, defineQuery, issueCommand, runQuery, currentYearQuery } from "../core/index.ts"
import type { ModuleBus } from "../core/index.ts"
import { characterSnapshotQuery } from "../modules/character/index.ts"
import { CultivationModule, cultivationAdd, cultivationStateQuery } from "../modules/cultivation/index.ts"
import type { CultivationExternalContext } from "../modules/cultivation/index.ts"
import { flagsSet, flagsStateQuery } from "../modules/flags/index.ts"
import { LifeEventsModule } from "../modules/life-events/index.ts"
import type { Effect, LifeEventExternalContext } from "../modules/life-events/index.ts"
import { lifeDie, lifeEndgameBlockerQuery, lifeStateQuery } from "../modules/life/index.ts"
import { resourcesApplyChange, resourcesStateQuery } from "../modules/resources/index.ts"
import { techniquesLearn, techniquesStateQuery } from "../modules/techniques/index.ts"
import { worldStateQuery } from "../modules/world/index.ts"

const cultivationContext = defineQuery<"app.cultivation_context", void, CultivationExternalContext>("app.cultivation_context")
const lifeEventContext = defineQuery<"app.life_event_context", void, LifeEventExternalContext>("app.life_event_context")
const applyLifeEffect = defineCommand<"app.apply_life_effect", Effect, boolean>("app.apply_life_effect")

/** 给业务模块接上各状态归属模块的公开查询和命令。Character 必须先订阅年份事件。 */
export function registerGameRules(bus: ModuleBus) {
  function readCharacter() {
    const character = bus.executeQuery(runQuery(characterSnapshotQuery, undefined))
    if (character === null) throw new Error("角色尚未开局")
    return character
  }

  bus.registerQuery(cultivationContext, () => {
    const { id, innate } = readCharacter()
    return {
      characterId: id,
      blocker: bus.executeQuery(runQuery(lifeEndgameBlockerQuery, undefined)),
      player: {
        innate,
        acquired: { techniques: bus.executeQuery(runQuery(techniquesStateQuery, undefined)) },
      },
      world: bus.executeQuery(runQuery(worldStateQuery, undefined)),
    }
  })
  bus.registerQuery(lifeEventContext, () => {
    const { age, innate } = readCharacter()
    return {
      time: bus.executeQuery(runQuery(currentYearQuery, undefined)),
      player: {
        age,
        innate,
        cultivation: bus.executeQuery(runQuery(cultivationStateQuery, undefined)),
        life: bus.executeQuery(runQuery(lifeStateQuery, undefined)),
        acquired: {
          resources: bus.executeQuery(runQuery(resourcesStateQuery, undefined)),
          techniques: bus.executeQuery(runQuery(techniquesStateQuery, undefined)),
        },
      },
      flags: bus.executeQuery(runQuery(flagsStateQuery, undefined)),
    }
  })

  bus.registerCommand(applyLifeEffect, (effect) => {
    switch (effect.type) {
      case "cultivation.add":
        bus.dispatchCommand(issueCommand(cultivationAdd, { baseAmount: effect.amount }))
        return false
      case "resource.change":
        bus.dispatchCommand(issueCommand(resourcesApplyChange, {
          characterId: readCharacter().id,
          resource: effect.resource,
          requestedDelta: effect.amount,
        }))
        return false
      case "technique.learn":
        bus.dispatchCommand(issueCommand(techniquesLearn, {
          characterId: readCharacter().id,
          techniqueId: effect.techniqueId,
        }))
        return false
      case "flag.set":
      case "flag.unset":
        bus.dispatchCommand(issueCommand(flagsSet, { key: effect.key, value: effect.type === "flag.set" }))
        return false
      case "character.die": {
        const { id, age } = readCharacter()
        const { year } = bus.executeQuery(runQuery(currentYearQuery, undefined))
        bus.dispatchCommand(issueCommand(lifeDie, { characterId: id, cause: effect.cause, age, atYear: year }))
        return true
      }
    }
  })

  const cultivation = new CultivationModule({ context: runQuery(cultivationContext, undefined) })
  cultivation.register(bus)
  const lifeEvents = new LifeEventsModule({
    context: runQuery(lifeEventContext, undefined),
    effectCommand: (effect) => issueCommand(applyLifeEffect, effect),
  })
  lifeEvents.register(bus)
  return { cultivation, lifeEvents }
}
