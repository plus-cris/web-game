import { TALENT_SAME_ELEMENT_COUNT } from "../../data/module/rebirth/index.ts"
import { getBaziElements } from "./bazi.ts"
import { getStemElement } from "./elements.ts"
import type {
  Bazi,
  InnateTalent,
  InnateTalentEvaluation,
} from "./model.ts"

export function evaluateInnateTalent(bazi: Bazi): InnateTalentEvaluation {
  const mainRootElement = getStemElement(bazi.day.stem)
  const sameElementCount = getBaziElements(bazi)
    .filter((element) => element === mainRootElement)
    .length

  let innateTalent: InnateTalent = { rarity: "NONE" }
  if (sameElementCount >= TALENT_SAME_ELEMENT_COUNT.SSR) {
    innateTalent = { rarity: "SSR", element: mainRootElement }
  } else if (sameElementCount === TALENT_SAME_ELEMENT_COUNT.SR) {
    innateTalent = { rarity: "SR", element: mainRootElement }
  }

  return { sameElementCount, innateTalent }
}
