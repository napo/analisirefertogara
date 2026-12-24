import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent, AriaComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { jsPDF } from 'jspdf'
import html2canvas from 'html2canvas'
import { MatchStoreProvider, useMatchStore } from './store'
import CourtAnalysis from './CourtAnalysis.jsx'
import TeamComparison from './TeamComparison.jsx'
import InfoTabs from './InfoTabs.jsx'
import AnalysisTabs from './AnalysisTabs.jsx'
import PrintToggle from './PrintToggle.jsx'
import ScrollableTable from './ScrollableTable.jsx'
import UpdateNotice, { UpdateSettings } from './UpdateNotice.jsx'
import ImportLog from './ImportLog.jsx'
import { BRIEF_SECTIONS, loadPrintSections, savePrintSections } from './print-sections.js'
import { commonTeam, swapTeams } from './match-teams.js'
import { isSetter, rosterPlayer } from './athletes.js'
import { normalizeScore, supportedSoftwareList } from './pdf-parser'
import { duplicateLineupNumbers, validateMatch } from './analysis'
import { formatDuration, formatWins, matchDuration } from './format'
import { DEFAULT_SORT, championshipOptions, defaultSortDirection, emptyFilters, hasActiveFilters, matchHeading, sortMatches, teamOptions } from './match-filters'
import { VolleyScoresheetLogo } from './Logo'
import MatchFlow from './MatchFlow'
import AthletesTable from './AthletesTable'
import { GlossaryDetails, GlossaryList, GlossaryPrintTable, InfoTip } from './GlossaryView'
import { useA11y } from './a11y.jsx'
import MainNav from './MainNav.jsx'
import { APP_VERSION } from './version'
import { AboutProject, DownloadSection, PrivacyCard, SyncInfoCard, SupportCard, TbtImportNotice } from './AboutProject.jsx'
import ExternalLink from './ExternalLink.jsx'
import Faq from './Faq.jsx'
import SyncCard from './SyncCard.jsx'
import { fieldId, fieldPatch, fieldValue, flaggedFields, validFieldInput } from './import-flags.js'
import { fieldLocation } from './tbt-snippets.js'
import { displayName } from './match-names.js'
import { liberoLines, liberoLinesPatch, validLiberoLine } from './libero-lines.js'
import { saveFile, savedMessage } from './save-file.js'
import SetterSuggestion from './SetterSuggestion.jsx'
import CellPad from './CellPad.jsx'
import { drawTextLayer, textRuns } from './pdf-text.js'
import { cellOrder } from './cell-pad.js'
import LeaveDraftDialog from './LeaveDraftDialog.jsx'
import RotationGapsNotice from './RotationGapsNotice.jsx'
import RosterGapsNotice from './RosterGapsNotice.jsx'
import { addToRoster, missingFromRoster } from './roster-gaps.js'
import { useLeaveDraft } from './leave-draft.js'
import { rotationGaps } from './rotation-gaps.js'
import { markSetters } from './setter-inference.js'
import { buildMatchupRotations, encodeShareString, matchupFileName } from './matchup-exchange.js'
import { AUTHOR_NAME, LICENSE_SPDX, LICENSE_URL, PRIVACY_URL, SOURCE_REPOSITORY_URL, releaseUrl } from './config.js'
import './App.css'

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent, AriaComponent, CanvasRenderer])

// Rasterize an inline SVG (e.g. the logo) to a PNG data URL for jsPDF
async function svgToPng(svg, size) {
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  canvas.getContext('2d').drawImage(image, 0, 0, size, size)
  return canvas.toDataURL('image/png')
}

const fmt = n => Number(n).toLocaleString('it-IT', { maximumFractionDigits: 2, minimumFractionDigits: 0 })
const shortDate = date => (date ? `${date.slice(8)}/${date.slice(5, 7)}/${date.slice(2, 4)}` : '')

// Column header that sorts the list: a first click uses the natural order of the column, the next reverses it
function SortHeader({ column, sort, onSort, className, children }) {
  const active = sort.key === column
  return (
    <th className={className} aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        className="vs-sort-button"
        onClick={() => onSort(active ? { key: column, direction: sort.direction === 'asc' ? 'desc' : 'asc' } : { key: column, direction: defaultSortDirection(column) })}
      >
        {children}<span aria-hidden="true">{active ? (sort.direction === 'asc' ? ' ▲' : ' ▼') : ''}</span>
      </button>
    </th>
  )
}

// Championship of a saved match, changed where it is shown; the names already in the archive are proposed
function ChampionshipEdit({ match, listId, onChange }) {
  const [text, setText] = useState(null)
  if (text === null) {
    return (
      <button type="button" className="vs-link-button vs-championship-edit" title="Cambia il campionato di questa gara" onClick={() => setText(match.championship || '')}>
        {match.championship || 'Aggiungi campionato'} <span aria-hidden="true">✎</span>
      </button>
    )
  }
  const commit = () => {
    const value = displayName(text)
    setText(null)
    if (value !== (match.championship || '')) onChange(value)
  }
  return (
    <input
      className="vs-championship-input"
      aria-label={`Campionato della gara ${match.team} vs ${match.opponent}`}
      list={listId}
      autoFocus
      value={text}
      onChange={e => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setText(null)
      }}
    />
  )
}

// The two teams of a match: a click opens the analysis of the match for that team
function MatchTeams({ match, onAnalyse }) {
  const team = (name, inverted) => (
    <button type="button" className="vs-link-button vs-team-link" title={`Analizza ${name}`} onClick={() => onAnalyse(match, inverted)}>{name}</button>
  )
  return <span className="vs-match-teams">{team(match.team, false)} <span className="vs-match-vs">vs</span> {team(match.opponent, true)}</span>
}

// Sets won and lost above, the partial scores below; both from the side of the team named first
function MatchResult({ match }) {
  return (
    <>
      <strong className="vs-match-result">{resultStr(match)}</strong>
      <span className="vs-match-partials">{match.sets.map(s => `${s.scoreOwn}-${s.scoreOther}`).join(', ')}</span>
    </>
  )
}

const resultStr = m => `${m.sets.filter(s => s.scoreOwn > s.scoreOther).length} – ${m.sets.filter(s => s.scoreOther > s.scoreOwn).length}`
const isFemaleTeamOrMatch = (matchOrList, activeTeam = '') => {
  const list = Array.isArray(matchOrList) ? matchOrList : [matchOrList].filter(Boolean)
  for (const m of list) {
    if (m?.gender === 'Femminile') return true
    if (m?.gender === 'Maschile') return false
    const str = `${m?.championship || ''} ${m?.event || ''} ${m?.team || ''} ${activeTeam || ''}`.toLowerCase()
    if (/(?:femm|femminile|donne|\bf\b|[bcdf]\s*f|u\d+\s*f|under\s*\d+\s*f|serie\s*[bcd]\s*f|1df|2df|3df)/i.test(str)) {
      return true
    }
  }
  return false
}


