import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { useTranslation } from 'react-i18next'
import { useSidebar } from '@src/contexts/SidebarContext'
import Header from '@src/components/Header'
import SectionNav from '@src/components/SectionNav'
import { SidebarCard } from '@src/components/Sidebar'
import StatisticsPage from '@src/pages/Statistics/StatisticsPage'
import { parseReference, fetchVerses, BibleVersionEnum } from '@src/verses'
import { retry } from '@src/utils/retry'
import { BookOpen, FileText, Download, BarChart3 } from 'lucide-react'
import parallelData from '@src/data/parallelVerses.json'
import {
  selectCurrentVersion,
  selectCurrentSectionIndex,
  selectActiveGospelTab,
  setSelectedVersion,
  setCurrentSectionIndex,
  setActiveGospelTab,
  selectSelectedFont,
  selectVerseFontSize,
  setSelectedFont,
  increaseVerseFontSize,
  decreaseVerseFontSize,
  selectTextAlignment,
  setTextAlignment,
  selectImportedData,
  selectNotes,
  cacheVerses,
} from '@src/store'

// Module-level cache to dedupe refs across re-renders within a session
// (Redux cache is only written by the unused verses slice thunk)
const inflight = new Map() // reference -> Promise
const resultCache = new Map() // reference -> verses
const FETCH_ATTEMPTS = 3

const buildRefKey = (segments, version) =>
  `${version}::${segments
    .map((s) => `${s.book}.${s.chapter}.${s.from}-${s.to}`)
    .join('|')}`

