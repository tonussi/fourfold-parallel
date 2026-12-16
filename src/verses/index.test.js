import { parseReference, BOOKS_PROTESTANT, LABELS } from './index'

describe('parseReference', () => {
  it('splits a multi-range gospel reference into segments', () => {
    expect(parseReference('Matthew 5:3-12;6:1-4')).toEqual([
      { book: 40, bookName: 'Matthew', chapter: 5, from: 3, to: 12 },
      { book: 40, bookName: 'Matthew', chapter: 6, from: 1, to: 4 },
    ])
  })

  it('splits a cross-chapter range per chapter', () => {
    expect(parseReference('Luke 1:78-2:2')).toEqual([
      { book: 42, bookName: 'Luke', chapter: 1, from: 78, to: undefined },
      { book: 42, bookName: 'Luke', chapter: 2, from: 1, to: 2 },
    ])
  })

  it('handles a whole chapter and Portuguese names', () => {
    expect(parseReference('John 3')).toEqual([
      { book: 43, bookName: 'John', chapter: 3, from: 1, to: undefined },
    ])
    expect(parseReference('Mateus 2:1-12')).toEqual([
      { book: 40, bookName: 'Matthew', chapter: 2, from: 1, to: 12 },
    ])
  })

  it('returns null for text that is not a reference', () => {
    expect(parseReference('hello world')).toBeNull()
    expect(parseReference('')).toBeNull()
  })
})

describe('book tables', () => {
  it('maps names and numbers both ways', () => {
    expect(LABELS.Mark).toBe(41)
    expect(BOOKS_PROTESTANT[41]).toBe('Mark')
  })
})
