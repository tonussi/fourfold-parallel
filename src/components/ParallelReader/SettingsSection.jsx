import { useEffect, useMemo, useState } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { useTranslation } from 'react-i18next'
import { Download, FileUp, Loader2 } from 'lucide-react'
import FileImport from '@src/components/FileImport'
import { EXAMPLES, transformData } from '@src/utils/bibleHelpers'
import {
  isSmartphoneViewport,
  loadExampleData,
} from '@src/utils/exampleImport'
import parallelData from '@src/data/parallelVerses.json'
import {
  selectImportedData,
  setImportedData,
  setCurrentSectionIndex,
  purgePersistence,
  startImport,
  resetImportState,
} from '@src/store'

export default function SettingsSection() {
  const { t } = useTranslation()
  const dispatch = useDispatch()
  const importedData = useSelector(selectImportedData)
  const [exampleLoading, setExampleLoading] = useState(false)
  const [exampleError, setExampleError] = useState(null)

  useEffect(() => {
    if (!exampleLoading) return undefined

    const warnBeforeLeaving = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [exampleLoading])

  const displayData = useMemo(
    () => importedData || transformData(parallelData),
    [importedData]
  )

  const handleImport = (data) => {
    dispatch(startImport(data))
    dispatch(setCurrentSectionIndex(0))
  }

  const handleResetToDefault = () => {
    dispatch(setImportedData(null))
    dispatch(resetImportState())
    dispatch(setCurrentSectionIndex(0))
  }

  const handleResetApp = async () => {
    if (
      confirm(
        t('settings.reset_confirm') ||
          'Are you sure you want to reset the app? This will clear all session data.'
      )
    ) {
      await purgePersistence()
      sessionStorage.clear()
      window.location.reload()
    }
  }

  const handleDownloadExample = (filename) => {
    const url = `${window.location.origin}/assets/examples/${filename}`
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const handleExampleClick = (example) => {
    if (exampleLoading) return
    setExampleError(null)
    setExampleLoading(true)
    loadExampleData(example)
      .then(handleImport)
      .catch((error) => {
        console.error('Unable to load suggested file:', error)
        setExampleError(t('import.example_load_error'))
      })
      .finally(() => setExampleLoading(false))
  }

  const handleExampleKeyDown = (event, example) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      handleExampleClick(example)
    }
  }

  const loadHint = () =>
    isSmartphoneViewport() ? t('app.tap_to_load') : t('app.click_to_load')

  return (
    <div className="h-[calc(100vh-220px)] md:h-[calc(100vh-200px)] overflow-y-auto p-4 lg:p-6 mb-16 md:mb-0">
      <div className="max-w-2xl mx-auto space-y-6">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-6">
          {t('common.settings')}
        </h2>

        {/* Example Downloads */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600">
              <FileUp size={20} aria-hidden="true" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {t('app.examples_title')}
            </h3>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            {t('app.examples_description')}
          </p>
          {exampleError && (
            <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">
              {exampleError}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {EXAMPLES.map((example) => (
              <div key={example.file} className="relative group">
                <button
                  onClick={() => handleExampleClick(example)}
                  onKeyDown={(event) => handleExampleKeyDown(event, example)}
                  disabled={exampleLoading}
                  className="w-full flex items-center justify-between p-4 sm:pr-14 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 hover:border-indigo-300 dark:hover:border-indigo-500/50 hover:bg-white dark:hover:bg-slate-900 transition-all text-left"
                  title={example.tooltip}
                  aria-label={t('app.open_example', { name: example.name })}
                >
                  <div className="text-left flex-1 min-w-0 mr-4">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors truncate">
                      {example.name}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[9px] font-bold uppercase tracking-wider bg-slate-200/60 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-400 shrink-0">
                        {example.type}
                      </span>
                      {example.tooltip && (
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate italic">
                          {example.tooltip}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {loadHint()}
                    </p>
                  </div>
                  <FileUp
                    size={18}
                    className="shrink-0 text-indigo-500 sm:hidden"
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadExample(example.file)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 hidden sm:flex items-center justify-center p-2 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:text-indigo-400 dark:hover:bg-indigo-900/30 transition-colors"
                  title={t('app.download_example', { name: example.name })}
                  aria-label={t('app.download_example', { name: example.name })}
                >
                  <Download size={16} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Import Section */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
          <FileImport onImport={handleImport} />
        </div>

        {/* Reset to Default */}
        {importedData && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
            <h3 className="font-bold text-slate-900 dark:text-white mb-2">
              {t('app.current_data_source')}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
              {t('app.displaying')}:{' '}
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                {displayData.title}
              </span>
            </p>
            <button
              onClick={handleResetToDefault}
              className="px-6 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-all active:scale-95"
            >
              {t('app.restore_default')}
            </button>
          </div>
        )}

        {/* Danger Zone */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-red-100 dark:border-red-900/20 p-6 shadow-sm">
          <h3 className="font-bold text-red-600 dark:text-red-400 mb-2">
            {t('settings.danger_zone') || 'Danger Zone'}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
            {t('settings.reset_description') ||
              'This will clear all your session data, including bookmarks, history, and custom settings.'}
          </p>
          <button
            onClick={handleResetApp}
            className="px-6 py-2.5 text-sm font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-all active:scale-95 shadow-md shadow-red-500/20"
          >
            {t('settings.reset_app') || 'Reset App'}
          </button>
        </div>
      </div>
      {exampleLoading && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/65 p-6 backdrop-blur-sm">
          <div
            role="status"
            aria-live="polite"
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <Loader2
              size={34}
              className="mx-auto animate-spin text-indigo-600 dark:text-indigo-400"
              aria-hidden="true"
            />
            <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">
              {t('import.example_loading_title')}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              {t('import.example_loading_description')}
            </p>
            <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              {t('import.example_loading_warning')}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
