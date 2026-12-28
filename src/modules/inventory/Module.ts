import { emitEvent } from "../../core/index.ts"
import type { Command, GameModule, ModuleBus, Query } from "../../core/index.ts"
import { INVENTORY_TABLE } from "../../data/module/inventory/index.ts"
import {
  inventoryAddItem,
  inventoryConsumeItem,
  inventoryCraftRecipe,
  inventoryEquip,
  inventoryInitialize,
  inventoryUnequip,
  inventoryUseConsumable,
} from "./Command.ts"
import {
  consumableUsed,
  equipmentChanged,
  itemAcquired,
  itemConsumed,
  recipeCrafted,
} from "./Events.ts"
import {
  inventoryLoadoutQuery,
  inventoryStateQuery,
  queryInventoryLoadout,
} from "./Query.ts"
import {
  createEmptyInventoryState,
  EQUIPMENT_SLOTS,
  isolateInventoryState,
} from "./StateSchema.ts"
import type {
  ConsumableEffect,
  EquipmentSlot,
  InventoryItemDefinition,
  InventoryState,
  InventoryTableConfig,
} from "./StateSchema.ts"
import { validateInventoryTable } from "./validateInventoryTable.ts"

export interface InventoryModuleOptions {
  readonly table?: InventoryTableConfig
  readonly blocker?: Query<string, void, { readonly reason: string } | null>
  readonly changed?: Command<string, void, void>
  readonly applyEffect?: (bus: ModuleBus, effect: ConsumableEffect) => void
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

interface DefaultInventoryBundle {
  readonly table: InventoryTableConfig
  readonly itemsById: ReadonlyMap<string, InventoryItemDefinition>
}

let cachedDefaultInventory: DefaultInventoryBundle | null = null

function getDefaultInventoryBundle(): DefaultInventoryBundle {
  if (cachedDefaultInventory !== null) return cachedDefaultInventory
  const table = freezeDeep(structuredClone(INVENTORY_TABLE))
  const errors = validateInventoryTable(table)
  if (errors.length > 0) {
    throw new RangeError(`行囊配置非法：${errors.join("；")}`)
  }
  cachedDefaultInventory = Object.freeze({
    table,
    itemsById: new Map(table.items.map((item) => [item.id, item])),
  })
  return cachedDefaultInventory
}

/**
 * Inventory Module：装备、消耗品与历练材料的唯一 State Owner。
 * 功法与武技仍归 Techniques 持有；行囊 UI 的功法页签只读 Techniques 快照。
 */
export class InventoryModule implements GameModule {
  private state: InventoryState | null = null
  private readonly table: InventoryTableConfig
  private readonly itemsById: ReadonlyMap<string, InventoryItemDefinition>

  constructor(private readonly options: InventoryModuleOptions = {}) {
    if (options.table === undefined) {
      const bundle = getDefaultInventoryBundle()
      this.table = bundle.table
      this.itemsById = bundle.itemsById
    } else {
      this.table = structuredClone(options.table)
      const errors = validateInventoryTable(this.table)
      if (errors.length > 0) {
        throw new RangeError(`行囊配置非法：${errors.join("；")}`)
      }
      this.itemsById = new Map(this.table.items.map((item) => [item.id, item]))
    }
  }

  restore(state: InventoryState): void {
    this.state = isolateInventoryState(state, this.table)
  }

  getState(): InventoryState | null {
    return this.state
  }

  private requireState(): InventoryState {
    if (this.state === null) {
      throw new RangeError("Inventory 尚未初始化（缺 inventory.initialize 或 restore）")
    }
    return this.state
  }

  private requireUnblocked(bus: ModuleBus): void {
    const block = this.options.blocker ? bus.executeQuery(this.options.blocker) : null
    if (block) throw new RangeError(block.reason)
  }

  private notifyChanged(bus: ModuleBus): void {
    if (this.options.changed) bus.dispatchCommand(this.options.changed)
  }

  register(bus: ModuleBus): void {
    bus.registerQuery(inventoryStateQuery, () => this.requireState())
    bus.registerQuery(inventoryLoadoutQuery, () => queryInventoryLoadout(this.requireState(), this.table))

    bus.registerCommand(inventoryInitialize, () => {
      if (this.state !== null) {
        throw new RangeError("inventory.initialize 不允许重复初始化")
      }
      this.state = createEmptyInventoryState()
    })

    bus.registerCommand(inventoryAddItem, ({ itemId, amount }) => {
      const state = this.requireState()
      const item = this.itemsById.get(itemId)
      if (!item) throw new RangeError(`未知物品：${itemId}`)
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        throw new RangeError(`增加物品数量必须为正安全整数，收到 ${amount}`)
      }
      const total = (state.counts[itemId] ?? 0) + amount
      if (!Number.isSafeInteger(total)) {
        throw new RangeError(`物品数量超出安全整数范围：${itemId}`)
      }
      this.state = isolateInventoryState(
        { ...state, counts: { ...state.counts, [itemId]: total } },
        this.table,
      )
      bus.publishEvent(emitEvent(itemAcquired, { itemId, amount, total }))
      return { itemId, amount, total }
    })

