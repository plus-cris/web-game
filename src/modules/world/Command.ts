import { defineCommand } from "../../core/contracts/command.ts"
import type { WorldState } from "./StateSchema.ts"

/**
 * World Module 对外命令。
 *
 * - generate：投胎链世界抽取（灵气浓度 + 世界背景两维独立加权抽取，
 *   恰好消耗 2 次 rng.next，经 RNG Module 公开命令取数）。开局一次，
 *   已有世界事实时再调用属编程错误，显式抛错（世界整局不变）。
 *
 * 世界抽取属于有状态转移的行为（消费 RNG + 落地 World Slice），
 * 因此是 Command 而非 Query。测试注入小表走构造参数，不占用命令面。
 */
export const worldGenerate = defineCommand<"world.generate", void, WorldState>(
  "world.generate",
)