function MainApp() {
  const { colors, fontFamily, setPrintMode } = useA11y()
  const {
    matches,
    filteredMatches,
    filters,
    updateFilters,
    teams,
    activeTeam,
    setSelectedTeam,
    selectedMatchId,
    setSelectedMatchId,
    latestMatchId,
    selectedMatchIds,
    setSelectedMatchIds,
    sortedTeamMatches,
    selectMatchesForAnalysis,
    toggleMatchSelection,
    teamMatches,
    visibleMatches,
    aggregatedAnalysis,
    activeTab,
    setActiveTab,
    draft,
    setDraft,
    openDraft,
    draftChanged,
    loading,
    busy,
    progress,
    progressNotice,
    progressLog,
    message,
    setMessage,
    error,
    setError,
    readPdfFile,
    startManualEntry,
    addSetToDraft,
    removeLastSetFromDraft,
    saveDraft,
    updateMatch,
    deleteMatch,
    deleteMatches,
    exportBackup,
    importArchive,
    invertedView,
    viewInverted,
    closeInvertedView,
    savedMatch,
  } = useMatchStore()

  const closeDraft = () => { openDraft(null); setError('') }
  const { request: leaveRequest, leaveDraft, stay: stayOnDraft, leave: confirmLeave } = useLeaveDraft(draftChanged, closeDraft)

  // Rotation counts of the team that plays all the selected matches, in the MatchUp exchange format
  const shareWithMatchup = async (selected, how) => {
    try {
      const doc = buildMatchupRotations(selected, { appVersion: APP_VERSION })
      const note = `${doc.sample.rallies} rally letti, ${doc.sample.excludedRallies} esclusi (rotazione non determinabile)`
      if (how === 'string') {
        await navigator.clipboard.writeText(encodeShareString(doc))
        setMessage(`Stringa per MatchUp copiata (${doc.team.name}: ${note}). Incollala in MatchUp.`)
      } else {
        const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })
        const saved = await saveFile(blob, matchupFileName(doc), { filters: [{ name: 'MatchUp rotazioni', extensions: ['json'] }] })
        if (saved) setMessage(savedMessage(`File per MatchUp (${doc.team.name}: ${note})`, saved))
      }
    } catch (e) {
      setError(`Condivisione con MatchUp non riuscita: ${e.message}`)
    }
  }


  // Height of the top bar, for the blocks that stick under it (tabs of the analysis)
  useEffect(() => {
    const bar = document.querySelector('.vs-navbar')
    if (!bar || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => document.documentElement.style.setProperty('--vs-navbar-height', `${bar.offsetHeight}px`))
    observer.observe(bar)
    return () => observer.disconnect()
  }, [])

  const fileInputRef = useRef(null)
  const backupInputRef = useRef(null)
  const reportExportRef = useRef(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState(null)
  const [reportSort, setReportSort] = useState(DEFAULT_SORT)
  // Analysis of a match for one of its teams, from the lists of matches
  const analyseMatch = (match, inverted) => {
    if (inverted) viewInverted(match)
    else {
      setSelectedTeam(match.team)
      setSelectedMatchId(match.id)
    }
    setActiveTab('analysis')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const downloadScoresheet = async match => {
    try {
      const saved = await saveFile(match.pdf, match.fileName || 'referto.pdf', { filters: [{ name: 'PDF', extensions: ['pdf'] }] })
      if (saved) setMessage(savedMessage('Referto', saved))
    } catch (err) {
      setError(`Errore durante il salvataggio del referto: ${err.message}`)
    }
  }
  const [exportingPdf, setExportingPdf] = useState(false)
  // Reports chosen for the archive export (.zrv) in "Referti salvati nell'archivio locale"
  const [exportIds, setExportIds] = useState([])
  // Blocks included in the PDF report (all by default); a block turned off is not drawn while exporting
  const [printSections, setPrintSections] = useState(loadPrintSections)
  const [briefReport, setBriefReport] = useState(false)
  const includeInPdf = id => (exportingPdf && briefReport ? BRIEF_SECTIONS.includes(id) : printSections[id] !== false)
  const setIncludeInPdf = (id, value) => setPrintSections(current => {
    const next = { ...current, [id]: value }
    savePrintSections(next)
    return next
  })
  const inReport = id => !exportingPdf || includeInPdf(id)
  const printToggle = (id, label) => <PrintToggle checked={includeInPdf(id)} onChange={value => setIncludeInPdf(id, value)} label={label} printing={exportingPdf} />
  const [showMatchPicker, setShowMatchPicker] = useState(false)
  const [selectedHistoryIds, setSelectedHistoryIds] = useState([])
  const [searchMenuOpen, setSearchMenuOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const searchFieldRef = useRef(null)

  const searchResults = useMemo(() => {
    const source = filters.query ? filteredMatches : matches
    return source.slice(0, 10)
  }, [filters.query, filteredMatches, matches])

  useEffect(() => {
    const handlePointerDown = event => {
      if (searchFieldRef.current && !searchFieldRef.current.contains(event.target)) {
        setSearchMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [])

  useEffect(() => {
    if (activeTab === 'analysis') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [activeTab])

  // Export report area to PDF: fit to A4 width and paginate at block boundaries (like spreadsheet "fit to width"),
  // with header and footer repeated on every page
  // brief: only the sections of "Report breve"
  const exportToPdf = async (brief = false) => {
    if (!reportExportRef.current) return
    setBriefReport(brief)
    setExportingPdf(true)
    // light theme, standard size and spacing during the capture (palette and font are kept)
    setPrintMode(true)
    const el = reportExportRef.current
    try {
      const logoPng = await svgToPng(el.querySelector('.vs-export-header svg'), 160)

      // Fixed desktop layout during capture, independent of the current window size
      el.classList.add('vs-pdf-export')
      // let charts resize via ResizeObserver and "Andamento della gara" switch to "Tutti i set"
      await new Promise(resolve => setTimeout(resolve, 700))

      const containerTop = el.getBoundingClientRect().top
      const cssWidth = el.offsetWidth
      // Page breaks: after blocks, or inside a table body keeping at least 3 rows before and 2 after the cut
      const tableRows = [...el.querySelectorAll('tbody')].flatMap(tbody => tbody.closest('.vs-rc-card') ? [] : [...tbody.rows].slice(2, -2))
      const breakPoints = [...new Set(
        [...el.querySelectorAll(':scope > *, .vs-card, .vs-metrics-grid > *, .vs-charts-grid, .vs-flow-set, .vs-flow-reading-set, .vs-flow-synthesis, .vs-rc-splittable > *, .vs-tc-print, .vs-tc-seq'), ...tableRows]
          .map(node => Math.round(node.getBoundingClientRect().bottom - containerTop))
      )].sort((a, b) => a - b)

      const runs = textRuns(el)
      const canvas = await html2canvas(el, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
      })
      const pxRatio = canvas.width / cssWidth

      const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: true })
      const pageWidth = 210
      const pageHeight = 297
      const margin = 6
      const headerLineY = 15.5
      const footerLineY = pageHeight - 11
      const contentTop = headerLineY + 3
      const contentBottom = footerLineY - 3
      const printWidth = pageWidth - margin * 2
      const availableHeight = contentBottom - contentTop
      const totalCssHeight = canvas.height / pxRatio

      // Split into pages, cutting at the last block/row boundary that fits
      const paginate = pageCssHeight => {
        const slices = []
        let start = 0
        while (start < totalCssHeight - 1) {
          const limit = start + pageCssHeight
          let end = Math.min(limit, totalCssHeight)
          if (limit < totalCssHeight) {
            const candidate = breakPoints.filter(y => y > start + pageCssHeight * 0.3 && y <= limit).pop()
            if (candidate) end = candidate
          }
          slices.push([start, end])
          start = end
        }
        // Drop a trailing sliver that only holds a card's bottom padding/border
        if (slices.length > 1 && slices.at(-1)[1] - slices.at(-1)[0] < 40) slices.pop()
        return slices
      }

      // Fit to page width; shrink slightly (max 8%) only if that saves a page
      let contentWidth = printWidth
      let slices = paginate(Math.floor(availableHeight / (printWidth / cssWidth)))
      for (let shrink = 0.98; shrink >= 0.92; shrink -= 0.02) {
        const candidate = paginate(Math.floor(availableHeight / (printWidth * shrink / cssWidth)))
        if (candidate.length < slices.length) {
          contentWidth = printWidth * shrink
          slices = candidate
          break
        }
      }
      const mmPerCssPx = contentWidth / cssWidth
      const contentX = (pageWidth - contentWidth) / 2

      const now = new Date()
      const pad = n => String(n).padStart(2, '0')
      const createdAt = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`
      const siteUrl = 'https://refertogara.volleyserve.it'
      const repoUrl = SOURCE_REPOSITORY_URL
      const footerLeft = `Analisi Referto Volley è un progetto open source di ${AUTHOR_NAME} - `
      const footerRight = `report prodotto in data ${createdAt} ver ${APP_VERSION}`

      const drawHeaderFooter = (pageIndex, pageCount) => {
        pdf.setDrawColor(230, 81, 0)
        pdf.setLineWidth(0.5)

        // Header: logo, title and site link, page number on the right
        pdf.addImage(logoPng, 'PNG', margin, 5, 9, 9)
        pdf.setTextColor(1, 22, 39)
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(12)
        const title = 'Analisi Referto Volley'
        pdf.text(title, margin + 11, 11.6)
        const titleWidth = pdf.getTextWidth(title)
        pdf.setFont('helvetica', 'normal')
        const siteX = margin + 11 + titleWidth + 1.5
        const siteText = `- ${siteUrl}`
        pdf.text(siteText, siteX, 11.6)
        pdf.link(siteX + pdf.getTextWidth(siteText) - pdf.getTextWidth(siteUrl), 7.5, pdf.getTextWidth(siteUrl), 5.5, { url: siteUrl })
        if (pageCount > 1) {
          pdf.setFontSize(8)
          pdf.setTextColor(100, 100, 100)
          pdf.text(`Pagina ${pageIndex + 1} di ${pageCount}`, pageWidth - margin, 11.6, { align: 'right' })
        }
        pdf.line(margin, headerLineY, pageWidth - margin, headerLineY)

        // Footer: credits and repository link on the left, creation date and version on the right
        pdf.line(margin, footerLineY, pageWidth - margin, footerLineY)
        pdf.setTextColor(100, 100, 100)
        let fontSize = 7.5
        pdf.setFontSize(fontSize)
        while (fontSize > 5 && pdf.getTextWidth(footerLeft + repoUrl) + pdf.getTextWidth(footerRight) + 4 > printWidth) {
          fontSize -= 0.25
          pdf.setFontSize(fontSize)
        }
        const footerY = footerLineY + 4.5
        pdf.text(footerLeft + repoUrl, margin, footerY)
        const repoUrlWidth = pdf.getTextWidth(repoUrl)
        pdf.link(margin + pdf.getTextWidth(footerLeft + repoUrl) - repoUrlWidth, footerY - 3, repoUrlWidth, 4, { url: repoUrl })
        pdf.text(footerRight, pageWidth - margin, footerY, { align: 'right' })
      }

      slices.forEach(([from, to], index) => {
        const sliceCanvas = document.createElement('canvas')
        sliceCanvas.width = canvas.width
        sliceCanvas.height = Math.round((to - from) * pxRatio)
        const ctx = sliceCanvas.getContext('2d')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height)
        ctx.drawImage(canvas, 0, Math.round(from * pxRatio), canvas.width, sliceCanvas.height, 0, 0, canvas.width, sliceCanvas.height)

        if (index > 0) pdf.addPage()
        // JPEG keeps the file small (PNG screenshots made reports of 20-30 MB)
        pdf.addImage(sliceCanvas.toDataURL('image/jpeg', 0.85), 'JPEG', contentX, contentTop, contentWidth, (to - from) * mmPerCssPx, undefined, 'FAST')
        // the words over the picture, invisible: the report can be searched and copied
        drawTextLayer(pdf, runs, { from, to, x: contentX, y: contentTop, scale: mmPerCssPx })
        drawHeaderFooter(index, slices.length)
      })

      pdf.setLanguage('it')
      pdf.setProperties({ title: visibleMatches.length === 1 ? `${visibleMatches[0].team} - ${visibleMatches[0].opponent}` : `${activeTeam}, ${visibleMatches.length} gare`, creator: `Analisi Referto Volley ${APP_VERSION}` })

      const matchLabel = visibleMatches.length === 1 && visibleMatches[0]
        ? `${visibleMatches[0].team}_vs_${visibleMatches[0].opponent}_${visibleMatches[0].date}`
        : `${activeTeam}_Aggregato_${visibleMatches.length}_Gare`
      const filename = `Report-${brief ? 'breve-' : ''}Referto-Volley-${matchLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`
      const saved = await saveFile(pdf.output('blob'), filename, { filters: [{ name: 'PDF', extensions: ['pdf'] }] })
      if (saved) setMessage(savedMessage('Report PDF', saved))
    } catch (err) {
      console.error('Errore esportazione PDF:', err)
      setError(`Errore durante l'esportazione del PDF: ${err.message}`)
    } finally {
      el.classList.remove('vs-pdf-export')
      setExportingPdf(false)
      setPrintMode(false)
    }
  }

  // ECharts default styling for Referto Volley: palette, theme and font of the Accessibilità settings
  const baseChart = useMemo(() => ({
    // no animation while the PDF is captured: charts of another tab are drawn only then
    animation: !exportingPdf,
    color: colors.CHART_SERIES,
    aria: { enabled: true },
    textStyle: { fontFamily },
    tooltip: {
      trigger: 'axis',
      backgroundColor: colors.CHART.surface,
      borderColor: colors.CHART.axis,
      textStyle: { fontFamily, color: colors.CHART.heading },
    },
    legend: {
      top: 0,
      textStyle: { fontFamily, color: colors.CHART.text },
    },
    // Room for a legend wrapped on two lines at narrow widths (e.g. PDF export)
    grid: { left: 45, right: 20, top: 55, bottom: 30 },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: colors.CHART.grid } },
      axisLabel: { color: colors.CHART.muted, fontVariantNumeric: 'tabular-nums' },
    },
    xAxis: {
      type: 'category',
      axisTick: { show: false },
      axisLine: { lineStyle: { color: colors.CHART.axis } },
      axisLabel: { color: colors.CHART.heading, fontFamily },
    },
  }), [colors, fontFamily, exportingPdf])

  // Rotation Chart Option
  const rotationOption = useMemo(() => {
    if (!aggregatedAnalysis || !aggregatedAnalysis.rows) return null
    return {
      ...baseChart,
      xAxis: {
        ...baseChart.xAxis,
        data: aggregatedAnalysis.rows.map(r => `P${r.rotation}`),
      },
      series: [
        {
          name: 'Punti in fase break point (BP)',
          type: 'bar',
          barMaxWidth: 24,
          data: aggregatedAnalysis.rows.map(r => r.points),
        },
        {
          name: 'Punti subiti in fase cambio palla (CP)',
          type: 'bar',
          barMaxWidth: 24,
          data: aggregatedAnalysis.rows.map(r => r.conceded),
        },
      ],
    }
  }, [aggregatedAnalysis, baseChart])

  // Trend / Set Chart Option
  const isSingleMatch = visibleMatches.length === 1
  const isFemaleAnalysis = useMemo(
    () => isFemaleTeamOrMatch(visibleMatches, activeTeam),
    [visibleMatches, activeTeam],
  )
  // Tabs of the analysis page: the match-only sections appear for a single match
  const [analysisTab, setAnalysisTab] = useState('summary')
  const analysisTabs = [
    ['summary', 'Riepilogo'],
    ['rotations', 'Rotazioni'],
    ...(isSingleMatch ? [['teams', 'Le due squadre'], ['flow', 'Andamento della gara']] : []),
    ['athletes', isFemaleAnalysis ? 'Atlete e formazioni' : 'Atleti e formazioni'],
  ]
  const currentAnalysisTab = analysisTabs.some(([id]) => id === analysisTab) ? analysisTab : 'summary'
  // the PDF report always has every section (each with its own "Includi nel PDF")
  const inTab = id => exportingPdf || currentAnalysisTab === id
  // Rallies and matches missing from the figures by rotation; the notice opens the choice of the setters
  const gaps = useMemo(() => rotationGaps(visibleMatches, aggregatedAnalysis), [visibleMatches, aggregatedAnalysis])
  const [settersRequest, setSettersRequest] = useState(null)
  const chooseSetters = match => {
    if (!isSingleMatch) setSelectedMatchId(match.id)
    setAnalysisTab('rotations')
    setSettersRequest(match.id)
  }
  const totalDurationMinutes = useMemo(() => {
    if (!isSingleMatch || !visibleMatches[0]) return null
    return matchDuration(visibleMatches[0])
  }, [visibleMatches, isSingleMatch])
  const trendEntries = useMemo(() => {
    if (isSingleMatch) {
      return visibleMatches[0].sets.map((s, i) => ({
        name: `Set ${i + 1}`,
        own: s.scoreOwn,
        other: s.scoreOther,
      }))
    }
    return visibleMatches.map(m => {
      const day = m.date.slice(8)
      const month = m.date.slice(5, 7)
      const ownSum = m.sets.reduce((acc, s) => acc + s.scoreOwn, 0)
      const otherSum = m.sets.reduce((acc, s) => acc + s.scoreOther, 0)
      return {
        name: `${day}/${month} vs ${m.opponent.slice(0, 10)}`,
        own: ownSum,
        other: otherSum,
      }
    })
  }, [visibleMatches, isSingleMatch])

  const trendOption = useMemo(() => {
    if (!trendEntries.length) return null
    return {
      ...baseChart,
      xAxis: {
        ...baseChart.xAxis,
        data: trendEntries.map(e => e.name),
      },
      series: [
        {
          name: 'Punti fatti',
          type: isSingleMatch ? 'bar' : 'line',
          barMaxWidth: 26,
          data: trendEntries.map(e => e.own),
        },
        {
          name: 'Punti subiti',
          type: isSingleMatch ? 'bar' : 'line',
          barMaxWidth: 26,
          data: trendEntries.map(e => e.other),
        },
      ],
    }
  }, [baseChart, trendEntries, isSingleMatch])

  const filterBar = (
    <section className={`vs-filter-bar${filtersOpen ? ' open' : ''}`} aria-label="Ricerca e filtri gare">
              {/* narrow screens only (App.css): the filters open on request */}
              <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary vs-filter-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
                Cerca e filtra{hasActiveFilters(filters) ? ' · filtri attivi' : ''} <span aria-hidden="true">{filtersOpen ? '▴' : '▾'}</span>
              </button>
              <div className="vs-filter-row">
                <div className="vs-search-field" ref={searchFieldRef}>
                  <input
                    type="search"
                    aria-label="Cerca gare"
                    placeholder="Squadra, numero gara, campionato…"
                    value={filters.query}
                    onFocus={() => setSearchMenuOpen(true)}
                    onChange={e => {
                      updateFilters({ ...filters, query: e.target.value })
                      setSelectedHistoryIds([])
                      setSearchMenuOpen(true)
                    }}
                  />
                  {searchMenuOpen && (
                    <div className="vs-search-dropdown" role="listbox" aria-label="Risultati ricerca gare">
                      {searchResults.length ? (
                        searchResults.map(m => (
                          <button
                            key={m.id}
                            type="button"
                            className="vs-search-option"
                            onMouseDown={e => e.preventDefault()}
                            onClick={() => {
                              const value = [m.team, m.opponent, matchHeading(m), m.date].filter(Boolean).join(' ')
                              updateFilters({ ...filters, query: value })
                              setSelectedHistoryIds([])
                              setSearchMenuOpen(false)
                            }}
                          >
                            <span className="vs-search-option-title">{m.team} vs {m.opponent}</span>
                            <span className="vs-search-option-meta">{m.date} · {matchHeading(m)}</span>
                          </button>
                        ))
                      ) : (
                        <div className="vs-search-empty">Nessuna gara trovata</div>
                      )}
                    </div>
                  )}
                </div>
                {[['championship', 'Campionato', championshipOptions(matches)], ['team', 'Squadra', teamOptions(matches)]].map(([key, label, options]) => (
                  <select key={key} aria-label={label} value={filters[key]} onChange={e => { updateFilters({ ...filters, [key]: e.target.value }); setSelectedHistoryIds([]) }}>
                    <option value="">{key === 'team' ? 'Tutte le squadre' : 'Tutti i campionati'}</option>
                    {options.map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                ))}
                {hasActiveFilters(filters) && (
                  <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary" onClick={() => { updateFilters(emptyFilters); setSelectedHistoryIds([]); setSearchMenuOpen(false) }}>Azzera filtri</button>
                )}
              </div>
              {hasActiveFilters(filters) && (
                <p className="vs-filter-note" role="status">
                  {filteredMatches.length} {filteredMatches.length === 1 ? 'gara trovata' : 'gare trovate'} su {matches.length}.{activeTab === 'analysis' ? ' L’analisi aggregata usa le gare filtrate della squadra scelta.' : ''}
                </p>
              )}
              {!filteredMatches.length && <p className="vs-filter-note">Nessuna gara corrisponde ai filtri.</p>}
            </section>
  )

  return (
    <div>
      <a href="#contenuto" className="vs-skip-link">Vai al contenuto</a>
      {/* 1. TOP BAR CONTRACT */}
      <MainNav activeTab={activeTab} setActiveTab={setActiveTab} />

      {/* Hidden file pickers */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) leaveDraft(() => readPdfFile(file))
          e.target.value = ''
        }}
      />
      <input
        ref={backupInputRef}
        type="file"
        accept=".zrv,.json,.zip,application/vnd.referto-volley+zip,application/zip,application/json"
        hidden
        onChange={(e) => {
          if (e.target.files?.[0]) importArchive(e.target.files[0])
          e.target.value = ''
        }}
      />

      <LeaveDraftDialog request={leaveRequest} draft={draft} onStay={stayOnDraft} onLeave={confirmLeave} />

      <main id="contenuto" className="vs-shell" tabIndex={-1}>
        <UpdateNotice />
        {/* Introduzione solo nella home; intestazione compatta durante la verifica. */}
        {draft && activeTab === 'reports' ? (
          <section className="vs-hero-compact">
            <div className="vs-hero-compact-inner">
              <div>
                <div className="vs-eyebrow" style={{ marginBottom: '0.2rem' }}>Analisi del referto di gara</div>
                <h1 className="vs-hero-compact-title">
                  {draft.isManual ? 'Compilazione manuale della gara' : 'Verifica referto e rotazioni'}
                  {draft.team && draft.opponent && (
                    <span style={{ fontWeight: 500, color: 'var(--vs-muted)', marginLeft: '0.65rem', fontSize: '1.05rem' }}>
                      ({draft.team} vs {draft.opponent})
                    </span>
                  )}
                </h1>
              </div>
              <button
                type="button"
                className="vs-btn vs-btn-sm vs-btn-secondary"
                onClick={() => leaveDraft(closeDraft)}
              >
                ← Annulla e torna alla selezione
              </button>
            </div>
          </section>
        ) : activeTab === 'reports' && matches.length > 0 ? (
          <h1 className="vs-page-title">Il rendimento della squadra attraverso il referto di gara</h1>
        ) : activeTab === 'reports' && !loading ? (
          <section className="vs-hero">
            <div className="vs-eyebrow">Analisi del referto di gara</div>
            <h1 className="vs-hero-title">Il rendimento della squadra attraverso il referto di gara</h1>
            <p className="vs-hero-lead">
              Referto Volley permette di analizzare i dati contenuti nel referto di gara della pallavolo e di osservare il rendimento della squadra nelle diverse rotazioni e nelle fasi break point e cambio palla.
            </p>
          </section>
        ) : null}

        {/* NOTICES */}
        {error && (
          <div className="vs-notice vs-notice-error" role="alert">
            <span>{error}</span>
            <button type="button" className="vs-notice-close" onClick={() => setError('')} aria-label="Chiudi avviso">
              ×
            </button>
          </div>
        )}

        {message && (
          <div className="vs-notice" role="status">
            <span>{message}</span>
            <button type="button" className="vs-notice-close" onClick={() => setMessage('')} aria-label="Chiudi messaggio">
              ×
            </button>
          </div>
        )}

        {loading && <p>Caricamento archivio locale in corso…</p>}

        {activeTab !== 'reports' && activeTab !== 'info' && activeTab !== 'faq' && !draft && matches.length > 0 && filterBar}

        {/* TAB 1: REFERTI DI GARA */}
        {activeTab === 'reports' && (
          <section>
            {/* If there is a draft being reviewed, show the verification form */}
            {draft && (
              <DraftReviewCard
                key={draft.id}
                draft={draft}
                setDraft={setDraft}
                onCancel={() => leaveDraft(closeDraft)}
                onSave={saveDraft}
                onAddSet={addSetToDraft}
                onRemoveSet={removeLastSetFromDraft}
                busy={busy}
              />
            )}

            {/* Dropzone Uploader (nascosto se stiamo compilando un draft per mantenere il focus) */}
            {!draft && (
              <div
                className="vs-dropzone"
                onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('dragover'); }}
                onDragLeave={(e) => { e.currentTarget.classList.remove('dragover'); }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.currentTarget.classList.remove('dragover');
                  if (e.dataTransfer.files?.[0]) readPdfFile(e.dataTransfer.files[0]);
                }}
                onClick={() => { if (fileInputRef.current) fileInputRef.current.click(); }}
              >
                <div className="vs-dropzone-icon">↑</div>
                <h2 className="vs-dropzone-title">Carica un referto di gara (PDF)</h2>
                <p className="vs-dropzone-text">
                  <span className="vs-mouse-only">Trascina qui il file PDF oppure clicca per selezionarlo.</span>
                  <span className="vs-touch-only">Tocca per scegliere il file PDF del referto.</span>
                </p>
                <div className="vs-dropzone-actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="vs-btn vs-btn-primary"
                    disabled={busy}
                    onClick={() => { if (fileInputRef.current) fileInputRef.current.click(); }}
                  >
                    {busy ? 'Lettura in corso…' : 'Seleziona file PDF'}
                  </button>
                  <button
                    type="button"
                    className="vs-btn vs-btn-secondary"
                    disabled={busy}
                    onClick={() => leaveDraft(startManualEntry)}
                  >
                    Compila manualmente
                  </button>
                </div>
                {busy && progressNotice && (
                  <p className="vs-dropzone-notice" role="note">{progressNotice}</p>
                )}
                {busy && progressLog.length > 0 && <ImportLog log={progressLog} />}
                {busy && progress && (
                  <p className="vs-dropzone-progress" role="status" aria-live="polite">{progress}</p>
                )}
                <div style={{ marginTop: '1rem', fontSize: '0.82rem', color: 'var(--vs-muted)' }}>
                  <span>Sono supportati i modelli PDF dei software prodotti da {supportedSoftwareList()}. I referti TieBreakTech hanno una lettura meno affidabile: i dati vanno controllati.</span>
                </div>
              </div>
            )}

            {/* List of uploaded PDF reports */}
            <div className="vs-card">
              <div className="vs-card-header">
                <div>
                  <h2 className="vs-card-title">Referti salvati nell’archivio locale</h2>
                  <p className="vs-card-subtitle">
                    I PDF originali e i dati estratti sono salvati su questo dispositivo.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="vs-btn vs-btn-sm vs-btn-secondary" style={{ cursor: 'default' }}>
                    {matches.length} referti archiviati
                  </span>
                  <button
                    type="button"
                    className="vs-btn vs-btn-sm vs-btn-secondary"
                    disabled={!matches.length || busy}
                    title="Scarica un file .zrv con tutte le gare, i PDF originali e le tabelle CSV, riutilizzabile su altri dispositivi e programmi. Per esportarne solo alcune, selezionale nell’elenco."
                    onClick={() => exportBackup()}
                  >
                    Esporta tutto (.zrv)
                  </button>
                  <button
                    type="button"
                    title="Apri un file .zrv (o un vecchio backup .json): tutte le gare vengono verificate e aggiunte all’archivio locale, senza estrarre nulla. Serve anche a ripristinare un archivio."
                    className="vs-btn vs-btn-sm vs-btn-secondary"
                    disabled={busy}
                    onClick={() => { if (backupInputRef.current) backupInputRef.current.click() }}
                  >
                    Importa archivio
                  </button>
                </div>
              </div>
              <SyncCard />

              {!matches.length ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--vs-muted)' }}>
                  <p style={{ margin: '0 0 1rem' }}>Nessun referto caricato al momento.</p>
                  <button
                    type="button"
                    className="vs-btn vs-btn-sm vs-btn-primary"
                    onClick={() => leaveDraft(startManualEntry)}
                  >
                    Compila una gara manualmente
                  </button>
                </div>
              ) : (
                <>
                {(() => {
                  const chosen = matches.filter(m => exportIds.includes(m.id))
                  return chosen.length > 0 && (
                    <div className="vs-selection-bar">
                      <span>✓ {chosen.length} {chosen.length === 1 ? 'referto selezionato' : 'referti selezionati'}</span>
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button type="button" className="vs-btn vs-btn-sm vs-btn-primary" disabled={busy} onClick={() => exportBackup(chosen)}>
                          Esporta {chosen.length} {chosen.length === 1 ? 'referto' : 'referti'} (.zrv)
                        </button>
                        <DeleteSelected count={chosen.length} noun={['referto', 'referti']} busy={busy}
                          onDelete={async () => { if (await deleteMatches(chosen.map(m => m.id))) setExportIds([]) }} />
                        <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary" onClick={() => setExportIds([])}>
                          Deseleziona tutti
                        </button>
                      </div>
                    </div>
                  )
                })()}
                {filterBar}
                <datalist id="vs-championships">
                  {championshipOptions(matches).map(name => <option key={name} value={name} />)}
                </datalist>
                <ScrollableTable>
                  <table className="vs-table vs-reports-table">
                    <thead>
                      <tr>
                        <th style={{ width: '2.5rem' }}>
                          <input
                            type="checkbox"
                            aria-label="Seleziona tutti i referti (per esportarli o eliminarli)"
                            title="Seleziona tutti i referti (per esportarli o eliminarli)"
                            checked={filteredMatches.length > 0 && filteredMatches.every(m => exportIds.includes(m.id))}
                            onChange={event => setExportIds(event.target.checked ? filteredMatches.map(m => m.id) : [])}
                          />
                        </th>
                        <SortHeader column="date" sort={reportSort} onSort={setReportSort}>Data</SortHeader>
                        <SortHeader column="match" sort={reportSort} onSort={setReportSort}>Gara</SortHeader>
                        <SortHeader column="championship" sort={reportSort} onSort={setReportSort} className="vs-reports-championship">Campionato</SortHeader>
                        <SortHeader column="result" sort={reportSort} onSort={setReportSort}>Risultato</SortHeader>
                        <th><span className="vs-sr-only">Operazioni</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortMatches(filteredMatches, reportSort).map((m) => (
                          <tr key={m.id}>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Seleziona: ${m.team} vs ${m.opponent}`}
                                title="Seleziona (per esportare o eliminare)"
                                checked={exportIds.includes(m.id)}
                                onChange={() => setExportIds(ids => (ids.includes(m.id) ? ids.filter(id => id !== m.id) : [...ids, m.id]))}
                              />
                            </td>
                            <td className="tabular-nums vs-reports-date">{shortDate(m.date)}</td>
                            <td>
                              <MatchTeams match={m} onAnalyse={analyseMatch} />
                              <div className="vs-match-meta">
                                <span className="vs-match-meta-championship">
                                  <ChampionshipEdit match={m} listId="vs-championships" onChange={championship => updateMatch({ ...m, championship })} />
                                </span>
                                {[m.number ? `Gara n. ${m.number}` : '', m.location].filter(Boolean).map(text => <span key={text}>{text}</span>)}
                                {m.pdf && (
                                  <button type="button" className="vs-link-button" title={`Scarica ${m.fileName || 'il referto'}`} onClick={() => downloadScoresheet(m)}>referto gara</button>
                                )}
                              </div>
                              {m.notes?.trim() && (
                                <span className="vs-notes-preview" title={m.notes.trim()}>
                                  📝 {m.notes.trim().split('\n')[0]}
                                </span>
                              )}
                            </td>
                            <td className="vs-reports-championship">
                              <ChampionshipEdit match={m} listId="vs-championships" onChange={championship => updateMatch({ ...m, championship })} />
                              {m.event && <span className="vs-match-partials">{m.event}</span>}
                            </td>
                            <td className="tabular-nums"><MatchResult match={m} /></td>
                            <td className="num-cell">
                              <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                                {deleteConfirmId === m.id ? (
                                  <>
                                    <button
                                      type="button"
                                      className="vs-btn vs-btn-sm vs-btn-danger"
                                      onClick={() => {
                                        deleteMatch(m.id)
                                        setDeleteConfirmId(null)
                                      }}
                                    >
                                      Conferma
                                    </button>
                                    <button
                                      type="button"
                                      className="vs-btn vs-btn-sm vs-btn-secondary"
                                      onClick={() => setDeleteConfirmId(null)}
                                    >
                                      Annulla
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    className="vs-btn vs-btn-sm vs-btn-secondary"
                                    onClick={() => setDeleteConfirmId(m.id)}
                                  >
                                    Elimina
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollableTable>
                </>
              )}
            </div>
          </section>
        )}

        {/* TAB 2: ANALISI REFERTO */}
        {activeTab === 'analysis' && (
          <section>
            {/* Filter toolbar */}
            {matches.length > 0 && (
              <div className="vs-toolbar" style={{ flexWrap: 'wrap', gap: '1rem', alignItems: 'center', justifyContent: 'space-between' }}>
                <div className="vs-toolbar-group" style={{ flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
                  <label className="vs-select-wrap">
                    <span>Squadra analizzata:</span>
                    <select
                      value={activeTeam}
                      onChange={(e) => {
                        setSelectedTeam(e.target.value)
                        setSelectedMatchId('all')
                        setShowMatchPicker(false)
                      }}
                    >
                      {teams.map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                      {invertedView && !teams.includes(activeTeam) && (
                        <option value={activeTeam}>{activeTeam} (vista invertita)</option>
                      )}
                    </select>
                  </label>

                  <label className="vs-select-wrap">
                    <span>Gara:</span>
                    <select
                      value={selectedMatchId}
                      onChange={(e) => {
                        // leaving the inverted view: the other matches listed are the ones of the team shown
                        if (invertedView && teams.includes(invertedView.team)) setSelectedTeam(invertedView.team)
                        setSelectedMatchId(e.target.value)
                        if (e.target.value !== 'custom') setShowMatchPicker(false)
                      }}
                    >
                      {invertedView && (
                        <option value={invertedView.id}>
                          {invertedView.date} vs {invertedView.opponent} ({resultStr(invertedView)}) · vista invertita
                        </option>
                      )}
                      {/* Mostra prima l'ultima gara caricata o salvata */}
                      {!invertedView && (() => {
                        const latest = teamMatches.find(m => m.id === latestMatchId)
                        if (!latest) return null
                        return (
                          <option value={latest.id}>
                            ★ Ultima gara: {latest.date} vs {latest.opponent} ({resultStr(latest)}) · {matchHeading(latest)}
                          </option>
                        )
                      })()}
                      <option value="all">Tutte le gare aggregate ({teamMatches.length})</option>
                      {selectedMatchIds.length > 1 && (
                        <option value="custom">Gare selezionate ({selectedMatchIds.length} gare)</option>
                      )}
                      {sortedTeamMatches.map(m => {
                        if (latestMatchId && m.id === latestMatchId) return null
                        return (
                          <option key={m.id} value={m.id}>
                            {m.date} vs {m.opponent} ({resultStr(m)}) · {matchHeading(m)}
                          </option>
                        )
                      })}
                    </select>
                  </label>

                  <button
                    type="button"
                    className={`vs-btn vs-btn-sm ${showMatchPicker || selectedMatchId === 'custom' ? 'vs-btn-primary' : 'vs-btn-secondary'}`}
                    onClick={() => setShowMatchPicker(!showMatchPicker)}
                    title="Seleziona e combina più gare da aggregare"
                  >
                    ☑ Scegli gare da aggregare {selectedMatchId === 'custom' && selectedMatchIds.length > 0 ? `(${selectedMatchIds.length})` : ''}
                  </button>
                </div>

                <div className="vs-toolbar-export" style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                  <div className="vs-metadata-line">
                    <span>{visibleMatches.length} {visibleMatches.length === 1 ? 'gara nella selezione' : 'gare nella selezione'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{visibleMatches.reduce((acc, m) => acc + m.sets.length, 0)} set analizzati</span>
                  </div>

                  <button
                    type="button"
                    className="vs-btn vs-btn-primary"
                    disabled={exportingPdf || !aggregatedAnalysis?.rows}
                    onClick={() => exportToPdf()}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                  >
                    <PdfIcon size={18} />
                    {exportingPdf ? 'Esportazione in corso…' : 'Esporta report PDF'}
                  </button>
                  <button
                    type="button"
                    className="vs-btn vs-btn-secondary"
                    disabled={exportingPdf || !aggregatedAnalysis?.rows}
                    title="PDF di poche pagine: riepilogo, grafici e le sei rotazioni a confronto"
                    onClick={() => exportToPdf(true)}
                  >
                    Report breve
                  </button>
                  <PrintToggle checked={includeInPdf('glossary')} onChange={value => setIncludeInPdf('glossary', value)} label="Glossario nel PDF" printing={exportingPdf} />
                </div>
              </div>
            )}

            {/* Pannello selezione multipla gare per aggregazione */}
            {showMatchPicker && matches.length > 0 && (
              <div
                style={{
                  background: 'var(--vs-surface)',
                  border: '1px solid var(--vs-border)',
                  borderRadius: 'var(--vs-radius)',
                  padding: '1rem 1.25rem',
                  marginBottom: '1.25rem',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.04)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <strong style={{ fontSize: '0.95rem', color: 'var(--vs-heading)' }}>
                      Seleziona le gare di {activeTeam} da aggregare:
                    </strong>
                    <span style={{ fontSize: '0.82rem', color: 'var(--vs-muted)', marginLeft: '0.5rem' }}>
                      (le statistiche e i grafici si aggiornano sommando i turni delle gare scelte)
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="vs-btn vs-btn-sm vs-btn-secondary"
                      onClick={() => {
                        setSelectedMatchIds(teamMatches.map(m => m.id))
                        setSelectedMatchId('all')
                      }}
                    >
                      Tutte
                    </button>
                    <button
                      type="button"
                      className="vs-btn vs-btn-sm vs-btn-secondary"
                      onClick={() => {
                        setSelectedMatchIds([])
                        if (teamMatches[0]) setSelectedMatchId(teamMatches[0].id)
                      }}
                    >
                      Reimposta
                    </button>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.5rem' }}>
                  {teamMatches.map(m => {
                    const isChecked = selectedMatchId === 'all'
                      ? true
                      : selectedMatchId === 'custom'
                        ? selectedMatchIds.includes(m.id)
                        : selectedMatchId === m.id
                    return (
                      <label
                        key={m.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          fontSize: '0.86rem',
                          cursor: 'pointer',
                          padding: '0.4rem 0.6rem',
                          borderRadius: '0.4rem',
                          background: isChecked ? 'var(--vs-orange-soft)' : 'var(--vs-surface-2)',
                          border: isChecked ? '1px solid rgba(230, 81, 0, 0.3)' : '1px solid var(--vs-border)',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleMatchSelection(m.id)}
                        />
                        <span style={{ fontWeight: isChecked ? 600 : 400, color: 'var(--vs-heading)' }}>
                          {m.date} vs {m.opponent}{m.invertedView ? ' · vista invertita' : ''}
                          <small style={{ display: 'block' }}>{matchHeading(m)}</small>
                        </span>
                        <span style={{ fontSize: '0.78rem', color: 'var(--vs-muted)', marginLeft: 'auto' }}>
                          ({resultStr(m)})
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}

            {!matches.length ? (
              <div className="vs-card" style={{ textAlign: 'center', padding: '3.5rem 1.5rem' }}>
                <h1 style={{ fontSize: '1.4rem', marginBottom: '0.5rem' }}>Nessuna analisi disponibile</h1>
                <p style={{ color: 'var(--vs-muted)', maxWidth: '420px', margin: '0 auto 1.5rem' }}>
                  Carica un referto di gara in formato PDF per visualizzare l&apos;analisi automatica del rendimento per rotazione.
                </p>
                <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="vs-btn vs-btn-primary"
                    onClick={() => {
                      setActiveTab('reports')
                      if (fileInputRef.current) fileInputRef.current.click()
                    }}
                  >
                    Carica referto PDF
                  </button>
                  <button
                    type="button"
                    className="vs-btn vs-btn-secondary"
                    onClick={() => leaveDraft(startManualEntry)}
                  >
                    Compila manualmente
                  </button>
                </div>
              </div>
            ) : aggregatedAnalysis && aggregatedAnalysis.rows ? (
              <div ref={reportExportRef} className="vs-report-export-container">
                {/* Header per esportazione PDF / Stampa */}
                <div className="vs-export-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.35rem' }}>
                    <VolleyScoresheetLogo size={36} />
                    <span style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--vs-heading)', letterSpacing: '-0.02em' }}>
                      Analisi Referto Volley
                    </span>
                  </div>
                </div>

                {invertedView && (
                  <div className="vs-notice" role="status" style={{ flexWrap: 'wrap' }}>
                    <span>
                      Vista invertita: analisi dal punto di vista di <strong>{invertedView.team}</strong>. La gara resta salvata nell’archivio con {invertedView.opponent} come squadra analizzata.
                    </span>
                    {!exportingPdf && (
                      <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary" onClick={closeInvertedView}>
                        Torna a {invertedView.opponent}
                      </button>
                    )}
                  </div>
                )}

                {/* Blocco Squadra analizzata / Info gara o aggregato */}
                {isSingleMatch && visibleMatches[0] ? (
                  <div
                    className="vs-match-info"
                    style={{
                      background: 'var(--vs-surface)',
                      border: '1px solid var(--vs-border)',
                      borderRadius: 'var(--vs-radius)',
                      padding: '0.85rem 1.25rem',
                      marginBottom: '1.25rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '1rem',
                      flexWrap: 'wrap',
                      fontSize: '0.86rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                      <h1 style={{ margin: 0, fontFamily: 'inherit', fontWeight: 700, fontSize: '1rem', letterSpacing: 'normal', color: 'var(--vs-heading)' }}>
                        {visibleMatches[0].team} vs {visibleMatches[0].opponent}
                      </h1>
                      <span style={{ color: 'var(--vs-muted)' }}>
                        📅 {visibleMatches[0].date.slice(8)}/{visibleMatches[0].date.slice(5, 7)}/{visibleMatches[0].date.slice(0, 4)}
                      </span>
                      <span>{matchHeading(visibleMatches[0])}</span>
                      {(visibleMatches[0].location || visibleMatches[0].venue) && (
                        <span style={{ color: 'var(--vs-muted)' }}>
                          📍 {[visibleMatches[0].location, visibleMatches[0].venue].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {visibleMatches[0].referees?.first && (
                        <span style={{ color: 'var(--vs-muted)' }}>
                          👨‍⚖️ 1° Arb: {visibleMatches[0].referees.first} {visibleMatches[0].referees.scorer ? `(Segn: ${visibleMatches[0].referees.scorer})` : ''}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="vs-btn vs-btn-sm vs-btn-secondary"
                        title="Modifica nomi, numeri e dettagli della gara"
                        onClick={() => leaveDraft(() => {
                          openDraft(savedMatch(visibleMatches[0]))
                          setActiveTab('reports')
                        })}
                      >
                        ✏️ Modifica {isFemaleAnalysis ? 'atlete' : 'atleti'} / gara
                      </button>
                      <button
                        type="button"
                        className="vs-btn vs-btn-sm vs-btn-secondary"
                        title={invertedView ? `Torna all’analisi di ${visibleMatches[0].opponent}, come salvata` : 'Mostra l’analisi dal punto di vista della squadra avversaria (la gara salvata non cambia)'}
                        onClick={() => viewInverted(visibleMatches[0])}
                      >
                        ⇄ Analizza {visibleMatches[0].opponent}
                      </button>
                      <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--vs-orange-ink)', fontSize: '0.95rem' }}>
                        Risultato: {resultStr(visibleMatches[0])} ({visibleMatches[0].sets.map(s => `${s.scoreOwn}-${s.scoreOther}`).join(', ')})
                      </span>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      background: 'var(--vs-surface)',
                      border: '1px solid var(--vs-border)',
                      borderRadius: 'var(--vs-radius)',
                      padding: '0.85rem 1.25rem',
                      marginBottom: '1.25rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '1rem',
                      flexWrap: 'wrap',
                      fontSize: '0.88rem',
                    }}
                  >
                    <div>
                      <h1 style={{ margin: '0 0 0.2rem', fontFamily: 'inherit', fontWeight: 700, fontSize: '1rem', letterSpacing: 'normal', color: 'var(--vs-heading)' }}>
                        Analisi aggregata: {activeTeam}
                      </h1>
                      <div className="vs-metric-detail">{[...new Set(visibleMatches.map(matchHeading).filter(Boolean))].join(' / ')}</div>
                      <span style={{ color: 'var(--vs-muted)' }}>
                        {visibleMatches.length} gare analizzate · {visibleMatches.reduce((acc, m) => acc + m.sets.length, 0)} set complessivi
                      </span>
                      {visibleMatches.some(m => m.invertedView) && (
                        <span style={{ display: 'block', color: 'var(--vs-muted)' }}>
                          {visibleMatches.filter(m => m.invertedView).length === 1 ? 'Una gara è salvata' : `${visibleMatches.filter(m => m.invertedView).length} gare sono salvate`} con l’avversaria come squadra analizzata: qui {visibleMatches.filter(m => m.invertedView).length === 1 ? 'è letta' : 'sono lette'} dal punto di vista di {activeTeam}, l’archivio non cambia.
                        </span>
                      )}
                    </div>
                    <span className="tabular-nums" style={{ fontWeight: 800, color: 'var(--vs-orange-ink)', fontSize: '1.05rem' }}>
                      {formatWins(aggregatedAnalysis.wins, visibleMatches.length)}
                    </span>
                  </div>
                )}

                {visibleMatches.some(m => m.notes?.trim()) && (
                  <div className="vs-notes-box">
                    <strong>Osservazioni dal referto</strong>
                    {visibleMatches.filter(m => m.notes?.trim()).map(m => (
                      <p key={m.id}>
                        {!isSingleMatch && <span className="vs-notes-match">{m.team} vs {m.opponent} · {m.date.split('-').reverse().join('/')}: </span>}
                        {m.notes.trim()}
                      </p>
                    ))}
                  </div>
                )}

                {/* Sections of the analysis as tabs (one at a time on screen; all of them in the PDF) */}
                {!exportingPdf && <AnalysisTabs tabs={analysisTabs} active={currentAnalysisTab} onChange={setAnalysisTab} />}

                {inTab('summary') && <>
                <RotationGapsNotice gaps={gaps} printing={exportingPdf} onChoose={chooseSetters}
                  matchName={isSingleMatch ? null : m => `${m.opponent} ${shortDate(m.date)}`} />
                {/* Metric Cards */}
                <GlossaryDetails />

                {!exportingPdf && <div className="vs-print-toggle-row">{printToggle('summary')}</div>}
                {inReport('summary') && <div className="vs-metrics-grid">
                  {isSingleMatch && (
                    <div className="vs-metric-card accent-neutral">
                      <span className="vs-metric-label">Durata gara</span>
                      <strong className="vs-metric-value">{formatDuration(totalDurationMinutes)}</strong>
                      <span className="vs-metric-detail">
                        {visibleMatches[0].sets
                          .map((set, index) => `Set ${index + 1}: ${formatDuration(set.durationMinutes)}`)
                          .join(' · ')}
                      </span>
                    </div>
                  )}

                  <div className="vs-metric-card accent-neutral">
                    <span className="vs-metric-label">Numero {isFemaleAnalysis ? 'atlete coinvolte' : 'atleti coinvolti'}</span>
                    <strong className="vs-metric-value">{aggregatedAnalysis.athletesInvolved}</strong>
                    <span className="vs-metric-detail">ingressi in campo univoci</span>
                  </div>

                  <div className="vs-metric-card accent-navy">
                    <span className="vs-metric-label">Punti fatti</span>
                    <strong className="vs-metric-value">{aggregatedAnalysis.scored}</strong>
                    <span className="vs-metric-detail">totale punti realizzati nei set</span>
                  </div>

                  <div className="vs-metric-card accent-teal">
                    <span className="vs-metric-label">Punti subiti</span>
                    <strong className="vs-metric-value">{aggregatedAnalysis.conceded}</strong>
                    <span className="vs-metric-detail">totale punti realizzati dall’avversaria</span>
                  </div>

                  <div className="vs-metric-card accent-neutral">
                    <span className="vs-metric-label">Fatti-Subiti</span>
                    <strong
                      className="vs-metric-value"
                      style={{
                        color: (aggregatedAnalysis.scored - aggregatedAnalysis.conceded) >= 0 ? 'var(--vs-heading)' : 'var(--vs-negative-text)',
                      }}
                    >
                      {(aggregatedAnalysis.scored - aggregatedAnalysis.conceded) > 0 ? '+' : ''}
                      {aggregatedAnalysis.scored - aggregatedAnalysis.conceded}
                    </strong>
                    <span className="vs-metric-detail">indica la differenza fra i punti fatti e quelli subiti</span>
                  </div>

                  <div className="vs-metric-card accent-bp">
                    <span className="vs-metric-label">Punti in fase break point (BP) <InfoTip id="bp" /></span>
                    <strong className="vs-metric-value">{aggregatedAnalysis.breakPoints ?? '–'}</strong>
                    <span className="vs-metric-detail">punti conquistati dalla squadra mentre è al servizio</span>
                  </div>

                  <div className="vs-metric-card accent-cp">
                    <span className="vs-metric-label">Punti conquistati in fase cambio palla (CP) <InfoTip id="cp" /></span>
                    <strong className="vs-metric-value">{aggregatedAnalysis.reception.pointsInReception}</strong>
                    <span className="vs-metric-detail">punti conquistati dalla squadra mentre è in ricezione</span>
                  </div>

                  <div className="vs-metric-card accent-cp">
                    <span className="vs-metric-label">Rally in ricezione per cambio palla</span>
                    <strong className="vs-metric-value">
                      {aggregatedAnalysis.reception.meanRallies === null ? '–' : fmt(aggregatedAnalysis.reception.meanRallies)}
                    </strong>
                    <span className="vs-metric-detail">
                      media dei rally in ricezione, compreso quello che riconquista il servizio
                    </span>
                    <span className="vs-metric-detail">
                      {aggregatedAnalysis.reception.meanLost === null ? '–' : fmt(aggregatedAnalysis.reception.meanLost)} punti subiti in media in fase cambio palla prima di riconquistare il servizio
                      {' · '}{aggregatedAnalysis.reception.completed} cambi palla ottenuti
                    </span>
                    <span className="vs-metric-detail">
                      Escluse le fasi terminate senza cambio palla a fine set
                    </span>
                  </div>
                </div>}

                {/* Charts Grid */}
                {!exportingPdf && <div className="vs-print-toggle-row">{printToggle('charts')}</div>}
                {inReport('charts') && <div className="vs-charts-grid">
                  <Chart
                    title="Rendimento per rotazione (P1–P6)"
                    subtitle="Punti in fase break point vs punti subiti in fase cambio palla"
                    option={rotationOption}
                    empty={gaps?.empty ? 'Rotazioni non determinate: manca l’indicazione di chi palleggia.' : ''}
                  />
                  <Chart
                    title={isSingleMatch ? 'Punti per set' : 'Andamento gare'}
                    subtitle={isSingleMatch ? 'Punteggio parziale set per set' : 'Punti totali fatti e subiti per incontro'}
                    option={trendOption}
                  />
                </div>}

                </>}

                {/* Rotations Table */}
                {inTab('rotations') && inReport('rotations') && <><div className="vs-card">
                  <div className="vs-card-header">
                    <div>
                      <h2 className="vs-card-title">Le sei rotazioni a confronto</h2>
                      <p className="vs-card-subtitle">
                        BP = fase break point (squadra al servizio) · CP = fase cambio palla (squadra in ricezione).
                        TT = turni totali · MP = media punti per turno: conquistati in BP, subiti in CP.
                        % punti BP = quota dei punti in fase break point della rotazione sul totale in fase break point.
                      </p>
                    </div>
                    {printToggle('rotations')}
                  </div>

                  <ScrollableTable className="vs-table-wrap vs-rotations-wrap">
                    <table className="vs-table vs-rotations-table">
                      <thead>
                        <tr>
                          <th>Rotazione</th>
                          <th className="num-cell-header" title="MP BP meno MP CP: differenza tra le medie delle due fasi">Differenza MP</th>
                          <th className="num-cell-header" title="Turni totali in fase break point">TT BP</th>
                          <th className="num-cell-header" title="Punti conquistati dalla squadra mentre è al servizio">Punti BP</th>
                          <th className="num-cell-header" title="Media punti conquistati per turno in fase break point">MP BP</th>
                          <th className="num-cell-header" title="Quota dei punti in fase break point della rotazione sul totale in fase break point">% punti BP</th>
                          <th className="num-cell-header" title="Turni totali in fase cambio palla">TT CP</th>
                          <th className="num-cell-header" title="Punti subiti in fase cambio palla: punti dell’avversario mentre la squadra è in ricezione">Punti subiti CP</th>
                          <th className="num-cell-header" title="Media punti subiti per turno in fase cambio palla">MP CP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {aggregatedAnalysis.rows.map((r) => {
                          // no turn observed: the averages do not exist, and with no rotation at all neither do the counts
                          const count = value => (gaps?.empty ? '–' : fmt(value))
                          const mean = (value, turns) => (turns ? fmt(value) : '–')
                          const diff = r.turns && r.concededTurns ? r.mean - r.concededMean : null
                          return (
                            <tr key={r.rotation}>
                              <td>
                                <strong style={{ color: 'var(--vs-heading)', fontSize: '0.98rem' }}>P{r.rotation}</strong>
                              </td>
                              <td
                                className="num-cell"
                                style={{
                                  fontWeight: 700,
                                  color: diff > 0 ? 'var(--vs-orange-ink)' : diff < 0 ? 'var(--vs-negative-text)' : 'var(--vs-muted)',
                                }}
                              >
                                {diff === null ? '–' : `${diff > 0 ? '+' : ''}${fmt(diff)}`}
                              </td>
                              <td className="num-cell">{count(r.turns)}</td>
                              <td className="num-cell" style={{ fontWeight: 600 }}>{count(r.points)}</td>
                              <td className="num-cell">{mean(r.mean, r.turns)}</td>
                              <td className="num-cell">{gaps?.empty ? '–' : `${fmt(r.share)}%`}</td>
                              <td className="num-cell">{count(r.concededTurns)}</td>
                              <td className="num-cell">{count(r.conceded)}</td>
                              <td className="num-cell">{mean(r.concededMean, r.concededTurns)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </ScrollableTable>

                  <p style={{ fontSize: '0.82rem', color: 'var(--vs-muted)', margin: '1rem 0 0' }}>
                    Il punto che riconquista il servizio appartiene alla fase cambio palla e viene escluso dai punti in fase break point.
                    <strong>P1–P6</strong> è la posizione del palleggiatore effettivo, ricostruita rally per rally con sostituzioni e doppi cambi.
                    La differenza MP è la media punti conquistati in BP meno la media punti subiti in CP; non misura l’efficienza dei singoli fondamentali.
                  </p>
                </div>

                <p className="vs-flow-footnote">TT conta i tratti continui di turno con la stessa P effettiva; un cambio di P divide il turno. I turni senza rally osservati non sono conteggiati.</p>
                {aggregatedAnalysis.excludedRallies > 0 && <p className="vs-flow-notice">{aggregatedAnalysis.excludedRallies} rally esclusi dal rendimento per rotazione perché la P non è determinata.</p>}
                </>}
                {inTab('rotations') && visibleMatches.length === 1 && (
                  <CourtAnalysis
                    key={`${visibleMatches[0].id}-rotations`}
                    part="rotations"
                    openSetters={settersRequest === visibleMatches[0].id}
                    onSettersOpened={() => setSettersRequest(null)}
                    match={visibleMatches[0]}
                    onUpdate={updateMatch}
                    printing={exportingPdf}
                    includeInPdf={includeInPdf}
                    printToggle={printToggle}
                  />
                )}
                {/* Confronto tra le squadre: only for a single match */}
                {inTab('teams') && isSingleMatch && visibleMatches[0] && inReport('teams') && (
                  <TeamComparison key={visibleMatches[0].id} match={visibleMatches[0]} printing={exportingPdf} printToggle={printToggle} />
                )}
                {/* Andamento della gara: only for a single match, right after the rotation table */}
                {inTab('flow') && isSingleMatch && visibleMatches[0] && !exportingPdf && <div className="vs-print-toggle-row">{printToggle('flow')}</div>}
                {inTab('flow') && isSingleMatch && visibleMatches[0] && inReport('flow') && (
                  <MatchFlow match={visibleMatches[0]} female={isFemaleAnalysis} printing={exportingPdf} />
                )}

                {inTab('athletes') && inReport('athletes') && <div className="vs-card">
                  <div className="vs-card-header">
                    <div>
                      <h2 className="vs-card-title">{isFemaleAnalysis ? 'Atlete entrate' : 'Atleti entrati'}</h2>
                      <p className="vs-card-subtitle">
                        Dati ricavati dalle formazioni e dai turni registrati: i punti in fase break point sono della squadra, non {isFemaleAnalysis ? 'della singola atleta' : 'del singolo atleta'}. Rally in campo, vinti e persi sono ricostruiti rally per rally con le sostituzioni del referto (uscite e rientri comprese): descrivono che cosa è successo alla squadra mentre l’atleta era in campo, non azioni tecniche {isFemaleAnalysis ? 'della singola atleta' : 'del singolo atleta'}. I servizi sono stimati dai progressivi dei turni e da chi occupava la posizione al servizio.
                      </p>
                    </div>
                    {printToggle('athletes')}
                  </div>
                  <AthletesTable matches={visibleMatches} female={isFemaleAnalysis} printing={exportingPdf} />
                </div>}
                {inTab('athletes') && visibleMatches.length === 1 && (
                  <CourtAnalysis
                    key={`${visibleMatches[0].id}-configurations`}
                    part="configurations"
                    match={visibleMatches[0]}
                    onUpdate={updateMatch}
                    printing={exportingPdf}
                    includeInPdf={includeInPdf}
                    printToggle={printToggle}
                  />
                )}

                {/* Glossary: only in the PDF / print, always the last block of the report */}
                {inReport('glossary') && <GlossaryPrintTable />}
              </div>
            ) : (
              <p>Errore nel calcolo dei dati della gara.</p>
            )}
          </section>
        )}

        {/* TAB 3: STORICO GARE */}
        {activeTab === 'history' && (
          <section>
            <div className="vs-card">
              <div className="vs-card-header">
                <div>
                  <h1 className="vs-card-title">Storico delle gare registrate</h1>
                  <p className="vs-card-subtitle">
                    Le gare salvate in questo browser su questo dispositivo. Esporta l’archivio (.zrv) per conservarle o trasferirle.
                  </p>
                  <details className="vs-archive-help">
                    <summary>Come conservare e trasferire l’archivio</summary>
                    <p>
                      Le gare sono salvate in questo browser o in questa app, su questo dispositivo: cancellando i dati del sito puoi perderle.
                      Per metterle al sicuro esporta un file .zrv, con gare, PDF originali e tabelle CSV, e riaprilo con «Importa archivio» qui o su un altro dispositivo.
                      Per tenere allineati più dispositivi, collega Google Drive, Dropbox o OneDrive da «Referti di gara». Trovi i dettagli in «Informazioni».
                    </p>
                  </details>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="vs-btn vs-btn-sm vs-btn-secondary"
                    disabled={!matches.length}
                    onClick={() => exportBackup()}
                  >
                    Esporta tutto (.zrv)
                  </button>
                  <button
                    type="button"
                    title="Apri un file .zrv (o un vecchio backup .json): tutte le gare vengono verificate e aggiunte all’archivio locale, senza estrarre nulla. Serve anche a ripristinare un archivio."
                    className="vs-btn vs-btn-sm vs-btn-secondary"
                    onClick={() => {
                      if (backupInputRef.current) backupInputRef.current.click()
                    }}
                  >
                    Importa archivio
                  </button>
                </div>
              </div>

              {!matches.length ? (
                <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--vs-muted)' }}>
                  <p style={{ margin: '0 0 1rem' }}>Lo storico è attualmente vuoto.</p>
                  <button
                    type="button"
                    className="vs-btn vs-btn-sm vs-btn-primary"
                    onClick={() => leaveDraft(startManualEntry)}
                  >
                    Compila una gara manualmente
                  </button>
                </div>
              ) : (
                <>
                  {selectedHistoryIds.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.75rem 1rem',
                        background: 'var(--vs-success-soft)',
                        border: '1px solid var(--vs-success-border)',
                        borderRadius: 'var(--vs-radius)',
                        marginBottom: '1rem',
                        flexWrap: 'wrap',
                        gap: '0.75rem',
                      }}
                    >
                      <div style={{ fontWeight: 600, color: 'var(--vs-success-strong)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span>✓ {selectedHistoryIds.length} {selectedHistoryIds.length === 1 ? 'gara selezionata' : 'gare selezionate'}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button
                          type="button"
                          className="vs-btn vs-btn-sm vs-btn-primary"
                          onClick={() => {
                            const selected = filteredMatches.filter(m => selectedHistoryIds.includes(m.id))
                            // the team that plays them all: where it is the opponent the match is read swapped
                            const team = commonTeam(selected)
                            if (selected.length && !team) {
                              setError('Per confrontare le rotazioni, seleziona gare in cui gioca la stessa squadra: nelle gare scelte non c’è una squadra presente in tutte.')
                              return
                            }
                            if (team) setSelectedTeam(team)
                            selectMatchesForAnalysis(selected.map(m => m.id), selected.filter(m => m.team !== team).map(m => m.id))
                          }}
                        >
                          📊 Analizza e aggrega {selectedHistoryIds.length} {selectedHistoryIds.length === 1 ? 'gara' : 'gare'}
                        </button>
                        <button
                          type="button"
                          className="vs-btn vs-btn-sm vs-btn-secondary"
                          disabled={busy}
                          onClick={() => exportBackup(matches.filter(m => selectedHistoryIds.includes(m.id)))}
                        >
                          Esporta {selectedHistoryIds.length} {selectedHistoryIds.length === 1 ? 'gara' : 'gare'} (.zrv)
                        </button>
                        <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary" disabled={busy}
                          title="Copia i conteggi delle rotazioni della squadra presente in tutte le gare, da incollare in MatchUp"
                          onClick={() => shareWithMatchup(matches.filter(m => selectedHistoryIds.includes(m.id)), 'string')}>
                          Copia per MatchUp
                        </button>
                        <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary" disabled={busy}
                          onClick={() => shareWithMatchup(matches.filter(m => selectedHistoryIds.includes(m.id)), 'file')}>
                          Salva per MatchUp (.json)
                        </button>
                        <DeleteSelected count={selectedHistoryIds.length} noun={['gara', 'gare']} busy={busy}
                          onDelete={async () => { if (await deleteMatches(selectedHistoryIds)) setSelectedHistoryIds([]) }} />
                        <button
                          type="button"
                          className="vs-btn vs-btn-sm vs-btn-secondary"
                          onClick={() => setSelectedHistoryIds([])}
                        >
                          Deseleziona tutte
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="vs-table-wrap vs-history-wrap">
                    <table className="vs-table vs-history-table">
                      <thead>
                        <tr>
                          <th style={{ width: '40px', textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={filteredMatches.length > 0 && filteredMatches.every(m => selectedHistoryIds.includes(m.id))}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedHistoryIds(filteredMatches.map(m => m.id))
                                else setSelectedHistoryIds([])
                              }}
                              aria-label="Seleziona tutte le gare per l'analisi"
                              title="Seleziona tutte le gare per l'analisi"
                            />
                          </th>
                          <th>Data</th>
                          <th>Incontro</th>
                          <th>Risultato</th>
                          <th className="num-cell-header">Operazioni</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortMatches(filteredMatches).map((m) => {
                          const day = m.date.slice(8)
                          const month = m.date.slice(5, 7)
                          const year = m.date.slice(0, 4)
                          const isChecked = selectedHistoryIds.includes(m.id)
                          return (
                            <tr key={m.id} className={isChecked ? 'selected' : undefined}>
                              <td className="vs-history-check" style={{ textAlign: 'center' }}>
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => {
                                    setSelectedHistoryIds(prev =>
                                      prev.includes(m.id) ? prev.filter(x => x !== m.id) : [...prev, m.id]
                                    )
                                  }}
                                  aria-label={`Seleziona gara ${m.team} vs ${m.opponent}`}
                                  title={`Seleziona gara ${m.team} vs ${m.opponent}`}
                                />
                              </td>
                              <td className="tabular-nums vs-history-date" style={{ fontWeight: 600 }}>{`${day}/${month}/${year}`}</td>
                              <td className="vs-history-match">
                                <MatchTeams match={m} onAnalyse={analyseMatch} />
                                <div className="vs-metric-detail">{matchHeading(m)}</div>
                                {(m.location || m.venue) && (
                                  <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--vs-muted)' }}>
                                    📍 {[m.location, m.venue].filter(Boolean).join(' · ')}
                                  </span>
                                )}
                                {m.referees?.first && (
                                  <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--vs-muted)' }}>
                                    👨‍⚖️ 1° Arb: {m.referees.first} {m.referees.scorer ? `· Segn: ${m.referees.scorer}` : ''}
                                  </span>
                                )}
                                {m.notes?.trim() && (
                                  <span className="vs-notes-preview" title={m.notes.trim()}>
                                    📝 {m.notes.trim().split('\n')[0]}
                                  </span>
                                )}
                              </td>
                              <td className="tabular-nums vs-history-result"><MatchResult match={m} /></td>
                              <td className="num-cell vs-history-actions">
                                <div style={{ display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    className="vs-btn vs-btn-sm vs-btn-secondary"
                                    onClick={() => leaveDraft(() => {
                                      openDraft(structuredClone(m))
                                      setActiveTab('reports')
                                      window.scrollTo({ top: 0, behavior: 'smooth' })
                                    })}
                                  >
                                    Modifica
                                  </button>
                                  {deleteConfirmId === m.id ? (
                                    <>
                                      <button
                                        type="button"
                                        className="vs-btn vs-btn-sm vs-btn-danger"
                                        onClick={() => {
                                          deleteMatch(m.id)
                                          setDeleteConfirmId(null)
                                        }}
                                      >
                                        Conferma
                                      </button>
                                      <button
                                        type="button"
                                        className="vs-btn vs-btn-sm vs-btn-secondary"
                                        onClick={() => setDeleteConfirmId(null)}
                                      >
                                        Annulla
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      className="vs-btn vs-btn-sm vs-btn-secondary"
                                      onClick={() => setDeleteConfirmId(m.id)}
                                    >
                                      Elimina
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

          </section>
        )}

        {/* TAB 4: INFORMAZIONI */}
        {activeTab === 'faq' && <Faq />}

        {activeTab === 'info' && (
          <InfoTabs tabs={[
            ['project', 'Il progetto', <>
            <SupportCard />

            <AboutProject />
            </>],
            ['how', 'Come funziona', <>
            <div className="vs-card">
              <h2 className="vs-card-title">Come funziona l’analisi</h2>
              <p>
                Carica un referto PDF compatibile oppure compila una gara manualmente. Prima di salvare, verifica squadre,
                nomi, palleggiatore, punteggi e turni registrati. Dai progressivi del referto l’applicazione ricava i punti
                nelle due fasi e li raggruppa per rotazione. Puoi consultare tabelle e grafici ed esportare il report in PDF.
              </p>
              <p>
                Il referto non indica quale fondamentale abbia prodotto ogni punto. Questi dati descrivono il rendimento
                della squadra nelle fasi di gioco e non misurano l’efficienza di attacco, ricezione, muro o altri fondamentali.
              </p>
            </div>

            <div className="vs-card">
              <h2 className="vs-card-title">Fase break point e fase cambio palla</h2>
              <p>
                <strong>Fase break point (BP)</strong>: la squadra è al servizio. I punti in fase break point sono
                i punti conquistati dalla squadra mentre è al servizio, qualunque sia il fondamentale che li ha prodotti.
              </p>
              <p>
                <strong>Fase cambio palla (CP)</strong>: la squadra è in ricezione. I punti subiti in fase cambio palla
                sono i punti conquistati dall’avversario mentre la squadra è in ricezione prima che riconquisti il servizio.
                Il punto che riconquista il servizio è invece un punto conquistato in fase cambio palla e non rientra nei punti in fase break point.
              </p>
              <ul>
                <li><strong>TT — turni totali</strong>: turni conteggiati nella fase indicata, BP o CP.</li>
                <li><strong>MP — media punti per turno</strong>: punti conquistati divisi per i turni in BP; punti subiti divisi per i turni in CP.</li>
                <li><strong>% punti BP</strong>: quota dei punti in fase break point della rotazione sul totale in fase break point.</li>
                <li><strong>Differenza MP</strong>: MP BP meno MP CP. Confronta le medie delle due fasi, non i punti totali della gara.</li>
              </ul>
              <p>
                La media dei rally in ricezione per cambio palla include il rally che riconquista il servizio.
                Questo indicatore esclude le fasi terminate a fine set senza riconquistare il servizio.
              </p>
            </div>

            <div className="vs-card">
              <h2 className="vs-card-title">Rotazioni P1–P6</h2>
              <p>
                P1–P6 indica la posizione del palleggiatore effettivo in ciascun rally: P1 in posto 1, P2 in posto 2,
                fino a P6 in posto 6. L’app la ricostruisce rally per rally da formazione iniziale, rotazioni, sostituzioni
                e rientri, per entrambe le squadre: può cambiare anche senza una rotazione, per esempio dopo un doppio cambio.
                La squadra in ricezione ruota solo quando conquista il cambio palla.
              </p>
              <p>
                Segna nell’elenco della squadra tutti i possibili palleggiatori (colonna &quot;p&quot;), anche della squadra avversaria.
                Se in campo ce n’è uno solo, l’app lo riconosce da sola. Se ce ne sono due o più contemporaneamente, il referto non
                dice chi palleggiava: l’app chiede di indicarlo per quel tratto di gara, e senza una risposta la P resta non
                determinata. I rally con P non determinata non vengono attribuiti a nessuna rotazione.
              </p>
              <p>
                Tabelle e grafici confrontano i punti in fase break point e i punti subiti in fase cambio palla per ciascuna rotazione.
              </p>
            </div>

            <div className="vs-card">
              <h2 className="vs-card-title">Analisi di più gare</h2>
              <p>
                Nella scheda Analisi referto puoi scegliere una gara, tutte le gare della squadra o una selezione.
                Puoi anche selezionare più gare della stessa squadra nello Storico. L’analisi aggregata somma punti e turni
                per rotazione e calcola le medie sui totali: non è la media semplice delle medie delle singole gare.
              </p>
            </div>
            </>],
            ['glossary', 'Glossario', <>
            <div className="vs-card" id="glossario">
              <h2 className="vs-card-title">Glossario</h2>
              <p className="vs-card-subtitle">
                Termini usati nelle analisi e nel report PDF. Rally, punto e punteggio sono concetti distinti:
                il rally è la sequenza di gioco, il punto è il suo esito, il punteggio è la somma dei punti.
              </p>
              <GlossaryList />
            </div>
            </>],
            ['download', 'Scarica e aggiornamenti', <>
            <DownloadSection />

            <UpdateSettings />
            </>],
            ['data', 'Dati, privacy e sincronizzazione', <>
            <PrivacyCard />
            <SyncInfoCard />
            </>],
          ]} />
        )}

        {/* FOOTER */}
        <footer className="vs-footer">
          <div>
            <strong>Referto Volley</strong> — Analisi e lettura referti di gara della pallavolo
            <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--vs-muted)', marginTop: '0.2rem' }}>
              Un progetto open source di {AUTHOR_NAME}, dall’idea del foglio Excel di Andrea Fortunati per l’analisi delle rotazioni.
            </span>
          </div>
          <div className="vs-footer-meta">
            <span>Analisi dei PDF sul dispositivo · Archivio locale tramite IndexedDB</span>
            <span style={{ display: 'block', fontSize: '0.8rem', marginTop: '0.2rem' }}>
              <ExternalLink href={PRIVACY_URL}>Privacy</ExternalLink>
              {' · '}
              <ExternalLink href={LICENSE_URL}>Licenza {LICENSE_SPDX}</ExternalLink>
              {' · '}
              <ExternalLink href={SOURCE_REPOSITORY_URL}>Codice sorgente</ExternalLink>
            </span>
            <span className="vs-footer-version">
              <ExternalLink href={releaseUrl(APP_VERSION)}>ver {APP_VERSION}</ExternalLink>
            </span>
          </div>
        </footer>
      </main>
    </div>
  )
}

// Subcomponent: Verification & Review Card for imported PDF or manual entry
function DraftReviewCard({ draft, setDraft, onCancel, onSave, onAddSet, onRemoveSet, busy }) {
  const inputId = useId()
  const [sourceUrl, setSourceUrl] = useState('')
  const rosterSectionRef = useRef(null)
  const saveActionRef = useRef(null)
  const warningsRef = useRef(null)
  const scrolledForDraftIdRef = useRef(null)
  const sideA = draft.sideA || (draft.selectedSide === 'B' ? draft.opponent : draft.team)
  const sideB = draft.sideB || (draft.selectedSide === 'B' ? draft.team : draft.opponent)

  useEffect(() => {
    if (!draft?.pdf) return
    const url = URL.createObjectURL(draft.pdf)
    setSourceUrl(url)
    return () => {
      URL.revokeObjectURL(url)
      setSourceUrl('')
    }
  }, [draft?.pdf])

  // Quando viene caricato un PDF o una gara, scorri fino ai dati da controllare o, se non ce ne sono, all'elenco atleti / atlete
  useEffect(() => {
    if (draft && !draft.isManual && draft.roster?.length > 0 && scrolledForDraftIdRef.current !== draft.id) {
      scrolledForDraftIdRef.current = draft.id
      const timer = setTimeout(() => {
        ;(warningsRef.current || rosterSectionRef.current)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 250)
      return () => clearTimeout(timer)
    }
  }, [draft])

  const validationErrors = useMemo(() => validateMatch(draft), [draft])

  // Sets of an imported or saved match with nothing to check start closed: their score is in the heading
  const setsToCheck = new Set([
    ...(draft.importWarnings || []).map(warning => warning.set),
    ...validationErrors.map(error => Number(/^Set (\d)/.exec(error)?.[1])),
  ])
  const [closedSets, setClosedSets] = useState(() => new Set(
    draft.isManual ? [] : draft.sets.map((_, index) => index).filter(index => !setsToCheck.has(index + 1))))
  const toggleSet = (index, open) => setClosedSets(current => {
    if (current.has(index) === !open) return current
    const next = new Set(current)
    if (open) next.delete(index)
    else next.add(index)
    return next
  })
  const allSetsOpen = draft.sets.every((_, index) => !closedSets.has(index))

  return (
    <div className="vs-card" style={{ borderColor: 'var(--vs-accent)' }}>
      <div className="vs-card-header">
        <div>
          <div className="vs-eyebrow">
            {draft.isManual ? 'Compilazione manuale della gara' : 'Verifica e conferma importazione'}
          </div>
          <h2 className="vs-card-title">{draft.fileName || 'Referto di gara'}</h2>
          <p className="vs-card-subtitle">
            Inserisci o verifica i dati delle squadre, i punteggi, i turni di battuta e il libero per ogni set.
          </p>
        </div>
        <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary" onClick={onCancel}>
          Annulla
        </button>
      </div>

      {draft.sourceFormat === 'TBT' && <TbtImportNotice />}

      <div className="vs-review-grid">
        {draft.isManual ? (
          <>
            <div className="vs-field">
              <label htmlFor={`${inputId}-team`}>Squadra analizzata (Casa / Principale)</label>
              <input
                id={`${inputId}-team`}
                type="text"
                placeholder="Es. Melodicy Spikers"
                value={draft.team}
                onChange={(e) => setDraft({ ...draft, team: e.target.value })}
              />
            </div>
            <div className="vs-field">
              <label htmlFor={`${inputId}-opponent`}>Squadra avversaria (Ospite)</label>
              <input
                id={`${inputId}-opponent`}
                type="text"
                placeholder="Es. Hollywood Blockers"
                value={draft.opponent}
                onChange={(e) => setDraft({ ...draft, opponent: e.target.value })}
              />
            </div>
            {draft.team && draft.opponent && (
              <div className="vs-field" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="vs-btn vs-btn-sm vs-btn-secondary"
                  title="Inverti quale delle due squadre analizzare"
                  onClick={() => {
                    setDraft(d => (swapTeams(d)))
                  }}
                >
                  ⇄ Inverti squadra analizzata
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="vs-field">
            <label htmlFor={`${inputId}-side`}>Squadra da analizzare</label>
            <select
              id={`${inputId}-side`}
              value={draft.selectedSide || 'A'}
              onChange={(event) => {
                if (event.target.value === (draft.selectedSide || 'A')) return
                setDraft(d => ({ ...swapTeams(d), selectedSide: event.target.value }))
              }}
            >
              <option value="A">{sideA} (squadra A)</option>
              <option value="B">{sideB} (squadra B)</option>
            </select>
          </div>
        )}

        {[['championship', 'Campionato / serie'], ['number', 'Numero gara']].map(([key, label]) => (
          <label className="vs-field" key={key}>
            <span>{label}</span>
            <input value={draft[key] || ''} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />
          </label>
        ))}
        <label className="vs-field">
          <span>Genere</span>
          <select value={draft.gender || ''} onChange={e => setDraft({ ...draft, gender: e.target.value })}>
            <option value="">Non indicata</option>
            <option>Maschile</option><option>Femminile</option>
          </select>
        </label>

        <div className="vs-field">
          <label htmlFor={`${inputId}-date`}>Data gara</label>
          <input
            id={`${inputId}-date`}
            type="date"
            value={draft.date}
            onChange={(e) => setDraft({ ...draft, date: e.target.value })}
          />
          {draft.isManual && (
            <span style={{ fontSize: '0.76rem', color: 'var(--vs-muted)', marginTop: '0.2rem' }}>
              Es. 20 / 02 / 2027
            </span>
          )}
        </div>

        <div className="vs-field">
          <label htmlFor={`${inputId}-location`}>Luogo / Città</label>
          <input
            id={`${inputId}-location`}
            type="text"
            placeholder="Es. Sanremo (IM)"
            value={draft.location || ''}
            onChange={(e) => setDraft({ ...draft, location: e.target.value })}
          />
        </div>

        <div className="vs-field">
          <label htmlFor={`${inputId}-venue`}>Impianto / Palestra</label>
          <input
            id={`${inputId}-venue`}
            type="text"
            placeholder="Es. Sanremo"
            value={draft.venue || ''}
            onChange={(e) => setDraft({ ...draft, venue: e.target.value })}
          />
        </div>

        {sourceUrl && (
          <div className="vs-field" style={{ justifyContent: 'flex-end' }}>
            <a
              href={sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="vs-btn vs-btn-secondary"
              style={{ fontSize: '0.85rem' }}
            >
              Apri PDF originale ↗
            </a>
          </div>
        )}
      </div>

      {draft.importWarnings?.length > 0 && (
        <div ref={warningsRef} style={{ scrollMarginTop: '5.5rem', margin: '1rem 0', padding: '0.85rem 1rem', background: 'var(--vs-warning-soft)', border: '1px solid var(--vs-warning-border)', borderRadius: '0.5rem', color: 'var(--vs-warning-ink)', fontSize: '0.85rem' }}>
          <strong>Dati del PDF da controllare:</strong> {draft.sourceFormat === 'TBT'
            ? 'alcuni valori non sono stati letti con certezza: l’app li ha ricavati dagli altri dati del referto, quando possibile. Confrontali con il PDF originale.'
            : 'alcuni valori non sono stati letti come previsto o non sono coerenti tra loro. L’app non li ha corretti: confrontali con il PDF originale.'}
          {draft.importWarnings.some(warning => warning.snippet) && (
            <span> Nei set trovi anche i valori da controllare, ciascuno accanto al ritaglio del referto.</span>
          )}
          <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.25rem' }}>
            {draft.importWarnings.filter(warning => !warning.snippet).map((warning, i) => (
              <li key={i}>
                {warning.set ? `Set ${warning.set}` : 'Referto'}{warning.team ? ` · ${warning.team}` : ''}: {warning.message}{warning.expected !== '' || warning.found !== '' ? ` Atteso: ${String(warning.expected)}; trovato: ${String(warning.found)}.` : ''}
                <span style={{ display: 'block', fontSize: '0.76rem', opacity: 0.8 }}>Zona del PDF: {warning.zone}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(draft.isManual || draft.roster?.length > 0) && (
        <div
          ref={rosterSectionRef}
          id="elenco-atleti-sezione"
          style={{
            display: 'block',
            marginBottom: '1.25rem',
            scrollMarginTop: '1.5rem',
          }}
        >
          {['roster', 'opponentRoster'].map(rosterKey => {
            const name = (rosterKey === 'roster' ? draft.team : draft.opponent) || 'Squadra'
            const roster = draft[rosterKey] || []
            const isFemale = isFemaleTeamOrMatch(draft, draft.team)
            const hasSetter = roster.map(rosterPlayer).some(isSetter)
            const editable = Boolean(draft.isManual)
            const rosterColumns = editable ? '4rem minmax(0, 1fr) 2.4rem 2rem' : '3.5rem minmax(0, 1fr) 2.4rem'
            const updateRoster = change => setDraft(draftValue => ({
              ...draftValue,
              [rosterKey]: change((draftValue[rosterKey] || []).map(rosterPlayer)),
            }))
            return (
            <div
              key={name}
              style={{
                padding: '0.85rem 1rem',
                background: 'var(--vs-surface-2)',
                border: '1px solid var(--vs-border)',
                borderRadius: '0.5rem',
              }}
            >
              <strong style={{ display: 'block', color: 'var(--vs-heading)', marginBottom: '0.35rem' }}>
                {isFemale ? 'Elenco atlete' : 'Elenco atleti'} — {name}
              </strong>
              <span style={{ fontSize: '0.82rem', color: 'var(--vs-muted)' }}>
                {editable
                  ? 'I numeri di maglia inseriti nella riga "Titolari" e nelle colonne "Libero" dei set vengono aggiunti qui automaticamente. Puoi correggere numeri e nomi, aggiungere o eliminare righe.'
                  : 'Nomi e numeri letti dal referto. Puoi correggere o completare i nomi prima di salvare.'}
              </span>

              {!editable && (
                <RosterGapsNotice missing={missingFromRoster(draft, rosterKey === 'roster' ? 'own' : 'other')}
                  onAdd={number => setDraft(draftValue => ({ ...draftValue, [rosterKey]: addToRoster(draftValue[rosterKey], number) }))} />
              )}

              <SetterSuggestion match={draft} team={rosterKey === 'roster' ? 'own' : 'other'}
                onApply={numbers => setDraft(draftValue => ({ ...draftValue, [rosterKey]: markSetters(draftValue[rosterKey], numbers) }))} />

              {/* Indicazione evidente per i palleggiatori */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  marginTop: '0.65rem',
                  marginBottom: '0.65rem',
                  padding: '0.65rem 0.95rem',
                  backgroundColor: 'var(--vs-orange-wash)',
                  border: '1.5px solid var(--vs-orange)',
                  borderRadius: '0.5rem',
                  color: 'var(--vs-orange-deep)',
                  fontWeight: 700,
                  fontSize: '0.94rem',
                  boxShadow: '0 2px 5px rgba(249, 115, 22, 0.12)',
                }}
              >
                <span style={{ fontSize: '1.25rem', lineHeight: 1 }} aria-hidden="true">👉</span>
                <span>
                  {isFemale
                    ? 'Individua le palleggiatrici nella colonna a destra'
                    : 'Individua i palleggiatori nella colonna a destra'}
                </span>
              </div>

              <div style={{ display: 'grid', gap: '0.4rem', marginTop: '0.65rem' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: rosterColumns,
                    alignItems: 'center',
                    gap: '0.5rem',
                    color: 'var(--vs-muted)',
                    fontSize: '0.75rem',
                    textAlign: 'center',
                  }}
                >
                  <span />
                  <span style={{ textAlign: 'left' }}>{isFemale ? 'Atleta' : 'Atleta'}</span>
                  <strong title="Imposta chi gioca al palleggio">p</strong>
                  {editable && <span />}
                </div>
                {editable && roster.length === 0 && (
                  <span style={{ fontSize: '0.82rem', color: 'var(--vs-muted)', fontStyle: 'italic' }}>
                    Nessun{isFemale ? 'a atleta' : ' atleta'} ancora: compila la riga "Titolari" di un set oppure usa "Aggiungi".
                  </span>
                )}
                {roster.map((entry, index) => {
                  const player = rosterPlayer(entry)
                  return (
                  <div
                    key={`${player.number}-${index}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: rosterColumns,
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    {editable ? (
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        placeholder="N°"
                        aria-label={`Numero di maglia, riga ${index + 1}`}
                        value={player.number ?? ''}
                        style={{ textAlign: 'center', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                        onChange={event => {
                          const text = event.target.value.trim()
                          if (text !== '' && !/^\d+$/.test(text)) return
                          updateRoster(players => players.map((current, currentIndex) =>
                            currentIndex === index ? { ...current, number: text === '' ? '' : Number(text) } : current,
                          ))
                        }}
                      />
                    ) : (
                      <strong style={{ fontVariantNumeric: 'tabular-nums' }}>#{player.number}</strong>
                    )}
                    <input
                      type="text"
                      placeholder={isFemale ? 'Nome atleta' : 'Nome atleta'}
                      aria-label={`Nome atleta maglia ${player.number}`}
                      value={player.name || ''}
                      onChange={event => setDraft(draftValue => ({
                        ...draftValue,
                        [rosterKey]: (draftValue[rosterKey] || []).map((current, currentIndex) =>
                          currentIndex === index
                            ? { ...rosterPlayer(current), name: event.target.value }
                            : current,
                        ),
                      }))}
                    />
                    <input
                      type="checkbox"
                      checked={isSetter(player)}
                      
                      aria-label={`Imposta chi gioca al palleggio: ${player.name || `maglia ${player.number}`}`}
                      title="Imposta chi gioca al palleggio"
                      onChange={event => setDraft(draftValue => {
                        const nextRoster = (draftValue[rosterKey] || []).map((current, currentIndex) => {
                          const currentPlayer = rosterPlayer(current)
                          return currentIndex === index
                            ? { ...currentPlayer, isSetter: event.target.checked, setterRole: '' }
                            : currentPlayer
                        })
                        const nextDraft = { ...draftValue, [rosterKey]: nextRoster }
                        return nextDraft
                      })}
                    />
                    {editable && (
                      <button
                        type="button"
                        className="vs-btn vs-btn-sm vs-btn-secondary"
                        style={{ padding: '0.2rem 0.45rem' }}
                        aria-label={`Elimina ${player.name || `maglia ${player.number}`}`}
                        title="Elimina dall'elenco"
                        onClick={() => updateRoster(players => players.filter((_, currentIndex) => currentIndex !== index))}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  )
                })}
                {editable && (
                  <div>
                    <button
                      type="button"
                      className="vs-btn vs-btn-sm vs-btn-secondary"
                      onClick={() => updateRoster(players => [...players, { number: '', name: '', setterRole: '' }])}
                    >
                      + Aggiungi {isFemale ? 'atleta' : 'atleta'}
                    </button>
                  </div>
                )}
              </div>

              {/* Bottone evidente dopo aver scelto almeno un palleggiatore */}
              {hasSetter && (
                <div style={{ marginTop: '1.25rem', paddingTop: '0.85rem', borderTop: '1px dashed var(--vs-border)', textAlign: 'center' }}>
                  <button
                    type="button"
                    className="vs-btn vs-btn-primary"
                    style={{
                      padding: '0.85rem 1.6rem',
                      fontSize: '1rem',
                      fontWeight: 700,
                      backgroundColor: 'var(--vs-teal)',
                      borderColor: 'var(--vs-teal)',
                      color: 'var(--vs-accent-contrast)',
                      borderRadius: '0.5rem',
                      boxShadow: '0 4px 14px rgba(2, 128, 144, 0.35)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      saveActionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }}
                  >
                    <span style={{ fontSize: '1.1rem' }}>✓</span>
                    <span>Ottimo! Verifica i dati e prosegui</span>
                    <span style={{ fontSize: '1.1rem' }}>↓</span>
                  </button>
                </div>
              )}
            </div>
            )
          })}
        </div>
      )}

      {/* Sezione Arbitri e Ufficiali di Gara */}
      <details
        style={{
          background: 'var(--vs-surface-2)',
          border: '1px solid var(--vs-border)',
          borderRadius: '0.5rem',
          padding: '0.75rem 1rem',
          marginBottom: '1.25rem',
        }}
        open={Boolean(draft.referees?.first || draft.referees?.scorer)}
      >
        <summary style={{ cursor: 'pointer', fontFamily: 'var(--vs-font-nav)', fontWeight: 600, fontSize: '0.88rem', color: 'var(--vs-heading)' }}>
          Arbitri e Ufficiali di Gara {draft.referees?.first ? `(1°: ${draft.referees.first})` : ''}
        </summary>
        <div className="vs-review-grid" style={{ marginTop: '0.85rem', marginBottom: 0 }}>
          <div className="vs-field">
            <label htmlFor={`${inputId}-referee1`}>1° Arbitro</label>
            <input
              id={`${inputId}-referee1`}
              type="text"
              placeholder="Cognome e Nome 1° Arbitro"
              value={draft.referees?.first || ''}
              onChange={(e) => setDraft({
                ...draft,
                referees: { ...draft.referees, first: e.target.value },
              })}
            />
          </div>
          <div className="vs-field">
            <label htmlFor={`${inputId}-referee2`}>2° Arbitro</label>
            <input
              id={`${inputId}-referee2`}
              type="text"
              placeholder="Cognome e Nome 2° Arbitro"
              value={draft.referees?.second || ''}
              onChange={(e) => setDraft({
                ...draft,
                referees: { ...draft.referees, second: e.target.value },
              })}
            />
          </div>
          <div className="vs-field">
            <label htmlFor={`${inputId}-scorer`}>Segnapunti</label>
            <input
              id={`${inputId}-scorer`}
              type="text"
              placeholder="Cognome e Nome Segnapunti"
              value={draft.referees?.scorer || ''}
              onChange={(e) => setDraft({
                ...draft,
                referees: { ...draft.referees, scorer: e.target.value },
              })}
            />
          </div>
        </div>
      </details>

      {/* Osservazioni del referto */}
      <div className="vs-field vs-notes-field">
        <label htmlFor="draft-notes">Osservazioni</label>
        <textarea
          id="draft-notes"
          rows={3}
          placeholder="Note riportate nel riquadro OSSERVAZIONI del referto (es. infortuni, ritardi, minuti di silenzio)"
          value={draft.notes || ''}
          onChange={e => setDraft({ ...draft, notes: e.target.value })}
        />
      </div>

      {/* Set by set editor */}
      <div className="vs-sets-head">
        <details className="vs-sets-help">
          <summary>Come si legge la griglia dei set</summary>
          <ul>
            <li>{LINEUP_HINT}.</li>
            <li>{SUBSTITUTION_HINT}.</li>
            <li>Punteggi al cambio e ai time-out: prima i punti della squadra della griglia, poi quelli dell’avversaria, per esempio 12:16.</li>
            <li>Libero: il numero di chi esce e quelli dei liberi che entrano, separati da un trattino, per esempio 73-70-76.</li>
          </ul>
        </details>
        <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary"
          onClick={() => setClosedSets(new Set(allSetsOpen ? draft.sets.map((_, index) => index) : []))}>
          {allSetsOpen ? 'Chiudi tutti i set' : 'Apri tutti i set'}
        </button>
      </div>
      <CellPad>
      {draft.sets.map((setObj, index) => (
        <SetEditor
          key={`${draft.team}-${index}`}
          set={setObj}
          index={index}
          team={draft.team || 'Squadra analizzata'}
          opponent={draft.opponent || 'Squadra avversaria'}
          sheetTeams={draft.sheetTeams}
          canSwapSides={Boolean(draft.isManual)}
          warnings={draft.importWarnings}
          open={!closedSets.has(index)}
          onToggle={open => toggleSet(index, open)}
          toCheck={setsToCheck.has(index + 1)}
          pdf={draft.pdf}
          update={(patch) => {
            setDraft(d => {
              const next = { ...d, sets: d.sets.map((s, i) => i === index ? { ...s, ...patch } : s) }
              return next
            })
          }}
          onLineupCommit={text => {
            // Manual entry: jersey numbers typed in the starting lineup or libero columns populate the athlete list,
            // in entry order (a libero cell may hold several numbers, e.g. "18-22")
            const numbers = String(text).match(/\d+/g)?.map(Number) || []
            if (!draft.isManual || !numbers.length) return
            setDraft(d => {
              const roster = [...(d.roster || [])]
              for (const number of numbers) {
                if (!roster.some(player => String(rosterPlayer(player).number) === String(number))) {
                  roster.push({ number, name: '', setterRole: '' })
                }
              }
              return roster.length === (d.roster || []).length ? d : { ...d, roster }
            })
          }}
        />
      ))}
      </CellPad>

      {/* Gestione aggiunta e rimozione set (fino a 6 con Golden Set) */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '1.25rem 0', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {draft.sets.length < 6 && (
            <button
              type="button"
              className="vs-btn vs-btn-secondary"
              onClick={onAddSet}
            >
              + Aggiungi {draft.sets.length === 5 ? 'Set 6 (Golden Set)' : `Set ${draft.sets.length + 1}`}
            </button>
          )}
          {draft.sets.length > 1 && (
            <button
              type="button"
              className="vs-btn vs-btn-sm vs-btn-danger"
              onClick={onRemoveSet}
            >
              Rimuovi {draft.sets.length === 6 ? 'Golden Set' : `Set ${draft.sets.length}`}
            </button>
          )}
        </div>
        <span style={{ fontSize: '0.82rem', color: 'var(--vs-muted)' }}>
          {draft.sets.length} {draft.sets.length === 1 ? 'set impostato' : 'set impostati'} · Supportati fino a 6 set (compreso Golden Set)
        </span>
      </div>

      {validationErrors.length > 0 && (
        <div style={{ margin: '1rem 0', padding: '0.85rem 1rem', background: 'var(--vs-danger-soft)', borderRadius: '0.5rem', color: 'var(--vs-danger-strong)', fontSize: '0.85rem' }}>
          <strong>Verifica i seguenti punti prima di salvare:</strong>
          <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.25rem' }}>
            {validationErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      <div
        ref={saveActionRef}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginTop: '1.5rem',
          paddingTop: '1rem',
          borderTop: '1px solid var(--vs-border)',
          flexWrap: 'wrap',
          scrollMarginTop: '2.5rem',
        }}
      >
        <span style={{ fontSize: '0.85rem', color: 'var(--vs-muted)' }}>
          I dati e il referto saranno salvati nell’archivio locale del browser tramite IndexedDB. Esporta un backup dallo Storico per conservarne una copia.
        </span>
        <button
          type="button"
          className="vs-btn vs-btn-primary"
          style={{
            padding: '0.75rem 1.4rem',
            fontSize: '0.98rem',
            fontWeight: 700,
          }}
          disabled={busy}
          onClick={async () => {
            const finalDraft = draft
            setDraft(finalDraft)
            const success = await onSave(finalDraft)
            if (!success) {
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }
          }}
        >
          {busy ? 'Salvataggio in corso…' : "Salva gara e procedi all'analisi"}
        </button>
      </div>
    </div>
  )
}

