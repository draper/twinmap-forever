// Which goal Twinmap plans its own journey to, and when a journey it shows is stale.
import { YARDS_PER_UNIT, type Point } from './geo'
import type { Continent } from './maps'
import type { Route } from './route'

export interface PlanGoal<P> {
  pin: P
  continent: Continent
  at: Point
}

/**
 * The goal of the journey Twinmap plans without Shortest Path.
 * A route another addon set is the goal even before it is sent to the game: the addon set it for the
 * player to follow, and "not sent" only means the game has not been given it yet. A point the game
 * follows by itself wins over it only when the player chose that point after the addon's route came
 * (followChosenSince): a point chosen before, or kept from an earlier session, is not a choice against
 * this route. An addon's route that was sent to the game keeps the old rule too: its next stop is the goal.
 * A route the player made keeps the old rule: its next stop, unless it has not been sent
 * and the game follows a point of its own.
 */
export function planGoalOf<P, F extends PlanGoal<P>>(route: Route, stop: F | null, followed: F | null, followChosenSince: boolean): F | null {
  if (stop && route.owner) return followed && followChosenSince && !route.sent ? followed : stop
  if (stop && (route.sent || !followed)) return stop
  return followed
}

export interface LegLine {
  mode: string
  /** Each point with its own continent: a boat or a zeppelin can cross from one to the other. */
  points: { continent: Continent; at: Point }[]
}

const RIDES = new Set(['flight', 'boat', 'zeppelin'])

/** Yards from the character to a leg; Infinity when no part of the leg is on the character's continent. */
function yardsToLeg(leg: LegLine, me: { continent: Continent; units: Point }): number {
  const p = leg.points
  let best = Infinity
  for (const q of p) if (q.continent === me.continent) best = Math.min(best, Math.hypot(q.at.x - me.units.x, q.at.y - me.units.y) * YARDS_PER_UNIT)
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i]!, b = p[i + 1]!
    if (a.continent !== me.continent || b.continent !== me.continent) continue
    const dx = b.at.x - a.at.x, dy = b.at.y - a.at.y, length = dx * dx + dy * dy
    const t = length ? Math.max(0, Math.min(1, ((me.units.x - a.at.x) * dx + (me.units.y - a.at.y) * dy) / length)) : 0
    best = Math.min(best, Math.hypot(me.units.x - (a.at.x + dx * t), me.units.y - (a.at.y + dy * t)) * YARDS_PER_UNIT)
  }
  return best
}

/**
 * Whether the journey shown no longer starts where the character is: the character is more than
 * `off` yards from every leg, or it is on a later walk and farther than `off` yards from the first leg,
 * so a leg before it is behind (a flight landed, a walk finished). On a flight, a boat or a zeppelin
 * the journey stays: the character is carried along that leg, and a plan from there would walk it
 * back to a flight master. `taxi` is the game's word that the character is on a flight master's flight.
 * A journey whose legs have no lines to compare is not judged.
 */
export function planStale(legs: (LegLine | null)[], me: { continent: Continent; units: Point } | null, off: number, taxi = false): boolean {
  if (!me || taxi || legs.length === 0 || legs.some((leg) => leg === null)) return false
  const lines = legs as LegLine[]
  const away = lines.map((leg) => yardsToLeg(leg, me))
  const on = away.findIndex((d) => d <= off)
  if (on < 0) return true
  if (on === 0 || away[0]! <= off) return false
  // On a later leg: still riding it, unless a walk after it is also under the character (landed or docked).
  const riding = lines.findIndex((leg, i) => i > 0 && RIDES.has(leg.mode) && away[i]! <= off)
  if (riding >= 0 && !lines.some((leg, i) => i > riding && leg.mode === 'walk' && away[i]! <= off)) return false
  return true
}

/**
 * Whether the journey shown stays when a new plan for the same goal comes: only while the character
 * is still on it, the way differs, and the new way saves less than `saves` seconds or `part` of the
 * time left. A stale journey is always replaced.
 */
export function keepShown(sameGoal: boolean, stale: boolean, modesDiffer: boolean, left: number, seconds: number, saves: number, part: number): boolean {
  if (!sameGoal || stale || !modesDiffer) return false
  return left - seconds < Math.min(saves, part * left)
}

/**
 * Whether the point the game follows by itself was chosen after the route of another addon came.
 * Only a change seen while the link was already live, and after the follow state was already known
 * on that link, counts. On start, after a link drop or a /reload, the route comes back from kept.json
 * before the link is live, and the followed point arrives later: that arrival is not a choice.
 * The follow section is absent until a pin has ever been followed, so once the link has been live
 * for `settle` ms (longer than the addon's 30 s resend) with no follow section, "none followed" is known.
 */
export interface FollowWatch {
  liveSince: number | null
  known: boolean
  follow: string
  route: string
  chosenSince: boolean
}

export const followWatch = (): FollowWatch => ({ liveSince: null, known: false, follow: '', route: '', chosenSince: false })

export function watchFollow(w: FollowWatch, now: number, live: boolean, followTold: boolean, follow: string, route: string, settle: number): FollowWatch {
  if (!live) return { ...w, liveSince: null, known: false }
  const liveSince = w.liveSince ?? now
  const known = followTold || now - liveSince >= settle
  if (!w.known || !known) {
    // Not known yet, or just became known: this is the baseline, not a change.
    return { liveSince, known, follow: known ? follow : '', route, chosenSince: w.chosenSince }
  }
  let chosenSince = w.chosenSince
  if (route !== w.route) chosenSince = false
  else if (follow !== w.follow) chosenSince = follow !== '' && route !== ''
  return { liveSince, known, follow, route, chosenSince }
}
