import type { CultivationConfig } from "../systems/cultivation/cultivation.types.ts"

/**
 * v0.4 修炼内容表：最小可运行曲线 fanren → lianqi。
 *
 * 数值口径：requiredExp 是「从本节点突破所需累计修为」（exp 累计、突破不清零）。
 * 本表刻意只覆盖前两个大境界——完整境界曲线属于内容设计，
 * 由内容迭代补充，不在引擎任务里擅自虚构。
 *
 * 凡人 → 炼气是跨 stage 的大境界突破（majorBreakthroughRate 生效）；
 * 炼气内部四段为 phase 突破（必成功）。lianqi:dayuanman 是当前体系顶点。
 */
export const CULTIVATION_CONFIG = {
  stages: [
    { id: "fanren", name: "凡人", phases: [] },
    { id: "lianqi", name: "炼气", phases: ["chuqi", "zhongqi", "houqi", "dayuanman"] },
  ],
  nodes: [
    {
      id: "fanren:root",
      stage: "fanren",
      phase: null,
      requiredExp: 100,
      next: "lianqi:chuqi",
      majorBreakthroughRate: 0.9,
    },
    {
      id: "lianqi:chuqi",
      stage: "lianqi",
      phase: "chuqi",
      requiredExp: 300,
      next: "lianqi:zhongqi",
    },
    {
      id: "lianqi:zhongqi",
      stage: "lianqi",
      phase: "zhongqi",
      requiredExp: 700,
      next: "lianqi:houqi",
    },
    {
      id: "lianqi:houqi",
      stage: "lianqi",
      phase: "houqi",
      requiredExp: 1200,
      next: "lianqi:dayuanman",
    },
    { id: "lianqi:dayuanman", stage: "lianqi", phase: "dayuanman", requiredExp: null, next: null },
  ],
  entryNodeId: "fanren:root",
} satisfies CultivationConfig

export type CultivationTable = typeof CULTIVATION_CONFIG