// Capped-concurrency runner (max 4 in flight)
const runPool = async (items, limit, worker) => {
  const results = new Array(items.length)
  let next = 0
  const launch = async () => {
    while (true) {
      const i = next++
      if (i >= items.length) return
      try {
        results[i] = await worker(items[i], i)
      } catch (e) {
        results[i] = { __error: e }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, launch))
  return results
}

// Refactored helper functions, subcomponents, and constants
import {
  GOSPELS,
  transformData,
} from '@src/utils/bibleHelpers'
import ReaderSection from '@src/components/ParallelReader/ReaderSection'
import SearchSection from '@src/components/ParallelReader/SearchSection'
import BookmarksSection from '@src/components/ParallelReader/BookmarksSection'
import SettingsSection from '@src/components/ParallelReader/SettingsSection'
import Footer from '@src/components/ParallelReader/Footer'
import AIModal from '@src/components/ParallelReader/AIModal'
import NoteEditor from '@src/components/NoteEditor'
import NoteActionMenu from '@src/components/NoteActionMenu'
import VersePicker from '@src/components/VersePicker'
import './App.css'

function ParallelReader() {
  const { t } = useTranslation()
  const dispatch = useDispatch()
  const [activeSection, setActiveSection] = useState('read')
  const [isMobile, setIsMobile] = useState(false)
  const [sectionVerses, setSectionVerses] = useState({})
  const [isLoadingVerses, setIsLoadingVerses] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [highlightedWord, setHighlightedWord] = useState(null)
  const [isAIModalOpen, setIsAIModalOpen] = useState(false)
  const [isVersePickerOpen, setIsVersePickerOpen] = useState(false)
  const [noteContext, setNoteContext] = useState(null)
  const [isNoteEditorOpen, setIsNoteEditorOpen] = useState(false)
  const loadAbortRef = useRef(null)
  const { setSidebarContent, setTitle } = useSidebar()

  const GOSPEL_CONFIG = useMemo(
    () => ({
      matthew: {
        title: t('common.matthew', { defaultValue: 'Matthew' }),
        color: 'bg-blue-500',
      },
      mark: {
        title: t('common.mark', { defaultValue: 'Mark' }),
        color: 'bg-red-500',
      },
      luke: {
        title: t('common.luke', { defaultValue: 'Luke' }),
        color: 'bg-emerald-500',
      },
      john: {
        title: t('common.john', { defaultValue: 'John' }),
        color: 'bg-purple-500',
      },
    }),
    [t]
  )

  // Redux state
  const selectedVersion = useSelector(selectCurrentVersion)
  const currentSectionIndex = useSelector(selectCurrentSectionIndex)
  const activeGospelTab = useSelector(selectActiveGospelTab)
  const selectedFont = useSelector(selectSelectedFont)
  const verseFontSize = useSelector(selectVerseFontSize)
  const textAlignment = useSelector(selectTextAlignment)
  const importedData = useSelector(selectImportedData)
  const notes = useSelector(selectNotes)

  // Update verse font CSS variable when selected font changes
  useEffect(() => {
    const fontMap = {
      serif: 'var(--font-serif)',
      sans: 'var(--font-sans)',
      dejavu: 'var(--font-dejavu)',
      koine: 'var(--font-koine)',
    }
    document.documentElement.style.setProperty(
      '--verse-font-family',
      fontMap[selectedFont] || fontMap.serif
    )
  }, [selectedFont])

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--verse-font-size',
      `${verseFontSize}px`
    )
  }, [verseFontSize])

  useEffect(() => {
    const handleFontHotkey = (event) => {
      if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
        return
      }

      const target = event.target
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName)) return

      if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        dispatch(increaseVerseFontSize())
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault()
        dispatch(decreaseVerseFontSize())
      }
    }

    window.addEventListener('keydown', handleFontHotkey)
    return () => window.removeEventListener('keydown', handleFontHotkey)
  }, [dispatch])

  // Ctrl+K (or Cmd+K) opens the passage finder
  useEffect(() => {
    const handleFindHotkey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setIsVersePickerOpen(true)
      }
    }
    window.addEventListener('keydown', handleFindHotkey)
    return () => window.removeEventListener('keydown', handleFindHotkey)
  }, [])

  // Detect mobile viewport
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 1024)
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  // Use imported data if available, otherwise use default (transformed)
  const displayData = useMemo(
    () => importedData || transformData(parallelData),
    [importedData]
  )
  const displaySections = displayData.sections

  const currentSectionKey = useMemo(() => {
    const sec = displaySections?.[currentSectionIndex]
    if (!sec) return ''
    return `${sec.title}_${sec.passages.map((p) => `${p.gospel}:${p.reference || p.verses}`).join(',')}`
  }, [displaySections, currentSectionIndex])

  const stableCurrentSection = useMemo(() => {
    return displaySections?.[currentSectionIndex]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSectionKey])

  const currentSection = useMemo(
    () =>
      stableCurrentSection || {
        title: t('common.loading'),
        id: 'loading',
      },
    [stableCurrentSection, t]
  )

  const loadVerses = useCallback(
    async (section) => {
      if (!section?.passages) {
        setIsLoadingVerses(false)
        return
      }
      setIsLoadingVerses(true)
      setLoadFailed(false)
      setSectionVerses({}) // Clear old verses
      const newVerses = {}

      // Cancel any in-flight load for prior section via AbortController
      loadAbortRef.current?.abort()
      const controller = new AbortController()
      loadAbortRef.current = controller

      try {
        // Group passages by reference so passages with identical refs share a fetch
        const refGroups = new Map() // refKey -> { segments, gospel, passageRef }
        const segmentToGospel = new Map()

        for (const passage of section.passages) {
          if (!passage.reference) continue
          const parsedList = parseReference(passage.reference)
          if (!parsedList) continue
          for (const parsed of parsedList) {
            const segments = [{
              book: parsed.book,
              chapter: parsed.chapter,
              from: parsed.from,
              to: parsed.to,
              publisher: selectedVersion,
            }]
            const refKey = buildRefKey(segments, selectedVersion)
            segmentToGospel.set(parsed.book, passage.gospel)
            if (!refGroups.has(refKey)) {
              refGroups.set(refKey, { segments, refKey, gospel: passage.gospel })
            }
          }
        }

        // Cap parallelism at 4 (one per gospel)
        const refEntries = Array.from(refGroups.values())
        const fetched = await runPool(refEntries, 4, async (entry) => {
          if (controller.signal.aborted) throw new Error('aborted')
          if (resultCache.has(entry.refKey)) {
            return { refKey: entry.refKey, verses: resultCache.get(entry.refKey), gospel: entry.gospel }
          }
          if (inflight.has(entry.refKey)) {
            const verses = await inflight.get(entry.refKey)
            return { refKey: entry.refKey, verses, gospel: entry.gospel }
          }
          const p = retry(
            () => fetchVerses(entry.segments, selectedVersion),
            FETCH_ATTEMPTS
          )
            .then((data) => {
              const versionVerses =
                data[selectedVersion] ||
                data.data?.[selectedVersion] ||
                Object.values(data).find((val) => Array.isArray(val))
              const result = (versionVerses && Array.isArray(versionVerses))
                ? versionVerses.map((v) => ({
                    verse: v.verse,
                    text: v.scripture,
                    book: v.book,
                  }))
                : []
              if (result.length > 0) {
                resultCache.set(entry.refKey, result)
                dispatch(cacheVerses({ reference: entry.refKey, data: { verses: result } }))
              }
              return result
            })
            .finally(() => inflight.delete(entry.refKey))
          inflight.set(entry.refKey, p)
          const verses = await p
          return { refKey: entry.refKey, verses, gospel: entry.gospel }
        })

        if (controller.signal.aborted) return

        setLoadFailed(fetched.some((r) => r?.__error))

        // Map results back to gospels (each entry may contain multiple books)
        for (const r of fetched) {
          if (!r || r.__error) continue
          const versesByBook = new Map()
          for (const v of r.verses) {
            const gospel = segmentToGospel.get(v.book)
            if (!gospel) continue
            if (!versesByBook.has(gospel)) versesByBook.set(gospel, [])
            versesByBook.get(gospel).push({ verse: v.verse, text: v.text })
          }
          for (const [gospel, vs] of versesByBook) {
            if (!newVerses[gospel]) newVerses[gospel] = []
            newVerses[gospel].push(...vs)
          }
        }

        // Stable sort by verse number within each gospel
        for (const gospel of Object.keys(newVerses)) {
          newVerses[gospel].sort((a, b) => a.verse - b.verse)
        }

        setSectionVerses(newVerses)
      } catch (error) {
        if (error?.message !== 'aborted') {
          console.error('Error loading section verses:', error)
          setLoadFailed(true)
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingVerses(false)
        }
      }
    },
    [selectedVersion, dispatch]
  )

  // Initial load and reload when data source or section changes
  useEffect(() => {
    if (!stableCurrentSection) return undefined

    const loadTimer = window.setTimeout(
      () => loadVerses(stableCurrentSection),
      0
    )
    return () => window.clearTimeout(loadTimer)
  }, [loadVerses, stableCurrentSection])

  useEffect(() => {
    if (activeSection === 'read') {
      setTitle(currentSection?.title || t('common.read'))
      setSidebarContent(
        <div className="space-y-4">
          <SidebarCard
            icon={<BookOpen size={18} />}
            title={t('app.current_session')}
            description={currentSection?.title || t('common.loading')}
          />
          <SidebarCard
            icon={<FileText size={18} />}
            title={t('app.source')}
            description={displayData.title}
          />
          <button
            onClick={() => setActiveSection('statistics')}
            className="w-full mt-4 flex items-center gap-3 p-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 hover:bg-indigo-100 dark:hover:bg-indigo-900/30 transition-colors"
          >
            <BarChart3
              size={18}
              className="text-indigo-600 dark:text-indigo-400"
            />
            <div className="text-left">
              <p className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                {t('common.statistics')}
              </p>
              <p className="text-xs text-indigo-500 dark:text-indigo-400">
                {t('app.word_sequences')}
              </p>
            </div>
          </button>
        </div>
      )
    } else if (activeSection === 'settings') {
      setTitle(t('common.settings'))
      setSidebarContent(
        <div className="space-y-4">
          <SidebarCard
            icon={<Download size={18} />}
            title={t('app.examples_title')}
            description={t('app.examples_description')}
          />
        </div>
      )
    } else {
      setTitle(t('common.read'))
      setSidebarContent(null)
    }
  }, [
    activeSection,
    currentSection?.title,
    displayData?.title,
    setSidebarContent,
    setTitle,
    t,
  ])

  const handlePrev = () => {
    if (currentSectionIndex > 0) {
      const nextIdx = currentSectionIndex - 1
      dispatch(setCurrentSectionIndex(nextIdx))
    }
  }

  const handleNext = () => {
    if (currentSectionIndex < displaySections.length - 1) {
      const nextIdx = currentSectionIndex + 1
      dispatch(setCurrentSectionIndex(nextIdx))
    }
  }

  // Swipe navigation for mobile
  const handleSwipe = useCallback(
    (direction) => {
      const currentIdx = GOSPELS.indexOf(activeGospelTab)
      if (direction === 'left' && currentIdx < GOSPELS.length - 1) {
        dispatch(setActiveGospelTab(GOSPELS[currentIdx + 1]))
      } else if (direction === 'right' && currentIdx > 0) {
        dispatch(setActiveGospelTab(GOSPELS[currentIdx - 1]))
      }
    },
    [activeGospelTab, dispatch]
  )

  const getPassageForGospel = (gospel) => {
    const passage = currentSection?.passages?.find(
      (p) => p.gospel === gospel
    ) || {
      gospel,
      reference: '',
      verses: [],
    }

    // Merge fetched verses if available
    if (sectionVerses[gospel]) {
      return {
        ...passage,
        verses: sectionVerses[gospel],
      }
    }

    return passage
  }

  // Merge current section with fetched verses
  const mergedCurrentSection = useMemo(() => {
    if (!currentSection?.passages) return currentSection
    return {
      ...currentSection,
      passages: currentSection.passages.map((passage) => ({
        ...passage,
        verses: sectionVerses[passage.gospel] || passage.verses || [],
      })),
    }
  }, [currentSection, sectionVerses])

  const openNote = useCallback(
    (context) => {
      setNoteContext({
        sectionTitle: currentSection?.title || t('common.read'),
        ...context,
      })
    },
    [currentSection?.title, t]
  )

  const hasNote = useCallback(
    (noteContextId) => notes.some((note) => note.contextId === noteContextId),
    [notes]
  )

  return (
    <>
      <Header
        activeSection={activeSection}
        onSectionChange={setActiveSection}
      />

      <SectionNav
        sections={displaySections}
        currentIndex={currentSectionIndex}
        onSelect={(idx) => dispatch(setCurrentSectionIndex(idx))}
        onPrev={handlePrev}
        onNext={handleNext}
        selectedVersion={selectedVersion}
        onVersionChange={(v) => dispatch(setSelectedVersion(v))}
        versions={BibleVersionEnum}
        selectedFont={selectedFont}
        onFontChange={(f) => dispatch(setSelectedFont(f))}
        textAlignment={textAlignment}
        onTextAlignmentChange={(alignment) =>
          dispatch(setTextAlignment(alignment))
        }
        onOpenAI={() => setIsAIModalOpen(true)}
        onOpenSearch={() => setIsVersePickerOpen(true)}
      />

      <main className="flex-1 overflow-hidden">
        {activeSection === 'statistics' && (
          <StatisticsPage
            currentSection={mergedCurrentSection}
            selectedVersion={selectedVersion}
            onBack={() => setActiveSection('read')}
          />
        )}
        {activeSection === 'read' && (
          <div className="h-full flex flex-col">
            <ReaderSection
              isMobile={isMobile}
              activeGospelTab={activeGospelTab}
              gospelConfig={GOSPEL_CONFIG}
              onTabChange={(tab) => dispatch(setActiveGospelTab(tab))}
              onSwipe={handleSwipe}
              currentSection={currentSection}
              getPassageForGospel={getPassageForGospel}
              highlightedWord={highlightedWord}
            onWordClick={(word, context) => {
              setHighlightedWord(word)
              if (word && context) openNote({ ...context, word })
            }}
            onSessionClick={openNote}
            sectionTitle={currentSection?.title}
            hasNote={hasNote}
              textAlignment={textAlignment}
              loading={isLoadingVerses}
              loadFailed={loadFailed}
              onRetry={() => loadVerses(stableCurrentSection)}
            />
          </div>
        )}

        {activeSection === 'search' && <SearchSection />}

        {activeSection === 'bookmarks' && <BookmarksSection />}

        {activeSection === 'settings' && <SettingsSection />}
      </main>

      <Footer
        displayDataTitle={displayData.title}
        sectionsCount={displaySections?.length}
      />

      <AIModal
        isOpen={isAIModalOpen}
        onClose={() => setIsAIModalOpen(false)}
        currentSection={mergedCurrentSection}
      />
      {isVersePickerOpen && (
        <VersePicker
          sections={displaySections}
          onSelect={(index, gospel) => {
            dispatch(setCurrentSectionIndex(index))
            dispatch(setActiveGospelTab(gospel))
            setActiveSection('read')
          }}
          onClose={() => setIsVersePickerOpen(false)}
        />
      )}
      {noteContext && (
        <>
          {!isNoteEditorOpen && (
            <NoteActionMenu
              context={noteContext}
              onAddNote={() => setIsNoteEditorOpen(true)}
              onClose={() => setNoteContext(null)}
            />
          )}
          {isNoteEditorOpen && (
            <NoteEditor
              context={noteContext}
              onClose={() => {
                setIsNoteEditorOpen(false)
                setNoteContext(null)
              }}
            />
          )}
        </>
      )}
    </>
  )
}

function App() {
  return <ParallelReader />
}

export default App
