import { defineEvent } from "../../core/index.ts"

interface FlagPayload {
  readonly key: string
}

export const flagSet = defineEvent<"flag.set", FlagPayload>("flag.set")
export const flagUnset = defineEvent<"flag.unset", FlagPayload>("flag.unset")
