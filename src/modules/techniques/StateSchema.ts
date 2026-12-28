import type { ActiveBuff } from "../battle/index.ts"
import type { TechniqueId } from "./Config.ts"

/** Techniques 唯一持有功法 ID；定义、品级和倍率按配置派生，不重复持久化。 */
export interface TechniqueState {
  readonly knownTechniqueIds: readonly TechniqueId[]
  readonly activeTechniqueId: TechniqueId | null
  readonly knownArtIds?: readonly string[]
  readonly equippedArtIds?: readonly string[]
  readonly activeCooldowns?: Readonly<Record<string, number>>
  readonly worldBuff?: { readonly techniqueId: string; readonly expiresAt: number; readonly buff: ActiveBuff } | null
}
