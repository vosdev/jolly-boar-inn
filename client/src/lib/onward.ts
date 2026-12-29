/** The line at the foot of the host's box that moves a daily on (`Said`). */
export interface Onward {
  text: string
  /** Left out while there is nothing to move on from: the line then only keeps its row. */
  press?: () => void
}
