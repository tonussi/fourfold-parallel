import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Search, X } from 'lucide-react'
import { verseCounts } from '@src/verses'
import {
  bookNumber,
  booksInSections,
  findSections,
  parseQuery,
  sectionsPerChapter,
} from '@src/utils/referenceSearch'

const EMPTY = { gospel: null, chapter: null, from: null, to: null }

const tile =
  'flex items-center justify-center rounded-xl border text-sm font-bold transition-all active:scale-95 ' +
  'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 ' +
  'dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500 dark:hover:bg-indigo-900/30 dark:hover:text-indigo-200'
const tileActive =
  'flex items-center justify-center rounded-xl border text-sm font-bold transition-all active:scale-95 ' +
  'border-indigo-600 bg-indigo-600 text-white'

/**
 * Finds a parallel section by passage: pick a book, a chapter and a verse range
 * (or type "Mark 14:1-7") and jump to one of the sections that contain it.
 */
export default function VersePicker({ sections, onSelect, onClose }) {
  const { t } = useTranslation()
  const [selection, setSelection] = useState(EMPTY)
  const [text, setText] = useState('')
  const inputRef = useRef(null)

  const books = useMemo(() => booksInSections(sections), [sections])
  const bookLabel = (gospel) => t(`common.${gospel}`, { defaultValue: gospel })

  const format = ({ gospel, chapter, from, to }) => {
    if (!gospel) return ''
    let ref = bookLabel(gospel)
    if (chapter) ref += ` ${chapter}`
    if (chapter && from) ref += `:${from}`
    if (chapter && from && to && to !== from) ref += `-${to}`
    return ref
  }

  const choose = (next) => {
    setSelection(next)
    setText(format(next))
  }

  const handleType = (value) => {
    setText(value)
    const parsed = parseQuery(value)
    if (parsed && books.includes(parsed.gospel)) setSelection(parsed)
    else if (!value.trim()) setSelection(EMPTY)
  }

  const { gospel, chapter, from, to } = selection
  const counts = useMemo(() => (gospel ? verseCounts(bookNumber(gospel)) : []), [gospel])
  const perChapter = useMemo(
    () => (gospel ? sectionsPerChapter(sections, gospel) : new Map()),
    [sections, gospel]
  )
  const results = useMemo(() => findSections(sections, selection), [sections, selection])
  const verseTotal = chapter ? counts[chapter - 1] || 0 : 0
  const verses = Array.from({ length: verseTotal }, (_, i) => i + 1)

  useEffect(() => {
    if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus()
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const go = (result) => {
    onSelect(result.index, gospel)
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="verse-picker-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/55 p-3 backdrop-blur-sm sm:items-center sm:p-6"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl shadow-slate-950/20 dark:border-slate-700 dark:bg-slate-900">
        {/* Header: typed reference */}
        <div className="border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <h3 id="verse-picker-title" className="sr-only">
              {t('verse_search.title')}
            </h3>
            <form
              className="relative min-w-0 flex-1"
              onSubmit={(event) => {
                event.preventDefault()
                if (results[0]) go(results[0])
              }}
            >
              <Search
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                ref={inputRef}
                value={text}
                onChange={(event) => handleType(event.target.value)}
                placeholder={t('verse_search.placeholder')}
                aria-label={t('verse_search.title')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-base font-semibold text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </form>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          {/* Steps: book > chapter > verses */}
          <div className="mt-3 flex flex-wrap items-center gap-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => choose(EMPTY)}
              className={`rounded-lg px-2.5 py-1 ${gospel ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300' : 'bg-indigo-600 text-white'}`}
            >
              {gospel ? bookLabel(gospel) : t('verse_search.book')}
            </button>
            <ChevronRight size={14} className="text-slate-400" aria-hidden="true" />
            <button
              type="button"
              disabled={!gospel}
              onClick={() => choose({ ...EMPTY, gospel })}
              className={`rounded-lg px-2.5 py-1 disabled:opacity-40 ${
                chapter
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300'
                  : gospel
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
              }`}
            >
              {chapter ? `${t('verse_search.chapter')} ${chapter}` : t('verse_search.chapter')}
            </button>
            <ChevronRight size={14} className="text-slate-400" aria-hidden="true" />
            <span
              className={`rounded-lg px-2.5 py-1 ${
                chapter ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500 opacity-40 dark:bg-slate-800'
              }`}
            >
              {from ? (to && to !== from ? `${from}-${to}` : `${from}`) : t('verse_search.verses')}
            </span>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Picker */}
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {!gospel && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="book-grid">
                {books.map((book) => (
                  <button
                    key={book}
                    type="button"
                    onClick={() => choose({ ...EMPTY, gospel: book })}
                    className={`${tile} aspect-square flex-col gap-1 text-base`}
                  >
                    {bookLabel(book)}
                    <span className="text-[11px] font-medium text-slate-400">
                      {t('verse_search.chapters_count', { count: verseCounts(bookNumber(book)).length })}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {gospel && !chapter && (
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-7" data-testid="chapter-grid">
                {counts.map((_, i) => {
                  const number = i + 1
                  const sectionCount = perChapter.get(number) || 0
                  return (
                    <button
                      key={number}
                      type="button"
                      onClick={() => choose({ ...EMPTY, gospel, chapter: number })}
                      title={t('verse_search.sections_count', { count: sectionCount })}
                      className={`${tile} aspect-square ${sectionCount === 0 ? 'opacity-40' : ''}`}
                    >
                      {number}
                    </button>
                  )
                })}
              </div>
            )}

            {gospel && chapter && (
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    key: 'from',
                    label: t('verse_search.from'),
                    active: from,
                    disabled: () => false,
                    pick: (v) => choose({ gospel, chapter, from: v, to: to && to >= v ? to : null }),
                  },
                  {
                    key: 'to',
                    label: t('verse_search.to'),
                    active: to ?? from,
                    disabled: (v) => !from || v < from,
                    pick: (v) => choose({ gospel, chapter, from, to: v }),
                  },
                ].map((list) => (
                  <div key={list.key} className="min-w-0">
                    <p className="mb-2 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {list.label}
                    </p>
                    <div
                      data-testid={`verse-list-${list.key}`}
                      className="flex h-[34vh] flex-col gap-1.5 overflow-y-auto rounded-2xl border border-slate-200 p-2 md:h-[46vh] dark:border-slate-800"
                    >
                      {verses.map((v) => (
                        <button
                          key={v}
                          type="button"
                          disabled={list.disabled(v)}
                          onClick={() => list.pick(v)}
                          className={`${list.active === v ? tileActive : tile} min-h-9 shrink-0 disabled:pointer-events-none disabled:opacity-30`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Matching sections */}
          <div className="flex max-h-[32vh] min-h-0 flex-col border-t border-slate-200 md:max-h-none md:w-80 md:border-l md:border-t-0 dark:border-slate-800">
            <p className="px-4 pt-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {chapter
                ? t('verse_search.results', { count: results.length, reference: format(selection) })
                : t('verse_search.results_title')}
            </p>
            <div className="min-h-0 flex-1 overflow-y-auto p-3" data-testid="verse-results">
              {!chapter && (
                <p className="px-1 py-2 text-sm text-slate-500 dark:text-slate-400">
                  {t('verse_search.hint')}
                </p>
              )}
              {chapter && results.length === 0 && (
                <p className="px-1 py-2 text-sm text-slate-500 dark:text-slate-400">
                  {t('verse_search.no_results')}
                </p>
              )}
              <div className="space-y-2">
                {results.map((result) => (
                  <button
                    key={result.index}
                    type="button"
                    onClick={() => go(result)}
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-indigo-400 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-indigo-500 dark:hover:bg-indigo-900/30"
                  >
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {result.index + 1}. {result.title}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      {bookLabel(gospel)} {result.verses}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
