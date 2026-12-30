import { expect, test } from 'vitest'
import { addonRoutesFrom, type Asked } from './addon-route'
import type { GameMap } from './maps'
import { noRoute, routeFrom, routeNews, unsent, type Route } from './route'
import { hearAddonChanges, mayClearStale, REPLACE_WITHIN, settled, staleRoute } from './route-sync'

const zone = { id: 1443, name: 'Desolace', parent: 0, level: 'zone', continent: 1, rect: { minX: 0, maxX: 1000, minY: 0, maxY: 1000 }, area: 12 } as GameMap
const maps = [zone]
const a = { map: 1443, x: 68.5, y: 8.9, title: 'Strange Alliance' }
const b = { map: 1443, x: 66.5, y: 37.5, title: 'Bodyguard for Hire' }
const c = { map: 1443, x: 70.2, y: 47, title: 'Crystal in the Mountains' }

function game() {
  let route = noRoute(), done: Asked = {}, n = 100
  const play = (row: object, now = 1000, id = 'Questmeister'): Route => {
    const next = hearAddonChanges(route, done, addonRoutesFrom({ all: [{ id, n: ++n, ...row }] }), maps, [], now)
    // Every screen reads what the app keeps.
    route = routeFrom(JSON.stringify(next.route))
    done = next.done
    return route
  }
  return {
    play,
    get route() { return route },
    set route(to: Route) { route = to },
    send() { route = { ...settled(route), sent: true, t: 50 } }
  }
}

test('a route the player sent is replaced in the game by the route its addon sets next', () => {
  const g = game()
  expect(g.play({ stops: [a], least: 1 }).resend).toBeUndefined()
  g.send()
  const to = g.play({ stops: [b, c], next: 2 })
  expect(to).toMatchObject({ owner: 'Questmeister', sent: false, resend: true, next: 1 })
  expect(routeNews(to, maps, 60)).toMatchObject({ t: 60, at: 2, stops: [{ name: b.title }, { name: c.title }] })
  expect(g.play({ stops: [c], least: 1 }).resend, 'another replacement before the first was written').toBe(true)
})

test('routes the player never sent, cleared, or replaced with a point stay out of the game', () => {
  const never = game()
  never.play({ stops: [a], least: 1 })
  expect(never.play({ stops: [b], least: 1 }).resend).toBeUndefined()

  const cleared = game()
  cleared.play({ stops: [a], least: 1 })
  cleared.send()
  cleared.route = noRoute()
  expect(cleared.play({ stops: [b], least: 1 }).resend).toBeUndefined()

  const pin = game()
  pin.play({ stops: [a], least: 1 })
  pin.send()
  pin.route = routeFrom(JSON.stringify(unsent(pin.route)))
  expect(pin.play({ stops: [b], least: 1 }).resend).toBeUndefined()

  const waiting = game()
  waiting.play({ stops: [a], least: 1 })
  waiting.send()
  waiting.play({ stops: [b], least: 1 })
  expect(unsent(waiting.route).resend, 'a point sent while the replacement waits cancels it').toBeUndefined()

  const own: Route = { ...never.route, owner: undefined }
  delete own.owner
  never.route = { ...own, sent: true, t: 70 }
  expect(never.play({ stops: [c], least: 1 })).toEqual(never.route)
})

test('an addon clearing its route clears the game, and a route sent at once after it replaces the old one', () => {
  const g = game()
  g.play({ stops: [a], least: 1 })
  g.send()
  const cleared = g.play({ none: true }, 1000)
  expect(cleared).toEqual({ stops: [], next: 0, sent: false, cleared: { owner: 'Questmeister', at: 1000 } })
  expect(staleRoute(cleared, 50), 'waits for a possible replacement').toBe(false)
  expect(g.play({ stops: [a], least: 1 }, 2000).resend).toBe(true)

  const alone = game()
  alone.play({ stops: [a], least: 1 })
  alone.send()
  alone.play({ none: true }, 1000)
  expect(alone.play({ stops: [b], least: 1 }, 1000 + REPLACE_WITHIN + 1).resend).toBeUndefined()
  expect(staleRoute(noRoute(), 50)).toBe(true)

  const expired = game()
  expired.play({ stops: [a], least: 1 })
  expired.send()
  expired.route = settled(expired.play({ none: true }, 1000))
  expect(expired.route).toEqual(noRoute())
  expect(expired.play({ stops: [b], least: 1 }, 1500).resend).toBeUndefined()

  const other = game()
  other.play({ stops: [a], least: 1 })
  other.send()
  other.play({ none: true }, 1000)
  expect(other.play({ stops: [b], least: 1 }, 1500, 'Other').resend).toBeUndefined()
})

test('steps on the same route keep it in the game, and a step back sends it again', () => {
  const g = game()
  g.play({ stops: [a, b, c], next: 1 })
  g.send()
  expect(g.play({ stops: [a, b, c], set: 101, next: 2 })).toMatchObject({ sent: true, t: 50, next: 1 })
  expect(g.play({ stops: [a, b, c], set: 101, next: 1 })).toMatchObject({ sent: false, resend: true, next: 0 })
})

test('a route in the game that is not the app route is taken away, without touching a newer send', () => {
  const g = game()
  const unsentRoute = g.play({ stops: [b], least: 1 })
  g.send()
  const sent = g.route
  expect(staleRoute(null, 50), 'startup: nothing known').toBe(false)
  expect(staleRoute(sent, 50)).toBe(false)
  expect(staleRoute(sent, null)).toBe(false)
  expect(staleRoute(unsentRoute, 50)).toBe(true)
  expect(staleRoute(sent, 40)).toBe(true)
  expect(mayClearStale(unsentRoute, 50, { t: 50 })).toBe(true)
  expect(mayClearStale(noRoute(), 50, { t: 50 })).toBe(true)
  expect(mayClearStale(sent, 40, { t: 50 }), 'the app route is on its way').toBe(false)
  expect(mayClearStale(noRoute(), 50, undefined), 'already taken away').toBe(false)
  expect(mayClearStale({ ...unsentRoute, resend: true }, 50, { t: 50 })).toBe(false)
  expect(mayClearStale(null, 50, { t: 50 })).toBe(false)
  expect(staleRoute({ ...unsentRoute, loop: true, again: true }, 50), 'a gathering loop starts over by itself').toBe(false)
})
