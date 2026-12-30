import { expect, test } from 'vitest'
import { YARDS_PER_UNIT } from './geo'
import type { Route, Stop } from './route'
import { keepShown, planGoalOf, planStale, type LegLine } from './single-route'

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
const line = (pts: [number, number][]): LegLine => ({ continent: 1, points: pts.map(([x, y]) => ({ x: u(x), y: u(y) })) })
const walkToAuberdine = line([[0, 0], [0, 1500]])
const flyToNijels = line([[0, 1500], [200, 4000], [300, 6500]])
const walkOn = line([[300, 6500], [900, 9000]])
const trip = [walkToAuberdine, flyToNijels, walkOn]
const at = (x: number, y: number) => ({ continent: 1 as const, units: { x: u(x), y: u(y) } })

test('landed at Nijel\'s Point: the plan from before the flight is stale', () => {
  expect(planStale(trip, at(300, 6500), 40)).toBe(true)
})

test('still walking to Auberdine: the plan is current', () => {
  expect(planStale(trip, at(10, 700), 40)).toBe(false)
})

test('on the flight: a leg before is behind, so the plan is stale and planned again from here', () => {
  expect(planStale(trip, at(200, 4000), 40)).toBe(true)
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
