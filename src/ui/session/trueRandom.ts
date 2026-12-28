import { queryCharacterNamePool } from "../../modules/rebirth/index.ts"

const SEED_MAX = 999_999_999

/**
 * 投胎页面专用的真随机 uint32 生成器：
 * 直接读取浏览器/Node 标准密码学安全随机源（Web Crypto API），
 * 绝不使用游戏内 RNG 或 Math.random()，保证不污染任何确定性模拟流。
 */
export function generateTrueRandomUint32(): number {
  const cryptoApi = globalThis.crypto
  if (cryptoApi === undefined || typeof cryptoApi.getRandomValues !== "function") {
    throw new Error("当前运行环境不支持 crypto.getRandomValues 真随机源")
  }
  const buffer = new Uint32Array(1)
  cryptoApi.getRandomValues(buffer)
  return buffer[0] ?? 0
}

/** 生成 [1, 999_999_999] 范围内的真随机正整数种子。 */
export function generateTrueRandomSeed(): number {
  return (generateTrueRandomUint32() % SEED_MAX) + 1
}

/** 从修仙姓名库中真随机抽取一个「姓氏 + 名字」。 */
export function generateTrueRandomName(): string {
  const { surnames, givenNames } = queryCharacterNamePool()
  const surname = surnames[generateTrueRandomUint32() % surnames.length]
  const givenName = givenNames[generateTrueRandomUint32() % givenNames.length]
  if (surname === undefined || givenName === undefined) {
    throw new RangeError("修仙姓名库为空")
  }
  return `${surname}${givenName}`
}
