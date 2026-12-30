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
 * this route. A route the player made keeps the old rule: its next stop, unless it has not been sent
 * and the game follows a point of its own.
 */
export function planGoalOf<P, F extends PlanGoal<P>>(route: Route, stop: F | null, followed: F | null, followChosenSince: boolean): F | null {
  if (stop && route.owner) return followed && followChosenSince ? followed : stop
  if (stop && (route.sent || !followed)) return stop
  return followed
}

export interface LegLine {
  continent: Continent
  points: Point[]
}

/** Yards from a point to a line on the same continent; Infinity when the line is elsewhere or empty. */
function yardsToLine(line: LegLine, me: { continent: Continent; units: Point }): number {
  if (line.continent !== me.continent || line.points.length === 0) return Infinity
  const p = line.points
  if (p.length === 1) return Math.hypot(p[0]!.x - me.units.x, p[0]!.y - me.units.y) * YARDS_PER_UNIT
  let best = Infinity
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i]!, b = p[i + 1]!, dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy
    const t = length ? Math.max(0, Math.min(1, ((me.units.x - a.x) * dx + (me.units.y - a.y) * dy) / length)) : 0
    best = Math.min(best, Math.hypot(me.units.x - (a.x + dx * t), me.units.y - (a.y + dy * t)))
  }
  return best * YARDS_PER_UNIT
}

/**
 * Whether the journey shown no longer starts where the character is: the character is more than
 * `off` yards from every leg, or it is on a later leg and farther than `off` yards from the first one,
 * so a leg before it is behind (a flight landed, a walk finished). A journey whose legs have no lines
 * to compare is not judged.
 */
export function planStale(legs: (LegLine | null)[], me: { continent: Continent; units: Point } | null, off: number): boolean {
  if (!me || legs.length === 0 || legs.some((leg) => leg === null)) return false
  const away = (legs as LegLine[]).map((leg) => yardsToLine(leg, me))
  const on = away.findIndex((d) => d <= off)
  if (on < 0) return true
  return on > 0 && away[0]! > off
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
