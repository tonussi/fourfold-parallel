// Finds the parallel sections that contain a given passage (e.g. Mark 14:1-7).
import { parseReference, LABELS, BOOKS_PROTESTANT } from '@src/verses'
import { GOSPELS, capitalize } from '@src/utils/bibleHelpers'

const RANGE = /^(\d+):(\d+)(?:-(\d+))?$/

/** Ranges of a section passage: [{ chapter, from, to }]. Reads `reference` or the raw `verses` string. */
export function passageRanges(passage) {
  const source = passage?.reference
    ? passage.reference.replace(/^\D*/, '') // drop the book name
    : typeof passage?.verses === 'string'
      ? passage.verses
      : ''
  const ranges = []
  for (const part of source.split(/[;\n]+/)) {
    const match = part.trim().match(RANGE)
    if (!match) continue
    const from = Number(match[2])
    ranges.push({ chapter: Number(match[1]), from, to: match[3] ? Number(match[3]) : from })
  }
  return ranges
}

const formatRanges = (ranges) =>
  ranges.map((r) => (r.from === r.to ? `${r.chapter}:${r.from}` : `${r.chapter}:${r.from}-${r.to}`)).join('; ')

/** Books (gospel keys) present in the sections, in reading order. */
export function booksInSections(sections) {
  const present = new Set()
  for (const section of sections || []) {
    for (const passage of section.passages || []) present.add(passage.gospel)
  }
  const known = GOSPELS.filter((g) => present.has(g))
  return known.length > 0 ? known : GOSPELS
}

export const bookNumber = (gospel) => LABELS[capitalize(gospel)]

/** How many sections touch each chapter of a book: Map(chapter -> count). */
export function sectionsPerChapter(sections, gospel) {
  const counts = new Map()
  for (const section of sections || []) {
    const passage = section.passages?.find((p) => p.gospel === gospel)
    const chapters = new Set(passageRanges(passage).map((r) => r.chapter))
    for (const chapter of chapters) counts.set(chapter, (counts.get(chapter) || 0) + 1)
  }
  return counts
}

/**
 * Sections whose passage for `gospel` overlaps chapter:from-to.
 * Without `from` the whole chapter matches; without `to` only the verse `from`.
 * Returns [{ index, title, verses }] in section order.
 */
export function findSections(sections, { gospel, chapter, from, to }) {
  if (!gospel || !chapter) return []
  const start = from ?? 1
  const end = from == null ? Infinity : (to ?? from)
  const found = []
  ;(sections || []).forEach((section, index) => {
    const passage = section.passages?.find((p) => p.gospel === gospel)
    const ranges = passageRanges(passage)
    if (ranges.some((r) => r.chapter === chapter && r.from <= end && r.to >= start)) {
      found.push({ index, title: section.title, verses: formatRanges(ranges) })
    }
  })
  return found
}

/** Reads a typed reference ("Marcos 14:1-7", "Mark 14") into { gospel, chapter, from, to }, or null. */
export function parseQuery(text) {
  const first = parseReference(text)?.[0]
  if (!first) return null
  const gospel = BOOKS_PROTESTANT[first.book]?.toLowerCase()
  if (!GOSPELS.includes(gospel)) return null
  const wholeChapter = first.to === undefined && first.from === 1
  return {
    gospel,
    chapter: first.chapter,
    from: wholeChapter ? null : first.from,
    to: wholeChapter ? null : (first.to ?? null),
  }
}
