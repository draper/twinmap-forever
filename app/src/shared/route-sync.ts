// Keeps the route in the game the same as the one the player sent. An addon may replace or clear
// a route; only a route the player had sent to the game carries on to its replacement.
import { hearAddons, type AddonRoute, type Asked } from './addon-route'
import type { GameMap } from './maps'
import { noRoute, type Route } from './route'

/** ClearRoute() and a new Route() this close together are one replacement, as Questmeister starts a route on purpose. */
export const REPLACE_WITHIN = 6000
/** How long a mismatch is left before the game's route is taken away: sends and the game's answers take a few seconds. */
export const STALE_AFTER = 6000

/** The same without any request to send it to the game again. */
export function settled(route: Route): Route {
  if (!route.resend && !route.cleared) return route
  if (!route.stops.length) return noRoute()
  const { resend: _resend, cleared: _cleared, ...rest } = route
  return rest
}

export function replacementForGame(before: Route, after: Route, asked: AddonRoute, now: number): Route {
  if (after === before) return after
  const following = before.sent || before.resend === true
  if (!after.stops.length) {
    if (!asked.stops && before.owner && following) return { stops: [], next: 0, sent: false, cleared: { owner: before.owner, at: now } }
    return after
  }
  if (after.sent || !after.owner) return after
  if (before.stops.length && before.owner === after.owner && following) return { ...after, resend: true }
  const cleared = before.cleared
  if (!before.stops.length && cleared && cleared.owner === after.owner && now - cleared.at <= REPLACE_WITHIN && now >= cleared.at - 1000)
    return { ...after, resend: true }
  return after
}

/** What the addons asked, with the mark that keeps a replacement going to the game, whichever screen heard it first. */
export function hearAddonChanges(route: Route, done: Asked, asked: AddonRoute[], maps: GameMap[], off: string[], now: number): { route: Route; done: Asked } {
  let current = { route, done }
  for (const a of asked) {
    const before = current.route
    const next = hearAddons(before, current.done, [a], maps, off)
    current = { route: replacementForGame(before, next.route, a, now), done: next.done }
  }
  return current
}

/** Whether a route the game holds is not the route the app gave it. Unfinished changes wait for their own handling. */
export function staleRoute(route: Route | null, gameT: number | null | undefined): boolean {
  if (!route || gameT == null) return false
  if (route.resend || route.cleared || route.again) return false
  return !(route.sent && route.stops.length > 0 && route.t === gameT)
}

/** Whether main may take the game's route away now. outgoing: the route last written for the game. */
export function mayClearStale(route: Route | null, gameT: number | null, outgoing: unknown): boolean {
  if (!staleRoute(route, gameT)) return false
  if (typeof outgoing !== 'object' || !outgoing) return false // already taken away
  const t = (outgoing as { t?: unknown }).t
  // A newer route that is the app's own may still be on its way to the game.
  if (route?.sent && route.t === t) return false
  return true
}
