export type Sample = {seconds: number; value: number; weight: number}
export type Point = Pick<Sample, 'seconds' | 'value'>

const epsilon = 1e-9

// Weighted PAVA manages maximal contiguous equal-mean blocks in a stack.
export function nondecreasing(samples: Sample[]): Point[] {
  const blocks: {start: number; end: number; total: number; weight: number}[] = []
  for (const [index, sample] of samples.entries()) {
    blocks.push({start: index, end: index, total: sample.value * sample.weight, weight: sample.weight})
    while (blocks.length > 1) {
      const right = blocks[blocks.length - 1]
      const left = blocks[blocks.length - 2]
      if (left.total / left.weight <= right.total / right.weight) break
      blocks.pop()
      left.end = right.end
      left.total += right.total
      left.weight += right.weight
    }
  }
  const fit: Point[] = []
  for (const block of blocks) {
    for (let index = block.start; index <= block.end; index += 1) {
      fit.push({seconds: samples[index].seconds, value: block.total / block.weight})
    }
  }
  return fit
}

export function firstAtLeast(curve: Point[], level: number): number | undefined {
  const index = curve.findIndex(point => point.value >= level - epsilon)
  if (index < 0) return
  const right = curve[index]
  const left = curve[index - 1]
  if (!left || Math.abs(right.value - level) <= epsilon) return right.seconds
  return left.seconds + (right.seconds - left.seconds) * (level - left.value) / (right.value - left.value)
}

export function lastAtMost(curve: Point[], level: number): number | undefined {
  let index = curve.length - 1
  while (index >= 0 && curve[index].value > level + epsilon) index -= 1
  if (index < 0) return
  const left = curve[index]
  const right = curve[index + 1]
  if (!right || Math.abs(left.value - level) <= epsilon) return left.seconds
  return left.seconds + (right.seconds - left.seconds) * (level - left.value) / (right.value - left.value)
}
