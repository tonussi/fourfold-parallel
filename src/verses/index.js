// Replaces the old `src/verses` git submodule (deprecated; its source was never in this repo).
// Same exports the app imports: parseReference, fetchVerses, BibleVersionEnum,
// BOOKS_PROTESTANT, LABELS.
import { bcv_parser } from 'bible-passage-reference-parser/esm/bcv_parser.js'
import * as en from 'bible-passage-reference-parser/esm/lang/en.js'
import * as pt from 'bible-passage-reference-parser/esm/lang/pt.js'
import api from '@src/services/api'
import socket, { registerJob, deregisterJob, connectSocket } from '@src/services/socket'

/** Translations served by bible-api (key = what the UI shows and sends as `publisher`). */
export const BibleVersionEnum = Object.freeze({
  OGNT: 'OGNT',
  BYZ: 'BYZ',
  EMTV: 'EMTV',
  WPNT: 'WPNT',
  ACF: 'ACF',
  ITARIVE: 'ITA',
  FREMRTN: 'FRE',
  ISV: 'ISV',
})

const OSIS_BOOKS = [
  'Gen', 'Exod', 'Lev', 'Num', 'Deut', 'Josh', 'Judg', 'Ruth', '1Sam', '2Sam', '1Kgs', '2Kgs',
  '1Chr', '2Chr', 'Ezra', 'Neh', 'Esth', 'Job', 'Ps', 'Prov', 'Eccl', 'Song', 'Isa', 'Jer',
  'Lam', 'Ezek', 'Dan', 'Hos', 'Joel', 'Amos', 'Obad', 'Jonah', 'Mic', 'Nah', 'Hab', 'Zeph',
  'Hag', 'Zech', 'Mal', 'Matt', 'Mark', 'Luke', 'John', 'Acts', 'Rom', '1Cor', '2Cor', 'Gal',
  'Eph', 'Phil', 'Col', '1Thess', '2Thess', '1Tim', '2Tim', 'Titus', 'Phlm', 'Heb', 'Jas',
  '1Pet', '2Pet', '1John', '2John', '3John', 'Jude', 'Rev',
]

const BOOK_NAMES = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth',
  '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Solomon',
  'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah',
  'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians',
  '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians',
  '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation',
]

/** Book number (1-66, Protestant canon) -> English name. */
export const BOOKS_PROTESTANT = Object.freeze(
  Object.fromEntries(BOOK_NAMES.map((name, i) => [i + 1, name]))
)

/** English book name -> book number. */
export const LABELS = Object.freeze(
  Object.fromEntries(BOOK_NAMES.map((name, i) => [name, i + 1]))
)

const parsers = [en, pt].map((lang) => {
  const parser = new bcv_parser(lang)
  parser.set_options({ consecutive_combination_strategy: 'separate', sequence_combination_strategy: 'separate' })
  return parser
})

const toPoint = (osisPoint) => {
  const [book, chapter, verse] = osisPoint.split('.')
  return { book: OSIS_BOOKS.indexOf(book) + 1, chapter: Number(chapter) || 1, verse: verse ? Number(verse) : null }
}

const segment = (book, chapter, from, to) => ({
  book,
  bookName: BOOKS_PROTESTANT[book],
  chapter,
  from: from ?? 1,
  to: to ?? undefined, // undefined = to the end of the chapter (bible-api fills it in)
})

/**
 * Parses a reference ("Matthew 5:3-12;6:1-4", "Mateus 2:1-12") into single-chapter
 * segments: [{ book, bookName, chapter, from, to }]. Returns null when nothing parses.
 */
export function parseReference(reference) {
  if (!reference || typeof reference !== 'string') return null

  for (const parser of parsers) {
    const osis = parser.parse(reference).osis()
    if (!osis) continue

    const segments = []
    for (const range of osis.split(',')) {
      const [startOsis, endOsis = startOsis] = range.split('-')
      const start = toPoint(startOsis)
      const end = toPoint(endOsis)
      if (start.book < 1 || end.book !== start.book) continue

      for (let chapter = start.chapter; chapter <= end.chapter; chapter++) {
        const from = chapter === start.chapter ? start.verse : 1
        const to = chapter === end.chapter ? end.verse : null
        segments.push(segment(start.book, chapter, from, to))
      }
    }
    if (segments.length > 0) return segments
  }
  return null
}

