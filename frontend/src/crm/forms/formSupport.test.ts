import { describe, expect, it } from 'vitest'
import { WEBSITE_MESSAGE, websiteProblem } from './formSupport'

// The same cases as the server's website check (backend/accountable/crm/schemas.py), so the
// form never refuses what the server would save, or sends what it would refuse.
describe('websiteProblem', () => {
  it.each([
    '',
    '   ',
    'example.com',
    'www.example.com/path?q=1',
    'http://example.com',
    'HTTPS://Example.com',
    'example.com:8080',
    'localhost:3000/app',
  ])('accepts %j', (value) => {
    expect(websiteProblem(value)).toBeNull()
  })
  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'data:text/html,hi',
    'ftp://example.com',
    'mailto:a@example.com',
    'http:example.com',
    'exa mple.com',
    'https://',
  ])('refuses %j', (value) => {
    expect(websiteProblem(value)).toBe(WEBSITE_MESSAGE)
  })
})
