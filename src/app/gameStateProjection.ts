import type { GameState } from "./GameState.ts"
import type { GameRuntimeRestoreState, GameSnapshot } from "./createGameRuntime.ts"

/** Simulator 的数据形状投影，不持有或结算任何游戏状态。 */
export function toGameState(snapshot: GameSnapshot): GameState {
  const character = snapshot.player.character
  if (character === null || snapshot.world === null) throw new RangeError("完整游戏尚未初始化")
  return {
    time: snapshot.time,
    battle: snapshot.battle, worldProtection: snapshot.worldProtection, resourceCaps: snapshot.resourceCaps,
    inventory: snapshot.inventory, exploration: snapshot.exploration,
    forging: snapshot.forging, sect: snapshot.sect, sanctuary: snapshot.sanctuary, pagoda: snapshot.pagoda,
    player: { ...character, cultivation: snapshot.cultivation, acquired: { resources: snapshot.resources, techniques: snapshot.techniques } },
    world: snapshot.world,
    rng: snapshot.rng,
    eventHistory: snapshot.eventHistory,
    flags: snapshot.flags,
  }
}

export function toRuntimeRestore(state: GameState): GameRuntimeRestoreState {
  return {
    ticks: state.time.ticks,
    battle: state.battle, worldProtection: state.worldProtection, resourceCaps: state.resourceCaps,
    inventory: state.inventory, exploration: state.exploration,
    forging: state.forging, sect: state.sect, sanctuary: state.sanctuary, pagoda: state.pagoda,
    character: {
      id: state.player.id,
      ...(state.player.name !== undefined ? { name: state.player.name } : {}),
      age: state.player.age,
      innate: state.player.innate,
      life: state.player.life,
    },
    world: state.world,
    rng: state.rng,
    cultivation: state.player.cultivation,
    resources: state.player.acquired.resources,
    techniques: state.player.acquired.techniques,
    flags: state.flags,
    eventHistory: state.eventHistory,
  }
}
