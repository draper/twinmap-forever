// Which goal Twinmap plans its own journey to, and when a journey it shows is stale.
import { unitsOfWorld, YARDS_PER_UNIT, type Point } from './geo'
import { drawn, type Continent } from './maps'
import type { PlanLeg, Where } from './plan'
import { ARRIVE, type Route } from './route'
import type { WayLeg } from './journey'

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
export function planGoalOf<P, F extends PlanGoal<P>>(route: Route, stop: F | null, followed: F | null, followChosenSince: boolean, chosen: F | null = null): F | null {
  // The point the player sent to the game is the goal at once, even when the game followed that very point before.
  if (chosen && !(stop && route.sent)) return chosen
  if (stop && route.owner) return followed && followChosenSince && !route.sent ? followed : stop
  if (stop && (route.sent || !followed)) return stop
  return followed
}

export interface LegPlace {
  continent: Continent
  at: Point
}

export interface LegLine {
  mode: string
  /** Each point with its own continent: a boat or a zeppelin can cross from one to the other. */
  points: LegPlace[]
  /**
   * Where the leg really starts and ends. A ship or a zeppelin draws its whole round, which neither
   * starts nor ends where the character boards or lands. Null where that end is off the drawn maps.
   */
  from?: LegPlace | null
  to?: LegPlace | null
  /** The travel data did not give the way of this boat or zeppelin. */
  unknownWay?: boolean
}

type Here = { continent: Continent; units: Point }

const RIDES = new Set(['flight', 'boat', 'zeppelin'])
const VESSELS = new Set(['boat', 'zeppelin'])
/** The hearthstone, portals and passages: only where one goes in and where one comes out, nothing between. */
const INSTANT = new Set(['teleport', 'portal', 'passage'])
const isTransfer = (mode: string): boolean => RIDES.has(mode) || INSTANT.has(mode)

const hereOf = (me: Here): LegPlace => ({ continent: me.continent, at: me.units })
const distance = (a: LegPlace | null | undefined, b: LegPlace | null | undefined): number =>
  a && b && a.continent === b.continent ? Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) * YARDS_PER_UNIT : Infinity
const begin = (leg: LegLine): LegPlace | null => (leg.from !== undefined ? leg.from : (leg.points[0] ?? null))
const finish = (leg: LegLine): LegPlace | null => (leg.to !== undefined ? leg.to : (leg.points.at(-1) ?? null))

/** The planner's legs as lines to judge, leaving out the same legs as the map does (the tram's tunnel). */
export function linesOfPlan(legs: readonly PlanLeg[]): LegLine[] {
  const place = ([map, x, y]: Where): LegPlace | null => {
    const continent = drawn(map)
    return continent === null ? null : { continent, at: unitsOfWorld(x, y) }
  }
  return legs.flatMap((leg): LegLine[] => {
    const points = leg.way.flatMap((w) => {
      const p = place(w)
      return p ? [p] : []
    })
    if (points.length <= 1) return []
    if (leg.mode === 'walk') return [{ mode: leg.mode, points }]
    const from = place(leg.from), to = place(leg.to)
    const line: LegLine = { mode: leg.mode, points, from, to }
    if (VESSELS.has(leg.mode)) {
      // The fallback of plan.ts is the two docks alone; a way may also lack one of the two continents.
      const docksOnly = leg.way.length === 2 && leg.way.every((w, i) => {
        const end = i === 0 ? leg.from : leg.to
        return w[0] === end[0] && w[1] === end[1] && w[2] === end[2]
      })
      const lacks = (c: Continent | undefined): boolean => c !== undefined && points.filter((p) => p.continent === c).length < 2
      line.unknownWay = docksOnly || lacks(from?.continent) || lacks(to?.continent)
    }
    return [line]
  })
}

