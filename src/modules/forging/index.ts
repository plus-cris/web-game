export { ForgingModule } from "./Module.ts"
export type { ForgingModuleOptions } from "./Module.ts"
export {
  FORGING_CURRENCY_IDS,
  FORGED_RARITIES,
  FORGING_CRAFT_ACTIONS,
  AFFIX_POSITIONS,
  AFFIX_TIERS,
  AFFIX_TIER_LABELS,
  MAX_TEMPER_LEVEL,
  TEMPER_BONUS_PER_LEVEL,
  RARITY_SLOT_LIMITS,
  createEmptyCurrencies,
  createEmptyForgingState,
  isolateForgingState,
} from "./StateSchema.ts"
export type {
  ForgingCurrencyId,
  ForgedRarity,
  DisplayEquipmentRarity,
  ForgingCraftAction,
  AffixPosition,
  AffixTier,
  RolledAffix,
  ForgedEquipmentImprint,
  ForgingState,
  AffixTierDefinition,
  AffixGroupDefinition,
  ForgingResonanceDefinition,
  ForgingConfig,
} from "./StateSchema.ts"
export {
  forgingInitialize,
  forgingAddCurrency,
  forgingCraft,
  forgingToggleLock,
  forgingSalvageDuplicate,
} from "./Command.ts"
export type {
  ForgingAddCurrencyPayload,
  ForgingAddCurrencyResult,
  ForgingCraftPayload,
  ForgingCraftResult,
  ForgingToggleLockPayload,
  ForgingToggleLockResult,
  ForgingSalvageDuplicatePayload,
  ForgingSalvageDuplicateResult,
} from "./Command.ts"
export {
  currencyChanged,
  equipmentForged,
  equipmentSalvaged,
} from "./Events.ts"
export type {
  ForgingEquipmentEventAction,
  CurrencyChangedPayload,
  EquipmentForgedPayload,
  EquipmentSalvagedPayload,
  ForgingEvent,
} from "./Events.ts"
export {
  forgingStateQuery,
  forgingLoadoutQuery,
  queryForgingConfig,
  scaleAffixValue,
  queryAffixModifiers,
  queryForgingLoadout,
} from "./Query.ts"
export type {
  ForgingLoadoutPayload,
  ForgedSlotSummary,
  ForgingLoadoutResult,
} from "./Query.ts"
export { validateForgingConfig } from "./validateForgingConfig.ts"
export type { ValidateForgingConfigOptions } from "./validateForgingConfig.ts"
