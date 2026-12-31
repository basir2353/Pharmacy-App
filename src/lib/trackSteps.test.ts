import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildTrackingSteps,
  isPositiveRiderAssignmentLabel,
} from './trackSteps.js'

test('waiting/declined assignment labels are not positive', () => {
  assert.equal(isPositiveRiderAssignmentLabel('Waiting for rider assignment'), false)
  assert.equal(isPositiveRiderAssignmentLabel('Rider declined assignment'), false)
  assert.equal(isPositiveRiderAssignmentLabel('Rider assigned'), true)
  assert.equal(isPositiveRiderAssignmentLabel('Rider reassigned'), true)
})

test('delivered status completes the Delivered step', () => {
  const steps = buildTrackingSteps('delivered', 'assigned', [
    { label: 'Rider assigned', at: '2026-12-01T10:00:00.000Z' },
    { label: 'Picked up medicine from pharmacy', at: '2026-12-01T10:20:00.000Z' },
    { label: 'Delivered to customer', at: '2026-12-01T10:40:00.000Z' },
  ], '2026-12-01T09:00:00.000Z', '2026-12-01T10:40:00.000Z')
  assert.equal(steps.find((s) => s.id === 'delivered')?.completed, true)
  assert.equal(steps.find((s) => s.id === 'on_way')?.completed, true)
  assert.ok(steps.find((s) => s.id === 'on_way')?.timeLabel)
})

test('waiting activity does not mark rider assigned when API says unassigned', () => {
  const steps = buildTrackingSteps('placed', 'unassigned', [
    { label: 'Waiting for rider assignment', at: '2026-12-01T09:01:00.000Z' },
  ], '2026-12-01T09:00:00.000Z', null)
  assert.equal(steps.find((s) => s.id === 'assigned')?.completed, false)
  assert.equal(steps.find((s) => s.id === 'confirmed')?.completed, false)
  assert.match(steps.find((s) => s.id === 'assigned')?.title || '', /Waiting/)
})

test('assigned placed order does not auto-complete confirmed', () => {
  const steps = buildTrackingSteps('placed', 'assigned', [
    { label: 'Rider assigned', at: '2026-12-01T09:05:00.000Z' },
  ], '2026-12-01T09:00:00.000Z', null)
  assert.equal(steps.find((s) => s.id === 'assigned')?.completed, true)
  assert.equal(steps.find((s) => s.id === 'confirmed')?.completed, false)
})

test('pickup placed order uses store-collection steps, never rider or delivery steps', () => {
  const steps = buildTrackingSteps(
    'placed',
    'unassigned',
    [{ label: 'Order placed', at: '2026-12-30T05:35:14.198Z' }],
    '2026-12-30T05:35:14.198Z',
    null,
    'pickup',
  )
  assert.deepEqual(steps.map((s) => s.id), ['confirmed', 'packed', 'ready', 'collected'])
  assert.deepEqual(steps.map((s) => s.title), [
    'Order confirmed',
    'Preparing for pickup',
    'Ready for pickup',
    'Collected',
  ])
  assert.equal(steps[0]?.completed, true)
  assert.equal(steps[1]?.completed, false)
  assert.equal(steps[2]?.completed, false)
  assert.equal(steps[3]?.completed, false)
  assert.ok(steps[0]?.timeLabel)
  assert.equal(steps.some((s) => /rider|on the way|delivered/i.test(s.title)), false)
})

test('pickup status and admin status activities advance collection steps', () => {
  const ready = buildTrackingSteps(
    'ready_for_pickup',
    'unassigned',
    [
      { label: 'Order placed', at: '2026-12-30T05:35:14.198Z' },
      { label: 'Status: preparing', at: '2026-12-30T05:40:00.000Z' },
      { label: 'Status: ready for pickup', at: '2026-12-30T05:50:00.000Z' },
    ],
    '2026-12-30T05:35:14.198Z',
    null,
    'pickup',
  )
  assert.deepEqual(ready.map((s) => s.completed), [true, true, true, false])
  assert.ok(ready[1]?.timeLabel)
  assert.ok(ready[2]?.timeLabel)

  const collected = buildTrackingSteps(
    'collected',
    'unassigned',
    [
      { label: 'Order placed', at: '2026-12-30T05:35:14.198Z' },
      { label: 'Status: collected', at: '2026-12-30T06:10:00.000Z' },
    ],
    '2026-12-30T05:35:14.198Z',
    null,
    'pickup',
  )
  assert.deepEqual(collected.map((s) => s.completed), [true, true, true, true])
  assert.ok(collected[3]?.timeLabel)
})

test('pickup cancelled order shows placed and cancelled steps', () => {
  const steps = buildTrackingSteps(
    'cancelled',
    'unassigned',
    [{ label: 'Status: cancelled', at: '2026-12-30T06:00:00.000Z' }],
    '2026-12-30T05:35:14.198Z',
    null,
    'pickup',
  )
  assert.deepEqual(steps.map((s) => s.id), ['placed', 'cancelled'])
  assert.equal(steps.every((s) => s.completed), true)
})

test('standard delivery order keeps rider delivery steps', () => {
  const steps = buildTrackingSteps(
    'placed',
    'unassigned',
    [{ label: 'Order placed', at: '2026-12-01T09:00:00.000Z' }],
    '2026-12-01T09:00:00.000Z',
    null,
    'standard',
  )
  assert.deepEqual(steps.map((s) => s.id), [
    'placed',
    'confirmed',
    'assigned',
    'picked',
    'on_way',
    'delivered',
  ])
})
