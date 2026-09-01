export type Counter = Record<string, number>

export function createCounter(): Counter {
  return {}
}

export function incrementCounter(counter: Counter, key: string, amount = 1): void {
  counter[key] = (counter[key] ?? 0) + amount
}