// Libero exchanges of a team in a set, one per row as on the sheet ("73-70-76"): long ones wrap on two lines
function LiberoColumn({ setNumber, name, lines: initial, flagOf, onChange, onCommit }) {
  const [lines, setLines] = useState(initial)
  const rows = Math.max(9, lines.length + 1)
  return (
    <div className="vs-sheet-libero">
      <div className="vs-sheet-libero-title">Libero</div>
      {Array.from({ length: rows }, (_, row) => {
        const value = lines[row] ?? ''
        const incomplete = value.trim() !== '' && !validLiberoLine(value)
        return (
          <textarea
            key={row}
            data-pad="libero"
            data-order={cellOrder('libero', row)}
            rows="2"
            aria-label={`Set ${setNumber}, ${name}, ingresso del libero, riga ${row + 1}`}
            aria-invalid={incomplete || undefined}
            className={flagOf(row) && !incomplete ? 'vs-import-flag' : undefined}
            title={incomplete ? 'Scrivi il numero di chi esce e dei liberi separati da un trattino, es. 73-70-76: finché non è completa la riga non viene usata' : flagOf(row) || 'Numero di chi esce e liberi che entrano in sequenza, es. 73-70-76'}
            value={value}
            onChange={e => {
              if (!/^[\d\s-]*$/.test(e.target.value)) return
              const next = Array.from({ length: Math.max(lines.length, row + 1) }, (_, i) => lines[i] ?? '')
              next[row] = e.target.value
              setLines(next)
              onChange(next)
            }}
            onBlur={e => onCommit(e.target.value)}
          />
        )
      })}
    </div>
  )
}

