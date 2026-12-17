import { describe, expect, it } from 'vitest'
import { activityDeleteText, contactDeleteText, dealDeleteText, organizationDeleteText } from './deleteText'

describe('the R8.1 sentences', () => {
  it('organization', () => {
    expect(organizationDeleteText('Northwind Ltd', { contacts: 4, deals: 3 })).toEqual({
      title: 'Delete Northwind Ltd?',
      lines: ['Its 4 contacts and 3 deals will stay, with no organization.', "This can't be undone."],
      button: 'Delete Northwind Ltd',
    })
    expect(organizationDeleteText('Acme', { contacts: 1, deals: 0 }).lines[0]).toBe(
      'Its 1 contact will stay, with no organization.',
    )
    expect(organizationDeleteText('Acme', { contacts: 0, deals: 1 }).lines[0]).toBe(
      'Its 1 deal will stay, with no organization.',
    )
    expect(organizationDeleteText('Acme', { contacts: 0, deals: 0 }).lines).toEqual(["This can't be undone."])
  })

  it('contact, by name rather than pronouns', () => {
    expect(contactDeleteText('Ana Ruiz', { deals: 2, activities: 6 }).lines).toEqual([
      "Ana Ruiz's 2 deals will stay, with no main contact.",
      "Ana Ruiz's 6 activities will be deleted.",
      "This can't be undone.",
    ])
    expect(contactDeleteText('Sam Carter', { deals: 1, activities: 1 }).lines).toEqual([
      "Sam Carter's 1 deal will stay, with no main contact.",
      "Sam Carter's 1 activity will be deleted.",
      "This can't be undone.",
    ])
    const text = contactDeleteText('Ana Ruiz', { deals: 2, activities: 6 }).lines.join(' ')
    expect(text).not.toMatch(/\b(her|his|their|they|she|he)\b/i)
  })

  it('deal, with the extra line for a won deal', () => {
    expect(dealDeleteText('Website rebuild', { timeline_entries: 9, won: false, value: 10000 }).lines).toEqual([
      'Its 9 timeline entries will be deleted.',
      "This can't be undone.",
    ])
    expect(dealDeleteText('Support plan', { timeline_entries: 1, won: true, value: 8000 }).lines).toEqual([
      'Its 1 timeline entry will be deleted.',
      "It was won, so its $8,000 will leave the dashboard's revenue.",
      "This can't be undone.",
    ])
  })

  it('activity, named by its description', () => {
    const text = activityDeleteText('Call with Priya')
    expect(text.title).toBe('Delete “Call with Priya”?')
    expect(text.lines[0]).toBe('It will be removed from every timeline and from the dashboard.')
  })
})
