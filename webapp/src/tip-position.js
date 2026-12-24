// Place of a help box near its button, in the coordinates of the window: always inside the visible page,
// under the button when it fits, otherwise above. Pure logic, tested.
const GAP = 6, MARGIN = 8

export function tipPosition(button, tip, view) {
  const left = Math.max(MARGIN, Math.min(button.right - tip.width + MARGIN, view.width - tip.width - MARGIN))
  const below = button.bottom + GAP
  const above = button.top - GAP - tip.height
  const top = below + tip.height <= view.height - MARGIN || above < MARGIN ? below : above
  return { left, top }
}
