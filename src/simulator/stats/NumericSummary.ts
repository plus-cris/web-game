export interface NumericSummary {
  count: number
  sum: number
  min: number
  max: number
  average: number
}

export function createNumericSummary(): NumericSummary {
  return { count: 0, sum: 0, min: 0, max: 0, average: 0 }
}

export function addNumericValue(summary: NumericSummary, value: number): void {
  if (summary.count === 0) {
    summary.min = value
    summary.max = value
  } else {
    summary.min = Math.min(summary.min, value)
    summary.max = Math.max(summary.max, value)
  }
  summary.count++
  summary.sum += value
  summary.average = summary.sum / summary.count
}
