// The revenue chart's money labels sit on two backgrounds: the lower ones on the Sea Green
// fill, the higher ones on the panel above it (spec D4.1). Each takes the color that reads on
// what is behind its middle.

/**
 * Whether a money label sits on the fill.
 *
 * @param labelMiddle the y of the label's middle, in SVG coordinates (down is larger)
 * @param fillTop the y of the fill's top at the chart's right-hand edge, where the labels are
 * @returns true when the label's middle is below the fill's top
 */
export function labelOnFill(labelMiddle: number, fillTop: number): boolean {
  return labelMiddle > fillTop
}

/** The label's color: Midnight on the fill, ink on the panel. */
export const moneyLabelColor = (labelMiddle: number, fillTop: number) =>
  labelOnFill(labelMiddle, fillTop) ? 'var(--color-midnight)' : 'var(--color-ink)'
