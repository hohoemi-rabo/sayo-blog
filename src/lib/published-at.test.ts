import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolvePublishedAt } from './published-at.ts'

const now = new Date('2026-12-21T03:00:00.000Z')
const old = '2026-05-01T00:00:00+00:00'

test('publishing with an empty date uses the current time', () => {
  assert.equal(resolvePublishedAt({ isPublished: true, publishedAt: null, now }), now.toISOString())
  for (const current of [
    { is_published: false, published_at: null },
    { is_published: false, published_at: old },
    { is_published: true, published_at: null },
  ]) {
    assert.equal(
      resolvePublishedAt({ isPublished: true, publishedAt: null, current, now }),
      now.toISOString()
    )
  }
})

test('a date entered on the screen always wins', () => {
  assert.equal(resolvePublishedAt({ isPublished: true, publishedAt: old, now }), old)
  assert.equal(resolvePublishedAt({ isPublished: false, publishedAt: old, now }), old)
})

test('drafts stay without a date', () => {
  assert.equal(resolvePublishedAt({ isPublished: false, publishedAt: null, now }), null)
})

test('clearing the date of a published article keeps the original date', () => {
  const current = { is_published: true, published_at: old }
  assert.equal(resolvePublishedAt({ isPublished: true, publishedAt: null, current, now }), old)
})
