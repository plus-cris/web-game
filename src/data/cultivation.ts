import type { CultivationConfig } from "../systems/cultivation/cultivation.types.ts"

/**
 * v0.4 修炼内容表：最小可运行曲线 凡人 → 炼气。
 *
 * 数值口径：requiredExp 是「从本节点突破所需累计修为」（exp 累计、突破不清零）。
 * 本表刻意只覆盖前两个大境界——完整境界曲线属于内容设计，
 * 由内容迭代补充，不在引擎任务里擅自虚构。
 *
 * 凡人 → 炼气是跨 stage 的大境界突破（majorBreakthroughRate 生效）；
 * 炼气内部四段为 phase 突破（必成功）。炼气:大圆满 是当前体系顶点。
 *
 * v0.8：境界领域值直接使用中文（stage=凡人/炼气，phase=初期/中期/后期/大圆满），
 * 不再维护「拼音 ID + 中文展示名」双轨体系。
 */
export const CULTIVATION_CONFIG = {
  stages: [
    { id: "凡人", name: "凡人", phases: [] },
    { id: "炼气", name: "炼气", phases: ["初期", "中期", "后期", "大圆满"] },
  ],
  nodes: [
    {
      id: "凡人:根基",
      stage: "凡人",
      phase: null,
      requiredExp: 100,
      next: "炼气:初期",
      majorBreakthroughRate: 0.9,
    },
    {
      id: "炼气:初期",
      stage: "炼气",
      phase: "初期",
      requiredExp: 300,
      next: "炼气:中期",
    },
    {
      id: "炼气:中期",
      stage: "炼气",
      phase: "中期",
      requiredExp: 700,
      next: "炼气:后期",
    },
    {
      id: "炼气:后期",
      stage: "炼气",
      phase: "后期",
      requiredExp: 1200,
      next: "炼气:大圆满",
    },
    { id: "炼气:大圆满", stage: "炼气", phase: "大圆满", requiredExp: null, next: null },
  ],
  entryNodeId: "凡人:根基",
} satisfies CultivationConfig

export type CultivationTable = typeof CULTIVATION_CONFIG