// Subcomponent: Set Details & 6x6 Turns Grid
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI']
const LINEUP_HINT = 'Titolari: numeri di maglia della formazione iniziale del set nelle posizioni I–VI, come nella riga "Giocatori titolari N°" del referto'

const SUBSTITUTION_HINT = 'Sostituzioni: nella colonna della posizione I–VI il numero di chi entra al posto del titolare (riga "Riserve N°" del referto) e i punteggi di entrata e di rientro del titolare ("Punteggio al cambio")'

// The whole sheet with the place of a value to check marked, in a small panel in the corner away from the
// value: the page stays usable behind it. pinned: opened with its button, it stays until closed
function SheetLocator({ pdf, region, label, pinned, place, onClose }) {
  const [pages, setPages] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    import('./pdf').then(({ sheetPages }) => sheetPages(pdf)).then(urls => { if (active) setPages(urls) }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [pdf])
  useEffect(() => {
    if (!pinned) return undefined
    const onKey = event => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pinned, onClose])
  const percent = value => `${value * 100}%`
  return (
    <div className={`vs-sheet-locator vs-sheet-locator-${place}${pinned ? ' vs-sheet-locator-pinned' : ''}`} role={pinned ? 'region' : undefined} aria-label={pinned ? `Posizione sul referto: ${label}` : undefined}>
      <div className="vs-sheet-locator-head">
        <span>{label}</span>
        {pinned && <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary" onClick={onClose}>Chiudi</button>}
      </div>
      {pages?.[region.page] ? (
        <div className="vs-sheet-locator-page">
          <img src={pages[region.page]} alt="" />
          <span style={{ left: percent(region.x0), top: percent(region.y0), width: percent(region.x1 - region.x0), height: percent(region.y1 - region.y0) }} />
        </div>
      ) : <p>{failed ? 'Anteprima del foglio non disponibile.' : 'Preparazione del foglio…'}</p>}
    </div>
  )
}

// Values of a set to check, each beside the picture of its place on the scoresheet: what the app read is
// edited here as in the grid below
function ImportChecks({ set, warnings, names, pdf, update }) {
  const [hovered, setHovered] = useState(null)
  const [pinned, setPinned] = useState(null)
  const [place, setPlace] = useState('bottom-right')
  // the panel goes to the corner opposite to the card
  const placeAway = element => {
    const box = element.getBoundingClientRect()
    setPlace(`${box.top + box.height / 2 > window.innerHeight / 2 ? 'top' : 'bottom'}-${box.left + box.width / 2 > window.innerWidth / 2 ? 'left' : 'right'}`)
  }
  const seen = new Set()
  const checks = (warnings || []).filter(warning => {
    if (!warning.snippet || warning.set !== set.number) return false
    const id = fieldId(warning.field.key, warning.field.index, warning.field.part)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  }).map(warning => ({ ...warning, id: fieldId(warning.field.key, warning.field.index, warning.field.part), location: fieldLocation(set, warning.field, names, warning.region) }))
  if (!checks.length) return null
  const active = checks.find(check => check.id === (hovered ?? pinned))
  const canLocate = check => Boolean(pdf && check.region)
  return (
    <div className="vs-import-checks">
      <strong>Da controllare in questo set ({checks.length}): confronta il valore con il ritaglio del referto</strong>
      <div className="vs-import-checks-list">
        {checks.map(({ id, field, snippet, message, location, value: imported, region }) => {
          const value = fieldValue(set, field)
          const check = { region }
          return (
            <div className="vs-import-check" key={id} title={message}>
              <span className="vs-import-check-zone">{location}</span>
              <img
                src={snippet}
                alt={`Ritaglio del referto: ${location}`}
                onMouseEnter={e => { if (canLocate(check)) { placeAway(e.currentTarget); setHovered(id) } }}
                onMouseLeave={() => setHovered(null)}
              />
              {canLocate(check) && (
                <button type="button" className="vs-import-check-locate" aria-expanded={pinned === id} onClick={e => {
                  placeAway(e.currentTarget)
                  setPinned(pinned === id ? null : id)
                }}>{pinned === id ? 'Nascondi il foglio' : 'Dov’è sul foglio'}</button>
              )}
              <input
                className={value === imported ? 'vs-import-flag' : undefined}
                aria-label={`Valore letto: ${location}`}
                value={value}
                placeholder="non letto"
                onChange={e => {
                  const text = e.target.value.trim().toUpperCase()
                  if (validFieldInput(field, text)) update(fieldPatch(set, field, text))
                }}
              />
            </div>
          )
        })}
      </div>
      {active && canLocate(active) && <SheetLocator pdf={pdf} region={active.region} label={active.location} pinned={active.id === pinned} place={place} onClose={() => setPinned(null)} />}
    </div>
  )
}

function SetEditor({ set: s, index, team, opponent, sheetTeams, canSwapSides = false, warnings, open, onToggle, toCheck, pdf, update, onLineupCommit }) {
  const inputId = useId()
  const turnRows = s.turnRows || 4
  const flags = flaggedFields(warnings, index + 1, s)
  // Outline of a value the import deduced or could not read, with the reason
  const flagOf = (key, i, part) => flags.get(fieldId(key, i, part))
  // Same order as the sheet: the teams change side from set to set
  const inSheetOrder = pair => (s.opponentOnLeft ? [...pair].reverse() : pair)
  const isGoldenSet = index === 5
  const isTieBreak = index === 4
  const setLabel = isGoldenSet ? 'Set 6 — Golden Set (a 15 punti)' : isTieBreak ? 'Set 5 — Tie-break (a 15 punti)' : `Set ${index + 1}`

  return (
    <details className="vs-set-details" open={open} onToggle={event => onToggle(event.currentTarget.open)}>
      <summary className="vs-set-summary">
        <span>{setLabel}{toCheck && <span className="vs-set-check">da controllare</span>}</span>
        <span style={{ color: 'var(--vs-orange-ink)', fontSize: '1.05rem', fontVariantNumeric: 'tabular-nums' }}>
          {inSheetOrder([s.scoreOwn, s.scoreOther]).join(' – ')}
        </span>
      </summary>
      <div className="vs-set-body">
        <ImportChecks set={{ ...s, number: index + 1 }} warnings={warnings} names={{ own: team, other: opponent }} pdf={pdf} update={update} />
        <div className="vs-review-grid" style={{ marginBottom: '1rem' }}>
          {inSheetOrder([['scoreOwn', team], ['scoreOther', opponent]]).map(([field, name]) => (
            <div className="vs-field" key={field}>
              <label htmlFor={`${inputId}-${field}`}>Punti {name}</label>
              <input
                id={`${inputId}-${field}`}
                type="number"
                min="0"
                value={s[field]}
                onChange={(e) => update({ [field]: e.target.value === '' ? '' : +e.target.value })}
              />
            </div>
          ))}
          <div className="vs-field">
            <label htmlFor={`${inputId}-duration`}>Durata set (minuti)</label>
            <input
              id={`${inputId}-duration`}
              type="number"
              min="1"
              max="180"
              placeholder="Es. 24"
              value={s.durationMinutes ?? ''}
              onChange={(e) => update({
                durationMinutes: e.target.value === '' ? '' : Number(e.target.value),
              })}
            />
          </div>
        </div>

        {canSwapSides && (
          <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary" onClick={() => update({ opponentOnLeft: !s.opponentOnLeft })}>
            Inverti i lati in questo set
          </button>
        )}

        <div className="vs-set-data-layout">
          <div className="vs-turn-grid">
            {inSheetOrder([
              { key: 'own', liberoReplacementsKey: 'liberoReplacements', lineupKey: 'lineup', subsKey: 'substitutions', subNumbersKey: 'substituteNumbers', timeoutsKey: 'timeouts', name: team },
              { key: 'other', liberoReplacementsKey: 'opponentLiberoReplacements', lineupKey: 'opponentLineup', subsKey: 'opponentSubstitutions', subNumbersKey: 'opponentSubstituteNumbers', timeoutsKey: 'opponentTimeouts', name: opponent },
            ]).map(({ key, liberoReplacementsKey, lineupKey, subsKey, subNumbersKey, timeoutsKey, name }) => {
              const sheet = sheetTeams?.[key]
              const duplicates = duplicateLineupNumbers(s[lineupKey])
              const isDuplicate = value => duplicates.has(String(Number(String(value ?? '').trim() || NaN)))
              const substitutions = Array.from({ length: 6 }, (_, c) => ({ in: '', scoreIn: '', scoreOut: '', ...(s[subsKey]?.[c] || {}) }))
              const timeouts = [0, 1].map(i => s[timeoutsKey]?.[i] ?? '')
              const updateSubstitution = (c, field, value) => {
                const next = substitutions.map((cell, i) => i === c ? { ...cell, [field]: value } : cell)
                const patch = { [subsKey]: next }
                if (field === 'in') {
                  // Keep the participation list used by the statistics in sync with the "Riserve" row
                  const previous = substitutions[c].in
                  const numbers = (s[subNumbersKey] || []).filter(number => number !== previous || next.some(cell => cell.in === previous))
                  patch[subNumbersKey] = value && !numbers.includes(value) ? [...numbers, value] : numbers
                }
                update(patch)
              }
              const scoreHint = `Punteggio come sul referto: prima i punti di ${name}, poi quelli dell'avversaria (es. 12:16)`
              const scoreInput = (label, value, onChange, order, flag) => (
                <input
                  data-pad="score"
                  data-order={order}
                  className={`vs-score-input${flag ? ' vs-import-flag' : ''}`}
                  aria-label={label}
                  title={flag || scoreHint}
                  placeholder="–:–"
                  value={value}
                  maxLength={5}
                  aria-invalid={(value !== '' && !normalizeScore(value)) || undefined}
                  onChange={e => { if (/^[\d:\s]*$/.test(e.target.value)) onChange(e.target.value) }}
                  onBlur={e => { const normalized = normalizeScore(e.target.value); if (normalized && normalized !== e.target.value) onChange(normalized) }}
                />
              )
              return (
                <div key={key} className="vs-sheet-team">
                  <h3 className="vs-sheet-team-head">
                    {sheet?.letter && <span className="vs-sheet-letter">{sheet.letter}</span>}
                    {sheet?.code && <span className="vs-sheet-code">{sheet.code}</span>}
                    <span className={sheet?.code ? 'vs-sheet-name' : 'vs-sheet-code'}>{name}</span>
                  </h3>
                  <div className="vs-sheet-panel">
                    <div className="vs-table-wrap">
                      <table className="vs-grid-table vs-sheet-grid">
                        <colgroup>
                          <col className="vs-sheet-col-label" />
                          {Array.from({ length: 12 }, (_, i) => <col key={i} />)}
                          <col className="vs-sheet-col-t" />
                        </colgroup>
                        <thead>
                          <tr>
                            <th scope="col">Ordine</th>
                            {ROMAN.map(v => <th key={v} scope="col" colSpan="2">{v}</th>)}
                            <th className="vs-sheet-t" aria-hidden="true" />
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="vs-lineup-row" title={LINEUP_HINT}>
                            <th scope="row">Titolari N°</th>
                            {Array.from({ length: 6 }, (_, c) => (
                              <td key={c} colSpan="2">
                                <input
                                  data-pad="number"
                                  data-order={cellOrder('lineup', c)}
                                  aria-label={`Set ${index + 1}, ${name}, atleta titolare in posizione ${ROMAN[c]}`}
                                  className={isDuplicate(s[lineupKey]?.[c]) ? 'vs-lineup-duplicate' : flagOf(lineupKey, c) ? 'vs-import-flag' : undefined}
                                  aria-invalid={isDuplicate(s[lineupKey]?.[c]) || undefined}
                                  title={isDuplicate(s[lineupKey]?.[c]) ? `Il numero ${s[lineupKey][c]} è già tra i titolari di ${name}` : flagOf(lineupKey, c) || LINEUP_HINT}
                                  placeholder="N°"
                                  inputMode="numeric"
                                  value={s[lineupKey]?.[c] ?? ''}
                                  maxLength={3}
                                  onChange={(e) => {
                                    const text = e.target.value.trim()
                                    if (text !== '' && !/^\d+$/.test(text)) return
                                    const lineup = Array.from({ length: 6 }, (_, i) => s[lineupKey]?.[i] ?? '')
                                    lineup[c] = text
                                    update({ [lineupKey]: lineup })
                                  }}
                                  onBlur={(e) => { if (lineupKey === 'lineup') onLineupCommit?.(e.target.value) }}
                                />
                              </td>
                            ))}
                            <td className="vs-sheet-t" />
                          </tr>
                          <tr className="vs-sub-row" title={SUBSTITUTION_HINT}>
                            <th scope="row">Riserve N°</th>
                            {substitutions.map((cell, c) => (
                              <td key={c} colSpan="2">
                                <input
                                  data-pad="number"
                                  data-order={cellOrder('sub', c)}
                                  aria-label={`Set ${index + 1}, ${name}, riserva entrata in posizione ${ROMAN[c]}`}
                                  className={flagOf(subsKey, c, 'in') ? 'vs-import-flag' : undefined}
                                  title={flagOf(subsKey, c, 'in') || SUBSTITUTION_HINT}
                                  placeholder="N°"
                                  inputMode="numeric"
                                  value={cell.in}
                                  maxLength={3}
                                  onChange={e => {
                                    const text = e.target.value.trim()
                                    if (text === '' || /^\d+$/.test(text)) updateSubstitution(c, 'in', text)
                                  }}
                                  onBlur={e => { if (lineupKey === 'lineup') onLineupCommit?.(e.target.value) }}
                                />
                              </td>
                            ))}
                            <td className="vs-sheet-t" />
                          </tr>
                          {[['scoreIn', 'punteggio quando entra la riserva'], ['scoreOut', 'punteggio quando rientra il titolare']].map(([field, description], row) => (
                            <tr key={field} className="vs-sub-row vs-sub-score-row" title={`${description}. ${scoreHint}`}>
                              {row === 0 && <th scope="row" rowSpan="2">Punteggio al cambio</th>}
                              {substitutions.map((cell, c) => (
                                <td key={c} colSpan="2">
                                  {scoreInput(`Set ${index + 1}, ${name}, posizione ${ROMAN[c]}, ${description}`, cell[field], value => updateSubstitution(c, field, value), cellOrder(field, c), flagOf(subsKey, c, field))}
                                </td>
                              ))}
                              <td className="vs-sheet-t" />
                            </tr>
                          ))}
                          {Array.from({ length: turnRows }, (_, r) => (
                            <tr key={r} className="vs-sheet-turns">
                              <th scope="row">{r + 1}° {r + 1 + turnRows}°</th>
                              {Array.from({ length: 6 }, (_, c) => [r, r + turnRows].map((round, half) => {
                                const cellIdx = round * 6 + c
                                return (
                                  <td key={`${c}-${half}`} className={half ? 'vs-sheet-half2' : 'vs-sheet-half1'}>
                                    <input
                                      data-pad="turn"
                                      data-order={cellOrder('turn', cellIdx)}
                                      aria-label={`Set ${index + 1}, ${name}, giro ${round + 1}, colonna ${c + 1}`}
                                      className={flagOf(key, cellIdx) ? 'vs-import-flag' : undefined}
                                      title={flagOf(key, cellIdx)}
                                      value={s[key][cellIdx] ?? ''}
                                      maxLength={3}
                                      onChange={(e) => {
                                        const text = e.target.value.toUpperCase()
                                        if (text !== '' && text !== 'X' && !/^\d+$/.test(text)) return
                                        const arr = Array.from({ length: 48 }, (_, i) => s[key][i] ?? '')
                                        arr[cellIdx] = text === '' || text === 'X' ? text : +text
                                        update({ [key]: arr })
                                      }}
                                    />
                                  </td>
                                )
                              }))}
                              <td className="vs-sheet-t" title={`Time-out richiesti da ${name}. ${scoreHint}`}>
                                {r === turnRows - 3 && <strong>"T"</strong>}
                                {r > turnRows - 3 && scoreInput(`Set ${index + 1}, ${name}, ${r - turnRows + 3}° time-out`, timeouts[r - turnRows + 2], next => {
                                  const list = [...timeouts]
                                  list[r - turnRows + 2] = next
                                  update({ [timeoutsKey]: list })
                                }, cellOrder('timeout', r - turnRows + 2), flagOf(timeoutsKey, r - turnRows + 2))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <LiberoColumn
                      setNumber={index + 1}
                      name={name}
                      lines={liberoLines(s, key)}
                      flagOf={row => flagOf(liberoReplacementsKey, row)}
                      onChange={lines => update(liberoLinesPatch(key, lines))}
                      onCommit={text => { if (key === 'own') onLineupCommit?.(text) }}
                    />
                  </div>
                  {duplicates.size > 0 && (
                    <p className="vs-lineup-error" role="alert">
                      {duplicates.size === 1 ? 'Numero ripetuto' : 'Numeri ripetuti'} tra i titolari di {name}: {[...duplicates].join(', ')}.
                      Ogni posizione I–VI deve avere un numero di maglia diverso.
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </details>
  )
}

// Subcomponent: PDF file icon
function PdfIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M14 2v5h5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="1.5" y="11" width="16" height="7.5" rx="1.5" fill="#D32F2F" />
      <text x="9.5" y="16.9" textAnchor="middle" fontSize="5.6" fontWeight="800" fontFamily="Arial, Helvetica, sans-serif" fill="#FFFFFF">PDF</text>
    </svg>
  )
}

// Subcomponent: ECharts Wrapper
// "Elimina" for the selected rows of a list: a second click confirms (as for a single row)
function DeleteSelected({ count, noun, busy, onDelete }) {
  const [confirming, setConfirming] = useState(false)
  const label = `${count} ${count === 1 ? noun[0] : noun[1]}`
  if (!confirming) {
    return (
      <button type="button" className="vs-btn vs-btn-sm vs-btn-danger" disabled={busy} onClick={() => setConfirming(true)}>
        Elimina {label}
      </button>
    )
  }
  return (
    <span className="vs-delete-confirm" role="group" aria-label={`Conferma l’eliminazione di ${label}`}>
      <span>Eliminare {label} dall’archivio? Se usi la sincronizzazione spariscono anche dagli altri dispositivi.</span>
      <button type="button" className="vs-btn vs-btn-sm vs-btn-danger-solid" disabled={busy} onClick={async () => { await onDelete(); setConfirming(false) }}>
        Conferma
      </button>
      <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary" onClick={() => setConfirming(false)}>Annulla</button>
    </span>
  )
}

// empty: sentence shown instead of the chart when its data are unknown
function Chart({ title, subtitle, option, empty = '' }) {
  const containerRef = useRef(null)

  useEffect(() => {
    if (!containerRef.current || !option || empty) return
    const chart = echarts.init(containerRef.current)
    chart.setOption(option)
    const handleResize = () => chart.resize()
    const observer = new ResizeObserver(handleResize)
    observer.observe(containerRef.current)
    return () => {
      observer.disconnect()
      chart.dispose()
    }
  }, [option, empty])

  return (
    <article className="vs-card">
      <div className="vs-card-header">
        <div>
          <h2 className="vs-card-title">{title}</h2>
          {subtitle && <p className="vs-card-subtitle">{subtitle}</p>}
        </div>
      </div>
      {empty
        ? <p className="vs-chart-empty">{empty}</p>
        : <div ref={containerRef} className="vs-chart-container" role="img" aria-label={title} />}
    </article>
  )
}

export default function App() {
  return (
    <MatchStoreProvider>
      <MainApp />
    </MatchStoreProvider>
  )
}

