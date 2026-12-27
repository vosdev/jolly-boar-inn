/**
 * The places, in an order of `ranks`, of the entries in the right order among themselves:
 * the most that could stay put while the rest move into place, equal ranks either way
 * round, and where as many could stay either way, those with the most in their exact
 * place. None when no two of different ranks are in order, since one entry alone, or a
 * tie, is in order with nothing.
 */
export function inOrder(ranks: readonly number[]): number[] {
  if (!ranks.some((rank, i) => ranks.slice(i + 1).some((after) => rank < after))) return []
  const sorted = [...ranks].sort((a, b) => a - b)
  const inPlace = (run: number[]) => run.filter((at) => ranks[at] === sorted[at]).length
  const longer = (best: number[], run: number[]) =>
    run.length > best.length || (run.length === best.length && inPlace(run) > inPlace(best))
      ? run
      : best
  /** The longest run ending on each entry. */
  const runs: number[][] = []
  for (const [at, rank] of ranks.entries()) {
    const before = runs.filter((_, i) => ranks[i]! <= rank).reduce(longer, [])
    runs.push([...before, at])
  }
  return runs.reduce(longer, [])
}
