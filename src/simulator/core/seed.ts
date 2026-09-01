const FNV_OFFSET_BASIS = 0x811c9dc5
const FNV_PRIME = 0x01000193
export const MAX_SIMULATION_RUNS = 0x1_0000_0000

function mixByte(hash: number, byte: number): number {
  return Math.imul(hash ^ byte, FNV_PRIME)
}

function hashMasterSeed(masterSeed: string): number {
  let hash = FNV_OFFSET_BASIS
  for (let index = 0; index < masterSeed.length; index++) {
    const codeUnit = masterSeed.charCodeAt(index)
    hash = mixByte(hash, codeUnit & 0xff)
    hash = mixByte(hash, codeUnit >>> 8)
  }
  return hash >>> 0
}

function permuteUint32(value: number): number {
  let mixed = value >>> 0
  mixed ^= mixed >>> 16
  mixed = Math.imul(mixed, 0x21f0aaad) >>> 0
  mixed ^= mixed >>> 15
  mixed = Math.imul(mixed, 0x735a2d97) >>> 0
  mixed ^= mixed >>> 15
  return mixed | 0
}

/**
 * 将 master seed 与 runIndex 稳定派生为现有 RNG 使用的 32 位 seed。
 * 对固定 master seed，32 位范围内的 runIndex 通过可逆置换一一映射，不会共用 seed。
 */
export function deriveSimulationSeed(masterSeed: string, runIndex: number): number {
  if (
    !Number.isSafeInteger(runIndex)
    || runIndex < 0
    || runIndex >= MAX_SIMULATION_RUNS
  ) {
    throw new RangeError(
      `runIndex 必须为非负安全整数且不超过 ${MAX_SIMULATION_RUNS - 1}，收到 ${runIndex}`,
    )
  }

  const keyedIndex = ((runIndex >>> 0) + hashMasterSeed(masterSeed)) >>> 0
  return permuteUint32(keyedIndex)
}
