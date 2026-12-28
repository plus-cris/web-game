import { createCharacterState } from "../character/index.ts"
import type { CharacterState } from "../character/index.ts"
import type { RandomSource } from "../rng/index.ts"
import { LIFE_CONFIG } from "../../data/module/rebirth/index.ts"
import type { LifeConfig } from "./life.types.ts"
import { validateLifeConfig } from "./validateLifeConfig.ts"
import { calculateInitialLifespan } from "./calculateInitialLifespan.ts"
import type { InitialLifespanResult } from "./calculateInitialLifespan.ts"
import { reincarnate } from "./reincarnation.ts"

export interface GeneratedCharacter {
  readonly character: CharacterState
  readonly initialLifespan: InitialLifespanResult
}

/** 新角色生成的唯一流程：命格四次 next、属性五次 int、寿元一次 int、初始年龄一次 int。 */
export function generateCharacter(rng: RandomSource, life: LifeConfig = LIFE_CONFIG): GeneratedCharacter {
  const errors = validateLifeConfig(life)
  if (errors.length > 0) throw new RangeError(`生命内容配置非法：${errors.join("；")}`)
  const innate = reincarnate(rng)
  const initialLifespan = calculateInitialLifespan(innate.attributes.constitution, rng, life)
  const initialAge = rng.int(life.initialAgeMin ?? 0, life.initialAgeMax ?? 0)
  return { character: createCharacterState(innate, initialLifespan.total, initialAge), initialLifespan }
}
