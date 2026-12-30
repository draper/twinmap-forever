import { expect, test } from 'vitest'
import { activeGoalOf, hideGuideLine, journeyDrawnOn, planGoalOf, routeMarkOf, watchChosenPin } from './single-route'
import { noRoute, type Route } from './route'

const stop = { name: 'Bodyguard for Hire', continent: 1 as const, at: { x: 10, y: 10 }, pin: { m: 1443, x: 20, y: 20 } }
const point = { m: 1443, x: 40, y: 40, name: 'Pin' }
const stopGoal = { pin: 'stop', continent: 1 as const, at: stop.at }
const pinGoal = { pin: 'pin', continent: 1 as const, at: { x: 20, y: 20 } }
const addon: Route = { stops: [stop], next: 0, sent: false, owner: 'Questmeister' }

test('a point the player sends is the goal at once over an unsent addon route', () => {
  expect(planGoalOf(addon, stopGoal, null, false)).toBe(stopGoal)
  expect(planGoalOf(addon, stopGoal, null, false, pinGoal)).toBe(pinGoal)
  expect(planGoalOf(addon, stopGoal, pinGoal, false, pinGoal), 'the same point was followed already').toBe(pinGoal)
  expect(planGoalOf({ ...addon, sent: true, t: 1 }, stopGoal, pinGoal, false, pinGoal)).toBe(stopGoal)
  expect(planGoalOf(noRoute(), null, null, false, pinGoal)).toBe(pinGoal)
})

test('the sent point ends when the game lets it go, another point is followed, or another route comes', () => {
  const chosen = { pin: point, route: routeMarkOf(addon), seen: false }
  expect(watchChosenPin(chosen, addon, true, false), 'the game has not answered yet').toBe(chosen)
  const seen = watchChosenPin(chosen, addon, true, true)!
  expect(seen.seen).toBe(true)
  expect(watchChosenPin(seen, addon, false, false), 'link lost').toBe(seen)
  expect(watchChosenPin(seen, addon, true, false)).toBeNull()
  expect(watchChosenPin(seen, { ...addon, sent: true, t: 2 }, true, true)).toBeNull()
  expect(watchChosenPin(chosen, { ...addon, stops: [{ ...stop, pin: { m: 1443, x: 1, y: 1 } }] }, true, false)).toBeNull()
})

test('the blue guide line gives way only to an active route, and stays to the same goal while no journey is drawn', () => {
  const sent = { ...addon, sent: true, t: 1 }
  expect(activeGoalOf(addon, null)).toBeNull()
  expect(activeGoalOf(sent, pinGoal)).toBe(stop)
  expect(activeGoalOf({ ...sent, next: 1 }, null)).toBeNull()
  expect(activeGoalOf(addon, pinGoal)).toBe(pinGoal)

  expect(hideGuideLine(null, pinGoal, false)).toBe(false)
  expect(hideGuideLine(stop, pinGoal, false)).toBe(true)
  expect(hideGuideLine(stop, pinGoal, true)).toBe(true)
  expect(hideGuideLine(stop, stop, false)).toBe(false)
  expect(hideGuideLine(stop, stop, true)).toBe(true)
})

test('a journey counts as drawn only when one of its lines is on the continent shown', () => {
  const p = (continent: 0 | 1, x: number) => ({ continent, at: { x, y: 0 } })
  const colours = { flight: '#33ff59' }
  const none = () => 0
  expect(journeyDrawnOn(1, 1, null, null, null, none, colours)).toBe(false)
  expect(journeyDrawnOn(1, 1, stop, [], null, none, colours)).toBe(false)
  expect(journeyDrawnOn(1, 1, stop, [{ mode: 'portal', points: [p(1, 0), p(1, 1)] }], null, none, colours)).toBe(false)
  expect(journeyDrawnOn(1, 1, stop, [{ mode: 'flight', points: [p(1, 0), p(0, 1)] }], null, none, colours)).toBe(false)
  expect(journeyDrawnOn(1, 1, stop, [{ mode: 'flight', points: [p(1, 0), p(1, 1)] }], null, none, colours)).toBe(true)
  expect(journeyDrawnOn(1, 1, stop, null, { continent: 1, points: [] }, () => 2, colours)).toBe(true)
  expect(journeyDrawnOn(0, 1, stop, null, { continent: 1, points: [] }, () => 2, colours)).toBe(false)
})
