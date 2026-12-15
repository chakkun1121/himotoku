import { expect, test } from 'bun:test'
import { Viewport, inertia } from '../packages/core'

test('右端から左端まで移動し、リサイズしても進行率を維持', () => {
  const v = new Viewport(800, 400, 10)
  expect(v.x).toBe(-3200)
  v.move(1600)
  v.resize(400, 200)
  expect(v.progress).toBe(.5)
  v.move(2000)
  expect(v.x).toBe(0)
  expect(v.progress).toBe(1)
})
test('カーソル直下の絵を固定', () => {
  const v = new Viewport(800, 400, 10)
  const u = (300 - v.x) / v.w
  v.scale(2, 300, 100)
  expect((300 - v.x) / v.w).toBeCloseTo(u)
  expect(v.y).toBe(-100)
})
test('慣性移動量はフレームレートに依存しない', () => {
  const first = inertia(-2, 10)
  expect(first.distance + inertia(first.speed, 10).distance).toBeCloseTo(inertia(-2, 20).distance)
})
