import { expect, test } from 'vitest'
import { YARDS_PER_UNIT } from './geo'
import type { Route, Stop } from './route'
import { followWatch, keepShown, planGoalOf, planStale, watchFollow, type FollowWatch, type LegLine } from './single-route'

const stop = (name: string, x: number, y: number): Stop => ({ name, continent: 1, at: { x, y }, pin: { m: 1443, x, y } })
const strange = { pin: { m: 1443, x: 35.7, y: 92.2 }, continent: 1 as const, at: { x: 108.29, y: 145.34 }, name: 'Strange Alliance (only known cluster)' }
const oldPin = { pin: { m: 1443, x: 50.4, y: 49.5 }, continent: 1 as const, at: { x: 100, y: 120 }, name: 'Desolace 50.4, 49.5' }
const addon: Route = { stops: [stop('Strange Alliance (only known cluster)', 35.7, 92.2)], next: 0, sent: false, owner: 'Questmeister' }

test('an addon route not sent to the game is the goal, over a point followed from before', () => {
  expect(planGoalOf(addon, strange, oldPin, false)).toBe(strange)
})

test('a point the player chose to follow after the addon route came wins', () => {
  expect(planGoalOf(addon, strange, oldPin, true)).toBe(oldPin)
})

test('a sent addon route is the goal too', () => {
  expect(planGoalOf({ ...addon, sent: true, t: 1 }, strange, oldPin, false)).toBe(strange)
  expect(planGoalOf({ ...addon, sent: true, t: 1 }, strange, oldPin, true)).toBe(strange)
})

test('a route the player made keeps the old rule', () => {
  const mine: Route = { stops: addon.stops, next: 0, sent: false }
  expect(planGoalOf(mine, strange, oldPin, false)).toBe(oldPin)
  expect(planGoalOf({ ...mine, sent: true, t: 1 }, strange, oldPin, false)).toBe(strange)
  expect(planGoalOf(mine, strange, null, false)).toBe(strange)
  expect(planGoalOf(noStops(), null, oldPin, false)).toBe(oldPin)
})
const noStops = (): Route => ({ stops: [], next: 0, sent: false })

// Units: yards / YARDS_PER_UNIT. A trip from north of Auberdine: walk to Auberdine, fly to Nijel's Point, walk south.
const u = (yards: number): number => yards / YARDS_PER_UNIT
const line = (pts: [number, number][], mode = 'walk'): LegLine => ({ mode, points: pts.map(([x, y]) => ({ continent: 1, at: { x: u(x), y: u(y) } })) })
const walkToAuberdine = line([[0, 0], [0, 1500]])
const flyToNijels = line([[0, 1500], [200, 4000], [300, 6500]], 'flight')
const walkOn = line([[300, 6500], [900, 9000]])
const trip = [walkToAuberdine, flyToNijels, walkOn]
const at = (x: number, y: number) => ({ continent: 1 as const, units: { x: u(x), y: u(y) } })

test('landed at Nijel\'s Point: the plan from before the flight is stale', () => {
  expect(planStale(trip, at(300, 6500), 40)).toBe(true)
})

test('still walking to Auberdine: the plan is current', () => {
  expect(planStale(trip, at(10, 700), 40)).toBe(false)
})

test('on the flight: the journey stays, with or without the taxi flag', () => {
  expect(planStale(trip, at(200, 4000), 40)).toBe(false)
  expect(planStale(trip, at(900, 4200), 40, true)).toBe(false)
})

test('a boat crossing continents is judged on each point own continent', () => {
  const boat: LegLine = { mode: 'boat', points: [{ continent: 1, at: { x: u(0), y: u(0) } }, { continent: 0, at: { x: u(2000), y: u(2000) } }, { continent: 0, at: { x: u(5000), y: u(5000) } }] }
  const legs: LegLine[] = [line([[0, -800], [0, 0]]), boat, { mode: 'walk', points: [{ continent: 0, at: { x: u(5000), y: u(5000) } }, { continent: 0, at: { x: u(5000), y: u(6000) } }] } as LegLine]
  expect(planStale(legs, { continent: 0, units: { x: u(2000), y: u(2000) } }, 40)).toBe(false)
  expect(planStale(legs, { continent: 0, units: { x: u(5000), y: u(5500) } }, 40)).toBe(true)
})

test('clearly off every leg: stale', () => {
  expect(planStale(trip, at(1500, 700), 40)).toBe(true)
})

test('a plan all on foot from here is current, and one left behind is stale', () => {
  const walk = [line([[300, 6500], [900, 9000]])]
  expect(planStale(walk, at(320, 6600), 40)).toBe(false)
  expect(planStale(walk, at(300, 6000), 40)).toBe(true)
})

test('legs without lines are not judged', () => {
  expect(planStale([null], at(0, 0), 40)).toBe(false)
})

test('the old plan stays only while the character is on it and the new way saves little', () => {
  expect(keepShown(true, false, true, 600, 590, 30, 0.1)).toBe(true)
  expect(keepShown(true, true, true, 600, 590, 30, 0.1)).toBe(false)
  expect(keepShown(true, false, true, 840, 240, 30, 0.1)).toBe(false)
  expect(keepShown(false, false, true, 600, 590, 30, 0.1)).toBe(false)
})

// Follow watch: startup, link drop, genuine first pin.
const SETTLE = 45_000
const ROUTE = 'Questmeister 1443:35.7:92.2'
const PIN = '1443:50.4:49.5'
const run = (steps: [number, boolean, boolean, string, string][]): FollowWatch => steps.reduce((w, [now, live, told, follow, route]) => watchFollow(w, now, live, told, follow, route, SETTLE), followWatch())

test('startup: the route is back before the link is live, the old pin arrives later: not chosen', () => {
  const w = run([
    [0, false, false, '', ROUTE],
    [1000, true, false, '', ROUTE],
    [3000, true, true, PIN, ROUTE],
  ])
  expect(w.chosenSince).toBe(false)
})

test('link drop: the pin arriving again after the link is back is not chosen', () => {
  const w = run([
    [0, true, true, PIN, ROUTE],
    [10_000, false, false, '', ROUTE],
    [12_000, true, false, '', ROUTE],
    [14_000, true, true, PIN, ROUTE],
  ])
  expect(w.chosenSince).toBe(false)
})

test('a pin chosen while the link is live and the follow state known counts', () => {
  const w = run([
    [0, true, true, '', ROUTE],
    [5000, true, true, PIN, ROUTE],
  ])
  expect(w.chosenSince).toBe(true)
})

test('a genuine first pin, with no follow section ever told, counts once the link has settled', () => {
  const before = run([
    [0, true, false, '', ROUTE],
    [10_000, true, false, '', ROUTE],
    [12_000, true, true, PIN, ROUTE],
  ])
  expect(before.chosenSince).toBe(false)
  const after = run([
    [0, true, false, '', ROUTE],
    [50_000, true, false, '', ROUTE],
    [60_000, true, true, PIN, ROUTE],
  ])
  expect(after.chosenSince).toBe(true)
})

test('a new addon route resets the choice', () => {
  const w = run([
    [0, true, true, '', ROUTE],
    [5000, true, true, PIN, ROUTE],
    [6000, true, true, PIN, 'Questmeister 1417:62.4:33.8'],
  ])
  expect(w.chosenSince).toBe(false)
})
