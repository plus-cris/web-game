import { HEAVENLY_STEMS } from "../../data/module/rebirth/index.ts"
import { controls, generates, getStemElement } from "./elements.ts"
import type { HeavenlyStem } from "./model.ts"

export type StemRelation = "比肩" | "劫财" | "食神" | "伤官" | "偏财" | "正财" | "七杀" | "正官" | "偏印" | "正印"

/**
 * 以日干为基准的十神只读派生；不参与当前数值结算，不消费 RNG。
 * 复用已有天干顺序（阳阴交替）、五行归属及生克规则。
 * 术语对照：https://www.cantian.ai/wiki/zh-Hans/shishen/shishen_intro/
 */
export function getStemRelation(dayStem: HeavenlyStem, targetStem: HeavenlyStem): StemRelation {
  const source = getStemElement(dayStem)
  const target = getStemElement(targetStem)
  const samePolarity = HEAVENLY_STEMS.indexOf(dayStem) % 2 === HEAVENLY_STEMS.indexOf(targetStem) % 2
  if (source === target) return samePolarity ? "比肩" : "劫财"
  if (generates(source, target)) return samePolarity ? "食神" : "伤官"
  if (controls(source, target)) return samePolarity ? "偏财" : "正财"
  if (controls(target, source)) return samePolarity ? "七杀" : "正官"
  return samePolarity ? "偏印" : "正印"
}
