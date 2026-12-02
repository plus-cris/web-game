import { commandRejected, timeAdvanced } from "../core/index.ts"
import type { EventDefinition, QueuedEvent } from "../core/index.ts"
import {
  cultivationBreakthroughAttempted,
  cultivationBreakthroughFailed,
  cultivationGained,
  cultivationPhaseAdvanced,
  cultivationStageAdvanced,
} from "../modules/cultivation/index.ts"
import { flagSet, flagUnset } from "../modules/flags/index.ts"
import { lifeEventOutcomeResolved, lifeEventTriggered } from "../modules/life-events/index.ts"
import { characterDied } from "../modules/life/index.ts"
import { resourceChanged } from "../modules/resources/index.ts"
import { techniqueLearned } from "../modules/techniques/index.ts"

function gameEvent<TType extends string, TPayload extends object>(definition: EventDefinition<TType, TPayload>) {
  return {
    type: definition.type,
    // 消息总线已按定义绑定类型，公开边界在此还原载荷。
    decode: (payload: unknown): Readonly<{ type: TType } & TPayload> => ({
      type: definition.type,
      ...(payload as TPayload),
    }),
  }
}

const rejected = gameEvent(commandRejected)
const publicEvents = [
  gameEvent(timeAdvanced),
  gameEvent(characterDied),
  gameEvent(lifeEventTriggered),
  gameEvent(lifeEventOutcomeResolved),
  gameEvent(cultivationGained),
  gameEvent(cultivationBreakthroughAttempted),
  gameEvent(cultivationPhaseAdvanced),
  gameEvent(cultivationStageAdvanced),
  gameEvent(cultivationBreakthroughFailed),
  gameEvent(resourceChanged),
  gameEvent(techniqueLearned),
  gameEvent(flagSet),
  gameEvent(flagUnset),
  {
    type: rejected.type,
    decode(payload: unknown) {
      const { type, command, reason, code } = rejected.decode(payload)
      // 事件指纹依赖原有字段顺序。
      return code === undefined ? { type, command, reason } : { type, command, code, reason }
    },
  },
]

export type PublicGameEvent = ReturnType<(typeof publicEvents)[number]["decode"]>

const decoders = new Map<string, (payload: unknown) => PublicGameEvent>(
  publicEvents.map(({ type, decode }) => [type, decode]),
)

export function isPublicGameEvent(type: string): boolean {
  return decoders.has(type)
}

export function restoreEvent({ type, payload }: QueuedEvent): PublicGameEvent {
  const decode = decoders.get(type)
  if (decode === undefined) throw new RangeError(`未注册的公开事件：${type}`)
  return decode(payload)
}
