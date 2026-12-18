import { describe, it, expect } from 'vitest'
import { verseCounts } from '@src/verses'
import {
  passageRanges,
  findSections,
  sectionsPerChapter,
  booksInSections,
  parseQuery,
} from './referenceSearch'

const sections = [
  {
    title: 'The plot to kill Jesus',
    passages: [
      { gospel: 'matthew', reference: 'Matthew 26:1-5', verses: [] },
      { gospel: 'mark', reference: 'Mark 14:1-2', verses: [] },
      { gospel: 'luke', reference: '', verses: [] },
    ],
  },
  {
    title: 'The anointing at Bethany',
    passages: [
      { gospel: 'mark', verses: '14:3-9;16:1' }, // not loaded yet: raw CSV string
      { gospel: 'john', verses: '12:1-8' },
    ],
  },
  { title: 'Choosing the twelve', passages: [{ gospel: 'mark', reference: 'Mark 3:13-19' }] },
]

describe('referenceSearch', () => {
  it('reads ranges from a reference or from the raw verses string', () => {
    expect(passageRanges(sections[0].passages[1])).toEqual([{ chapter: 14, from: 1, to: 2 }])
    expect(passageRanges(sections[1].passages[0])).toEqual([
      { chapter: 14, from: 3, to: 9 },
      { chapter: 16, from: 1, to: 1 },
    ])
    expect(passageRanges(sections[0].passages[2])).toEqual([])
  })

  it('finds the sections that overlap a range', () => {
    const find = (q) => findSections(sections, { gospel: 'mark', ...q }).map((r) => r.index)
    expect(find({ chapter: 14 })).toEqual([0, 1])
    expect(find({ chapter: 14, from: 1 })).toEqual([0])
    expect(find({ chapter: 14, from: 2, to: 3 })).toEqual([0, 1])
    expect(find({ chapter: 14, from: 10, to: 20 })).toEqual([])
    expect(find({ chapter: 3, from: 13, to: 31 })).toEqual([2])
    expect(findSections(sections, { gospel: 'john', chapter: 12, from: 8 })[0]).toEqual({
      index: 1,
      title: 'The anointing at Bethany',
      verses: '12:1-8',
    })
  })

  it('counts sections per chapter and lists the books present', () => {
    expect([...sectionsPerChapter(sections, 'mark')]).toEqual([[14, 2], [16, 1], [3, 1]])
    expect(booksInSections(sections)).toEqual(['matthew', 'mark', 'luke', 'john'])
  })

  it('parses typed references in English and Portuguese', () => {
    expect(parseQuery('Marcos 3:13-31')).toEqual({ gospel: 'mark', chapter: 3, from: 13, to: 31 })
    expect(parseQuery('Mark 14:1')).toEqual({ gospel: 'mark', chapter: 14, from: 1, to: 1 })
    expect(parseQuery('João 3')).toEqual({ gospel: 'john', chapter: 3, from: null, to: null })
    expect(parseQuery('Romans 8:1')).toBeNull()
    expect(parseQuery('xyz')).toBeNull()
  })

  it('knows how many verses each chapter has', () => {
    expect(verseCounts(41)).toHaveLength(16)
    expect(verseCounts(41)[13]).toBe(72)
  })
})