    bus.registerCommand(inventoryEquip, ({ itemId }) => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      const item = this.itemsById.get(itemId)
      if (!item || item.category !== "equipment") {
        throw new RangeError(`无法穿戴非装备物品：${itemId}`)
      }
      if ((state.counts[itemId] ?? 0) < 1) {
        throw new RangeError(`尚未持有装备：${itemId}`)
      }
      const previousItemId = state.equipped[item.slot]
      if (previousItemId === itemId) return
      this.state = isolateInventoryState(
        { ...state, equipped: { ...state.equipped, [item.slot]: itemId } },
        this.table,
      )
      bus.publishEvent(emitEvent(equipmentChanged, { slot: item.slot, previousItemId, itemId }))
      this.notifyChanged(bus)
    })

    bus.registerCommand(inventoryUnequip, ({ slot }) => {
      this.requireUnblocked(bus)
      if (!(EQUIPMENT_SLOTS as readonly string[]).includes(slot)) {
        throw new RangeError(`未知装备槽位：${String(slot)}`)
      }
      const state = this.requireState()
      const previousItemId = state.equipped[slot]
      if (previousItemId === null) return
      this.state = isolateInventoryState(
        { ...state, equipped: { ...state.equipped, [slot]: null } },
        this.table,
      )
      bus.publishEvent(emitEvent(equipmentChanged, { slot, previousItemId, itemId: null }))
      this.notifyChanged(bus)
    })

    bus.registerCommand(inventoryUseConsumable, ({ itemId }) => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      const item = this.itemsById.get(itemId)
      if (!item || item.category !== "consumable") {
        throw new RangeError(`无法使用非消耗品：${itemId}`)
      }
      const current = state.counts[itemId] ?? 0
      if (current < 1) {
        throw new RangeError(`消耗品数量不足：${itemId}`)
      }
      const remaining = current - 1
      const nextCounts = { ...state.counts }
      if (remaining > 0) nextCounts[itemId] = remaining
      else delete nextCounts[itemId]

      this.state = isolateInventoryState({ ...state, counts: nextCounts }, this.table)
      bus.publishEvent(emitEvent(consumableUsed, { itemId, remaining }))
      if (this.options.applyEffect) {
        for (const effect of item.effects) {
          this.options.applyEffect(bus, effect)
        }
      }
      return { itemId, remaining }
    })

    bus.registerCommand(inventoryCraftRecipe, ({ recipeId }) => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      const recipe = this.table.recipes.find((candidate) => candidate.id === recipeId)
      if (!recipe) {
        throw new RangeError(`未知炼丹配方：${recipeId}`)
      }
      for (const ingredient of recipe.ingredients) {
        const owned = state.counts[ingredient.itemId] ?? 0
        if (owned < ingredient.count) {
          throw new RangeError(`材料不足：${ingredient.itemId}（需要 ${ingredient.count}，当前 ${owned}）`)
        }
      }
      const nextCounts: Record<string, number> = { ...state.counts }
      for (const ingredient of recipe.ingredients) {
        const left = (nextCounts[ingredient.itemId] ?? 0) - ingredient.count
        if (left > 0) nextCounts[ingredient.itemId] = left
        else delete nextCounts[ingredient.itemId]
      }
      const total = (nextCounts[recipe.outputItemId] ?? 0) + recipe.outputCount
      if (!Number.isSafeInteger(total)) {
        throw new RangeError(`产出数量超出安全整数范围：${recipe.outputItemId}`)
      }
      nextCounts[recipe.outputItemId] = total
      this.state = isolateInventoryState({ ...state, counts: nextCounts }, this.table)
      bus.publishEvent(
        emitEvent(recipeCrafted, {
          recipeId: recipe.id,
          outputItemId: recipe.outputItemId,
          outputCount: recipe.outputCount,
          total,
        }),
      )
      return {
        recipeId: recipe.id,
        outputItemId: recipe.outputItemId,
        outputCount: recipe.outputCount,
        total,
      }
    })

    bus.registerCommand(inventoryConsumeItem, ({ itemId, amount, allowEquipped }) => {
      const state = this.requireState()
      const item = this.itemsById.get(itemId)
      if (!item) throw new RangeError(`未知物品：${itemId}`)
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        throw new RangeError(`消耗物品数量必须为正安全整数，收到 ${amount}`)
      }
      const current = state.counts[itemId] ?? 0
      if (current < amount) {
        throw new RangeError(`物品数量不足：${itemId}（需要 ${amount}，当前 ${current}）`)
      }
      const remaining = current - amount
      let nextEquipped = state.equipped
      let unequippedSlot: EquipmentSlot | null = null
      if (item.category === "equipment" && state.equipped[item.slot] === itemId) {
        if (!allowEquipped && remaining < 1) {
          throw new RangeError(`装备 ${itemId} 正在穿戴中，不可消耗最后一件`)
        }
        if (allowEquipped && remaining === 0) {
          nextEquipped = { ...state.equipped, [item.slot]: null }
          unequippedSlot = item.slot
        }
      }
      const nextCounts = { ...state.counts }
      if (remaining > 0) nextCounts[itemId] = remaining
      else delete nextCounts[itemId]
      this.state = isolateInventoryState(
        { ...state, counts: nextCounts, equipped: nextEquipped },
        this.table,
      )
      if (unequippedSlot !== null) {
        bus.publishEvent(emitEvent(equipmentChanged, { slot: unequippedSlot, previousItemId: itemId, itemId: null }))
        this.notifyChanged(bus)
      }
      bus.publishEvent(emitEvent(itemConsumed, { itemId, amount, remaining }))
      return { itemId, amount, remaining }
    })
  }
}
