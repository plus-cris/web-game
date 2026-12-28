import type { CultivationConfig } from "../../../modules/cultivation/index.ts"

/**
 * 修炼内容表：覆盖 凡人 → 炼气 → 筑基 → 金丹 → 元婴。
 *
 * 数值口径：requiredExp 是「从本节点突破所需累计修为」（exp 累计、突破不清零）。
 * 跨大境界突破受 majorBreakthroughRate 概率判定；大境界内部四段必成功。
 * 元婴:大圆满 是当前体系顶点。
 *
 * 领域值直接使用中文（stage=凡人/炼气/筑基/金丹/元婴，phase=初期/中期/后期/大圆满）。
 */
export const CULTIVATION_CONFIG = {
  stages: [
    { id: "凡人", name: "凡人", phases: [] },
    { id: "炼气", name: "炼气", phases: ["初期", "中期", "后期", "大圆满"] },
    { id: "筑基", name: "筑基", phases: ["初期", "中期", "后期", "大圆满"] },
    { id: "金丹", name: "金丹", phases: ["初期", "中期", "后期", "大圆满"] },
    { id: "元婴", name: "元婴", phases: ["初期", "中期", "后期", "大圆满"] },
  ],
  nodes: [
    { id: "凡人:根基", stage: "凡人", phase: null, requiredExp: 100, next: "炼气:初期", majorBreakthroughRate: 0.9, tribulationEnemyId: "炼气雷劫化形" },
    { id: "炼气:初期", stage: "炼气", phase: "初期", requiredExp: 300, next: "炼气:中期" },
    { id: "炼气:中期", stage: "炼气", phase: "中期", requiredExp: 700, next: "炼气:后期" },
    { id: "炼气:后期", stage: "炼气", phase: "后期", requiredExp: 1200, next: "炼气:大圆满" },
    { id: "炼气:大圆满", stage: "炼气", phase: "大圆满", requiredExp: 2400, next: "筑基:初期", majorBreakthroughRate: 0.75, tribulationEnemyId: "筑基雷劫化形" },
    { id: "筑基:初期", stage: "筑基", phase: "初期", requiredExp: 4200, next: "筑基:中期" },
    { id: "筑基:中期", stage: "筑基", phase: "中期", requiredExp: 6800, next: "筑基:后期" },
    { id: "筑基:后期", stage: "筑基", phase: "后期", requiredExp: 10000, next: "筑基:大圆满" },
    { id: "筑基:大圆满", stage: "筑基", phase: "大圆满", requiredExp: 16000, next: "金丹:初期", majorBreakthroughRate: 0.6, tribulationEnemyId: "金丹雷劫化形" },
    { id: "金丹:初期", stage: "金丹", phase: "初期", requiredExp: 25000, next: "金丹:中期" },
    { id: "金丹:中期", stage: "金丹", phase: "中期", requiredExp: 38000, next: "金丹:后期" },
    { id: "金丹:后期", stage: "金丹", phase: "后期", requiredExp: 55000, next: "金丹:大圆满" },
    { id: "金丹:大圆满", stage: "金丹", phase: "大圆满", requiredExp: 80000, next: "元婴:初期", majorBreakthroughRate: 0.45, tribulationEnemyId: "元婴雷劫化形" },
    { id: "元婴:初期", stage: "元婴", phase: "初期", requiredExp: 120000, next: "元婴:中期" },
    { id: "元婴:中期", stage: "元婴", phase: "中期", requiredExp: 175000, next: "元婴:后期" },
    { id: "元婴:后期", stage: "元婴", phase: "后期", requiredExp: 250000, next: "元婴:大圆满" },
    { id: "元婴:大圆满", stage: "元婴", phase: "大圆满", requiredExp: null, next: null },
  ],
  entryNodeId: "凡人:根基",
} satisfies CultivationConfig

export type CultivationTable = typeof CULTIVATION_CONFIG
