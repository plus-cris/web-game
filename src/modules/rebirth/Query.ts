/** 无持久事实查询；随机生成必须使用 Command。以下为公开纯派生查询。 */
export type RebirthQuery = never
export { calculateAffinity, calculateElementContribution } from "./affinity.ts"
export { deriveMonthPillar, deriveHourPillar, getBaziElements } from "./bazi.ts"
export { getStemElement, getBranchElement, generates, controls, getElementRelationCoefficient } from "./elements.ts"
export { evaluateInnateTalent } from "./innateTalent.ts"