const JOB_TIMEOUT_MS = 60_000
const CONNECT_TIMEOUT_MS = 10_000

/**
 * Results are broadcast only to connected sockets, so a job queued while the socket is
 * still (re)connecting — e.g. right after login — would finish unseen. Connect first.
 */
function ensureSocketConnected() {
  if (socket.connected) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('connect', onConnect)
      reject(new Error('Could not connect to bible-api'))
    }, CONNECT_TIMEOUT_MS)
    function onConnect() {
      clearTimeout(timer)
      resolve()
    }
    socket.once('connect', onConnect)
    connectSocket()
  })
}

let holdSeq = 0

/** Waits for bible-api to push the result of a queued job over the socket. */
async function waitForJob(queue) {
  // socket.js disconnects as soon as it has no active job ids, which would drop the results
  // of parallel requests still waiting for their id. Hold it open for this whole request.
  const hold = `verses-request-${++holdSeq}`
  registerJob(hold)
  try {
    await ensureSocketConnected()
    return await receiveJobResult(queue)
  } finally {
    deregisterJob(hold)
  }
}

function receiveJobResult(queue) {
  return new Promise((resolve, reject) => {
    let jobId = null
    const early = new Map()
    let timer = null

    const cleanup = () => {
      clearTimeout(timer)
      socket.off('process-completed', onCompleted)
      socket.off('process-failed', onFailed)
      socket.off('disconnect', onDisconnect)
      if (jobId) deregisterJob(jobId)
    }
    const settle = (payload) => {
      cleanup()
      if (payload.error) reject(new Error(typeof payload.error === 'string' ? payload.error : 'Job failed'))
      else if (payload.result?.error) reject(new Error([payload.result.error, ...(payload.result.details || [])].join(': ')))
      else resolve(payload.result)
    }
    function onCompleted(payload) {
      if (jobId === null) return early.set(String(payload.jobId), payload)
      if (String(payload.jobId) === jobId) settle(payload)
    }
    function onFailed(payload) {
      const failed = { ...payload, error: payload.error || 'Job failed' }
      if (jobId === null) return early.set(String(payload.jobId), failed)
      if (String(payload.jobId) === jobId) settle(failed)
    }

    // A result pushed while the socket is down never arrives. Fail now so the caller can
    // retry, instead of waiting for the timeout.
    function onDisconnect() {
      cleanup()
      reject(new Error('Connection to bible-api was lost while waiting for verses'))
    }
    socket.on('disconnect', onDisconnect)

    // Listen before queueing: the job can finish before the HTTP response arrives.
    socket.on('process-completed', onCompleted)
    socket.on('process-failed', onFailed)

    queue()
      .then(({ data }) => {
        if (!data?.jobId) throw new Error(data?.error || 'bible-api did not return a job id')
        jobId = String(data.jobId)
        registerJob(jobId)
        if (early.has(jobId)) return settle(early.get(jobId))
        timer = setTimeout(() => {
          cleanup()
          reject(new Error(`Timed out waiting for verses (job ${jobId})`))
        }, JOB_TIMEOUT_MS)
      })
      .catch((err) => {
        cleanup()
        reject(err)
      })
  })
}

/**
 * Fetches verses from bible-api. `reference` is a reference string or a list of segments
 * ({ book, chapter, from, to }). Resolves to { [versionLabel]: [{ book, chapter, verse, scripture }] }.
 */
export async function fetchVerses(reference, version) {
  const parsed = typeof reference === 'string' ? parseReference(reference) : reference
  if (!parsed || parsed.length === 0) throw new Error(`Could not parse reference: ${reference}`)

  const segments = parsed.map(({ book, chapter, from, to, publisher }) => ({
    book,
    chapter,
    from,
    to,
    publisher: publisher || version,
  }))
  return waitForJob(() => api.post('/api/process', { segments }))
}

const versification = parsers[0].translation_info('default').chapters

/** Verses in each chapter of a book (by number, 1-66): verseCounts(41) -> [45, 28, ...]. */
export function verseCounts(book) {
  return versification[OSIS_BOOKS[book - 1]] || []
}
