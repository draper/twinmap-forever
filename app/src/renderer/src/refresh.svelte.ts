// A route or a point the player sent to the game: every screen plans its journey afresh from where
// the character is now. Told by the app to every screen, its own window and a phone alike.
let count = $state(0)
let kind = $state<'route' | 'pin'>('route')
window.twinmap.onRefresh?.((sent) => {
  kind = sent === 'pin' ? 'pin' : 'route'
  count++
})

export const refresh = {
  get count() {
    return count
  },
  get kind() {
    return kind
  },
}

/** The player sent the route, or a point, to the game: this screen and the others refresh. */
export function routesSent(sent: 'route' | 'pin'): void {
  kind = sent
  count++
  void window.twinmap.refreshRoutes?.(sent)
}