/** Yards from the character to a leg; Infinity when no part of the leg is on the character's continent. */
function yardsToLeg(leg: LegLine, me: Here): number {
  const here = hereOf(me)
  if (INSTANT.has(leg.mode)) return Math.min(distance(begin(leg), here), distance(finish(leg), here))
  const p = leg.points
  let best = Infinity
  for (const q of p) best = Math.min(best, distance(q, here))
  // The dock itself, which a vessel's recorded way can miss by more than a little.
  if (RIDES.has(leg.mode)) best = Math.min(best, distance(leg.from, here), distance(leg.to, here))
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
 * A boat or zeppelin between two continents whose way is not known: the character on either continent
 * may be on it, since nothing tells where it sails.
 */
function unknownCrossing(leg: LegLine, me: Here): boolean {
  if (!VESSELS.has(leg.mode)) return false
  const a = begin(leg), b = finish(leg)
  if (!a || !b || a.continent === b.continent) return false
  if (me.continent !== a.continent && me.continent !== b.continent) return false
  return leg.unknownWay ?? leg.points.length === 2
}

/**
 * Whether the journey shown no longer starts where the character is: the character is more than
 * `off` yards from every leg, or it is on a later walk and farther than `off` yards from the first leg,
 * so a leg before it is behind (a flight landed, a walk finished). A journey that starts with a ride,
 * the hearthstone or a portal is stale as well once the character has come out of it. On a flight, a boat or a zeppelin
 * the journey stays: the character is carried along that leg, and a plan from there would walk it
 * back to a flight master. `taxi` is the game's word that the character is on a flight master's flight.
 * `origin` is where the character stood when the journey was planned: there it is never stale.
 * A journey whose legs have no lines to compare is not judged.
 */
export function planStale(legs: (LegLine | null)[], me: Here | null, off: number, taxi = false, origin: Here | null = null): boolean {
  if (!me || taxi || legs.length === 0 || legs.some((leg) => leg === null)) return false
  const lines = legs as LegLine[]
  const here = hereOf(me)
  const away = lines.map((leg) => yardsToLeg(leg, me))
  const first = lines[0]!
  const start = origin ? hereOf(origin) : begin(first)
  const home = distance(start, here)
  if (origin && home < 0.01) return false

  const laterWalk = (i: number): boolean => lines.some((leg, j) => j > i && leg.mode === 'walk' && away[j]! <= off)
  const riding = (i: number): boolean => {
    const leg = lines[i]!
    if (!RIDES.has(leg.mode)) return false
    if (unknownCrossing(leg, me)) {
      const landed = distance(finish(leg), here) <= off && distance(finish(leg), here) < distance(begin(leg), here)
      return !landed
    }
    return away[i]! <= off
  }

  if (isTransfer(first.mode)) {
    // Each ride, portal or hearthstone in a row from the start: at its end the character has taken it.
    let chain = 0
    while (chain < lines.length && isTransfer(lines[chain]!.mode)) chain++
    for (let i = 0; i < chain; i++) {
      const end = finish(lines[i]!)
      const d = distance(end, here)
      if (d <= off && d < home && distance(start, end) >= 1) return true
    }
    // Waiting where the journey starts, even when a later walk comes back past it.
    if (home <= off) return false

    // Walked on after the rides.
    if (laterWalk(0)) return true
    if (riding(0)) return false
    for (let i = 1; i < lines.length; i++) {
      if (riding(i) && !laterWalk(i)) return false
    }
    return true
  }

  if (away[0]! <= off) return false
  // A crossing without a recorded way ends at its arrival dock.
  if (lines.some((leg, i) => i > 0 && unknownCrossing(leg, me) && !riding(i))) return true
  // On a later leg: still riding it, unless a walk after it is also under the character (landed or docked).
  const known = lines.findIndex((leg, i) => i > 0 && RIDES.has(leg.mode) && away[i]! <= off)
  if (known >= 0 && !laterWalk(known)) return false
  for (let i = 1; i < lines.length; i++) {
    if (unknownCrossing(lines[i]!, me) && riding(i) && !laterWalk(i)) return false
  }
  return true
}

/** While on a taxi, the journey shown for the same goal stays: a plan made in mid-air is not a good one to swap in. */
export function holdOnTaxi(hasPlan: boolean, sameGoal: boolean, taxi: boolean, askedOnTaxi = false): boolean {
  return hasPlan && sameGoal && (taxi || askedOnTaxi)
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

/** The player sent a route, or this very point, to the game. */
export type RefreshPin = { m: number; x: number; y: number; name: string }
export type RefreshNotice = 'route' | { kind: 'pin'; pin: RefreshPin; route: string }

export interface ChosenPin {
  pin: RefreshPin
  /** The route the app had when the point was sent. */
  route: string
  /** The game has told that it follows this point. */
  seen: boolean
}

/** Which stops the route has, whatever its place on them and whether the game has it. */
export function routeMarkOf(route: Route): string {
  return route.stops.length ? JSON.stringify([route.owner ?? '', route.stops.map((s) => [s.pin?.m ?? s.continent, s.pin?.x ?? s.at.x, s.pin?.y ?? s.at.y])]) : ''
}

export interface GoalPlace {
  continent: Continent
  at: Point
}

export const nearPlace = (a: GoalPlace | null | undefined, b: GoalPlace | null | undefined): boolean =>
  !!a && !!b && a.continent === b.continent && Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) * YARDS_PER_UNIT < ARRIVE

/** The point sent is over once another route comes, a route is sent, or the game followed it and then let it go or follows another. */
export function watchChosenPin(chosen: ChosenPin | null, route: Route, live: boolean, follows: boolean): ChosenPin | null {
  if (!chosen) return null
  if ((route.sent && route.next < route.stops.length) || routeMarkOf(route) !== chosen.route) return null
  if (!live) return chosen
  if (follows) return chosen.seen ? chosen : { ...chosen, seen: true }
  if (chosen.seen) return null
  return chosen
}

/** The goal of the one active route: the next stop of the route the game has, or the point the player sent. */
export function activeGoalOf(route: Route, chosen: GoalPlace | null): GoalPlace | null {
  const stop = route.sent ? route.stops[route.next] : undefined
  return stop ?? chosen
}

/** Another addon or guide leads elsewhere: hide its blue line from the character while one route is active.
 *  With no journey line drawn, the blue line stays when it leads to the same place as the active goal. */
export function hideGuideLine(active: GoalPlace | null, guide: GoalPlace | null | undefined, journeyDrawn: boolean): boolean {
  if (!active) return false
  return journeyDrawn || !nearPlace(active, guide)
}

export function journeyDrawnOn(
  continent: Continent,
  here: Continent | null | undefined,
  goal: GoalPlace | null,
  ahead: readonly WayLeg[] | null,
  walked: { continent: Continent; points: Point[] } | null,
  remaining: (walked: { continent: Continent; points: Point[] }) => number,
  colours: Readonly<Partial<Record<string, string>>>
): boolean {
  const later = (ahead ?? []).some((leg, i) => {
    if (leg.mode === 'walk') return i > 0 && leg.points.length > 1 && leg.points[0]!.continent === continent && leg.points.at(-1)!.continent === continent
    if (!colours[leg.mode]) return false
    let run = 0
    for (const p of leg.points) {
      run = p.continent === continent ? run + 1 : 0
      if (run > 1) return true
    }
    return false
  })
  return later || (!!goal && !!walked && here === continent && walked.continent === continent && remaining(walked) > 1)
}
