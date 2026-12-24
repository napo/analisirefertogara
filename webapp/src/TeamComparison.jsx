// "Confronto tra le squadre": the two teams of one match face to face. Always visible: cambio palla, break,
// longest run, points from 20 on. Below, one chart at a time (tabs): set per set, rotations side by side,
// serve and reception. In the PDF the three charts are printed one after the other.
// Counts from team-comparison.js; the analyzed team is on the left, the opponent on the right.
import { useMemo, useState } from 'react'
import { matchStates } from './rally-state.js'
import { balanceReading, comparisonReading, rotationBalance, teamComparison } from './team-comparison.js'
import './court-analysis.css'

const TABS = [['sets', 'Set per set'], ['rotations', 'Rotazioni a specchio'], ['serve', 'Servizio e ricezione'], ['sequence', 'Sequenza dei punti']]
const pct = value => (value == null ? '—' : `${value}%`)

function Tile({ label, own, other, format = String }) {
  const ownWins = own != null && other != null && own > other
  const otherWins = own != null && other != null && other > own
  return (
    <div className="vs-tc-tile">
      <div className="vs-tc-tile-label">{label}</div>
      <div className="vs-tc-tile-value">
        <b className={ownWins ? 'win' : undefined}>{own == null ? '—' : format(own)}</b>
        <span aria-hidden="true">·</span>
        <b className={otherWins ? 'win' : undefined}>{other == null ? '—' : format(other)}</b>
      </div>
    </div>
  )
}

// Mirrored bars: the left one grows to the left, the right one to the right
function Butterfly({ label, title, own, other, max, phase, format = pct }) {
  const width = value => `${Math.min(100, ((value || 0) / (max || 1)) * 100)}%`
  return (
    <div className="vs-tc-bf" title={title}>
      <div className="vs-tc-bf-side left"><span>{own == null ? '—' : format(own)}</span><i className={phase} style={{ width: width(own) }} /></div>
      <div className="vs-tc-bf-label">{label}</div>
      <div className="vs-tc-bf-side"><i className={phase} style={{ width: width(other) }} /><span>{other == null ? '—' : format(other)}</span></div>
    </div>
  )
}

function Names({ team, opponent }) {
  return <div className="vs-tc-names" aria-hidden="true"><span>{team}</span><span /><span>{opponent}</span></div>
}

function Reading({ sentences }) {
  if (!sentences.length) return null
  return <p className="vs-tc-reading"><strong>Lettura:</strong> {sentences.join(' ')}</p>
}

function SetsChart({ data, team, opponent, reading }) {
  const maxBreaks = Math.max(1, ...data.perSet.flatMap(s => [s.own.breaks, s.other.breaks]))
  return (
    <>
      <div className="vs-tc-legend"><span><i className="cp" />Cambio palla %</span><span><i className="bp" />Punti in break</span></div>
      <Names team={team} opponent={opponent} />
      {data.perSet.map(s => (
        <div key={s.set} className="vs-tc-block">
          <div className="vs-tc-block-head">Set {s.set} <b className="tabular-nums">{s.score.own}–{s.score.other}</b></div>
          <Butterfly label="CP" title="Cambio palla: rally vinti in ricezione sui rally in ricezione" own={s.own.sideOutPct} other={s.other.sideOutPct} max={100} phase="cp" />
          <Butterfly label="BP" title="Punti in break: rally vinti al servizio" own={s.own.breaks} other={s.other.breaks} max={maxBreaks} phase="bp" format={String} />
        </div>
      ))}
      <Reading sentences={reading.sets} />
    </>
  )
}

function RotationsChart({ data, team, opponent, reading }) {
  if (!data.rotationsKnown) return <p className="vs-court-note">La P di una delle due squadre non è determinata: segna i palleggiatori nell’elenco della squadra per vedere le rotazioni a specchio.</p>
  return (
    <>
      <div className="vs-tc-legend"><span><i className="bp" />Break % (al servizio)</span><span><i className="cp" />Cambio palla % (in ricezione)</span></div>
      <Names team={team} opponent={opponent} />
      {data.rotations.own.map((own, i) => {
        const other = data.rotations.other[i]
        return (
          <div key={own.P} className="vs-tc-block">
            <div className="vs-tc-block-head"><b>P{own.P}</b> <span className="vs-tc-count">battute {own.served} · {other.served} — ricezioni {own.received} · {other.received}</span></div>
            <Butterfly label="BP" title="Break %: rally vinti al servizio in questa P" own={own.breakPct} other={other.breakPct} max={100} phase="bp" />
            <Butterfly label="CP" title="Cambio palla %: rally vinti in ricezione in questa P" own={own.sideOutPct} other={other.sideOutPct} max={100} phase="cp" />
          </div>
        )
      })}
      <p className="vs-court-note">Ogni squadra è nella propria P (posizione del suo palleggiatore): la P1 di sinistra e quella di destra non sono in campo per forza nello stesso momento.</p>
      <Reading sentences={reading.rotations} />
    </>
  )
}

function Split({ parts }) {
  return (
    <div className="vs-tc-split">
      {parts.filter(p => p.value > 0).map(p => <i key={p.text} className={p.className} style={{ flexGrow: p.value }}>{p.text}</i>)}
    </div>
  )
}

function ServeChart({ data, team, opponent, reading }) {
  const { own, other } = data.total
  return (
    <>
      <div className="vs-tc-duo">
        <div>
          <h4>Quando serve {team}</h4>
          <Split parts={[
            { value: own.breaks, text: `${pct(own.breakPct)} punto ${team}`, className: 'bp' },
            { value: other.sideOuts, text: `${pct(other.sideOutPct)} cambio palla ${opponent}`, className: 'bp-soft' },
          ]} />
        </div>
        <div>
          <h4>Quando serve {opponent}</h4>
          <Split parts={[
            { value: own.sideOuts, text: `${pct(own.sideOutPct)} cambio palla ${team}`, className: 'cp' },
            { value: other.breaks, text: `${pct(other.breakPct)} punto ${opponent}`, className: 'cp-soft' },
          ]} />
        </div>
      </div>
      {data.duel && data.duel.rows.length > 0 && <>
        <h4 className="vs-tc-sub">Servizio di {team} in P{data.duel.P} (la sua rotazione migliore al servizio) contro le rotazioni di {opponent} in ricezione</h4>
        <div className="vs-table-wrap">
          <table className="vs-tc-duel">
            <thead><tr><th scope="row">{opponent} in</th>{data.duel.rows.map(r => <th key={r.P} scope="col">P{r.P}</th>)}</tr></thead>
            <tbody>
              <tr><th scope="row">Punti / battute</th>{data.duel.rows.map(r => <td key={r.P} className="tabular-nums"><b>{r.won}</b> / {r.served}</td>)}</tr>
              <tr aria-hidden="true"><th />{data.duel.rows.map(r => <td key={r.P}><div className="vs-tc-mini"><i style={{ width: `${(r.won / r.served) * 100}%` }} /></div></td>)}</tr>
            </tbody>
          </table>
        </div>
      </>}
      <Reading sentences={reading.serve} />
    </>
  )
}

// One set as a strip: a column per rally, the point on the lane of the team that won it (own above),
// a line joining the points in order. Square = break point (won while serving), circle = cambio palla.
const COL = 14, ROT_OWN = 12, LANE_OWN = 44, LANE_OTHER = 80, ROT_OTHER = 114, HEIGHT = 122
// columns: the longest set of the match, so every set has the same scale (a short set does not stretch)
function SequenceStrip({ seq, team, opponent, columns }) {
  const n = seq.rallies.length
  const width = Math.max(n, columns) * COL + 8
  const x = i => 4 + i * COL + COL / 2
  const y = winner => (winner === 'own' ? LANE_OWN : LANE_OTHER)
  const path = seq.rallies.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(r.winner)}`).join(' ')
  const label = `Set ${seq.set}, ${seq.score.own}–${seq.score.other}: punti in break ${team} ${seq.breaks.own}, ${opponent} ${seq.breaks.other}; serie più lunga ${seq.longest.own} e ${seq.longest.other}.`
  return (
    <div className="vs-tc-seq">
      <div className="vs-tc-seq-head">
        <b>Set {seq.set}</b> <span className="tabular-nums">{seq.score.own}–{seq.score.other}</span>
        <span className="vs-tc-count">squadra partita al servizio: {seq.servesFirst === 'own' ? team : opponent}</span>
        <span className="vs-tc-seq-lanes">sopra {team}, sotto {opponent}</span>
      </div>
      <div className="vs-tc-seq-body">
        <div className="vs-tc-seq-names" aria-hidden="true">
          <span style={{ top: `${(LANE_OWN / HEIGHT) * 100}%` }}>{team}</span>
          <span style={{ top: `${(LANE_OTHER / HEIGHT) * 100}%` }}>{opponent}</span>
          {seq.rotationsKnown.own && <span className="rot" style={{ top: `${(ROT_OWN / HEIGHT) * 100}%` }}>rotazione</span>}
          {seq.rotationsKnown.other && <span className="rot" style={{ top: `${(ROT_OTHER / HEIGHT) * 100}%` }}>rotazione</span>}
        </div>
        <div className="vs-tc-seq-scroll">
          <svg viewBox={`0 0 ${width} ${HEIGHT}`} style={{ minWidth: `${Math.max(n, columns) * 11}px` }} role="img" aria-label={label}>
            <line x1="0" x2={width} y1={LANE_OWN} y2={LANE_OWN} className="lane" />
            <line x1="0" x2={width} y1={LANE_OTHER} y2={LANE_OTHER} className="lane" />
            {seq.segments.map(g => {
              const x1 = x(g.start) - COL / 2 + 1.5, x2 = x(g.end) + COL / 2 - 1.5, mid = (x(g.start) + x(g.end)) / 2
              const phase = team => (g.server === team ? 'bp' : 'cp')
              return (
                <g key={`g${g.start}`} className="seg">
                  {seq.rotationsKnown.own && <>
                    <line x1={x1} x2={x2} y1={ROT_OWN + 5} y2={ROT_OWN + 5} className={`segline ${phase('own')}`} />
                    <text x={mid} y={ROT_OWN + 2} className={`rot ${phase('own')}`}>{g.P.own ? `P${g.P.own}` : '?'}</text>
                  </>}
                  {seq.rotationsKnown.other && <>
                    <line x1={x1} x2={x2} y1={ROT_OTHER - 9} y2={ROT_OTHER - 9} className={`segline ${phase('other')}`} />
                    <text x={mid} y={ROT_OTHER + 2} className={`rot ${phase('other')}`}>{g.P.other ? `P${g.P.other}` : '?'}</text>
                  </>}
                </g>
              )
            })}
            <path d={path} className="trace" />
            {seq.rallies.map((r, i) => {
              const cx = x(i), cy = y(r.winner)
              return (
                <g key={i}>
                  {r.brk
                    ? <rect x={cx - 4.5} y={cy - 4.5} width="9" height="9" rx="1.5" className="bp" />
                    : <circle cx={cx} cy={cy} r="4.5" className="cp" />}
                  {seq.scoreAt[i] && <text x={cx} y={r.winner === 'own' ? cy - 10 : cy + 17} className="mark">{r.score.own}-{r.score.other}</text>}
                  <title>{`${r.score.own}–${r.score.other}: punto ${r.winner === 'own' ? team : opponent} ${r.brk ? 'in break (al servizio)' : 'in cambio palla'}`}</title>
                </g>
              )
            })}
          </svg>
        </div>
        <div className="vs-tc-seq-totals">
          <span style={{ top: `${(LANE_OWN / HEIGHT) * 100}%` }} title={`Punti in break di ${team}`}><b>{seq.breaks.own}</b> BP</span>
          <span style={{ top: `${(LANE_OTHER / HEIGHT) * 100}%` }} title={`Punti in break di ${opponent}: per ${team} sono punti subiti in cambio palla`}><b>{seq.breaks.other}</b> BP</span>
        </div>
      </div>
    </div>
  )
}

// Balance per rotation, butterfly: own team on the left, opponent on the right. In each half the bar grows
// outward when the balance is positive and toward the center when negative; best and worst outlined.
function BalanceHalf({ row, max, flag, side }) {
  const width = `${(Math.abs(row.balance) / (max || 1)) * 100}%`
  const bar = <i className={`${row.balance >= 0 ? 'pos' : 'neg'}${flag ? ` ${flag}` : ''}`} style={{ width }} />
  const value = <span className={flag || undefined}>{row.rallies ? (row.balance > 0 ? `+${row.balance}` : row.balance < 0 ? `−${-row.balance}` : '0') : '—'}</span>
  const outer = <div className="vs-tc-bal-cell outer">{row.balance > 0 && <>{side === 'left' ? <>{value}{bar}</> : <>{bar}{value}</>}</>}</div>
  const inner = <div className="vs-tc-bal-cell inner">{row.balance <= 0 && row.rallies > 0 && <>{side === 'left' ? <>{row.balance < 0 && bar}{value}</> : <>{value}{row.balance < 0 && bar}</>}</>}</div>
  return <div className={`vs-tc-bal-half ${side}`}>{side === 'left' ? <>{outer}{inner}</> : <>{inner}{outer}</>}</div>
}

function RotationBalance({ data, team, opponent, printing = false }) {
  const [set, setSet] = useState('all')
  const own = rotationBalance(data.sets, 'own', set), other = rotationBalance(data.sets, 'other', set)
  if (!own.known && !other.known) return null
  const max = Math.max(1, ...own.rows.map(r => Math.abs(r.balance)), ...other.rows.map(r => Math.abs(r.balance)))
  const flag = (d, P) => (d.best === P ? 'best' : d.worst === P ? 'worst' : null)
  return (
    <div className="vs-tc-bal">
      <h4>Rotazioni migliori e peggiori: punti vinti − persi in ogni P</h4>
      {!printing && <div className="vs-flow-tabs vs-tc-bal-sets" role="group" aria-label="Set">
        {[['all', 'Tutta la gara'], ...data.sequence.map(s => [String(s.set), `Set ${s.set}`])].map(([key, label]) => (
          <button key={key} type="button" aria-pressed={set === key} className={`vs-flow-tab${set === key ? ' active' : ''}`} onClick={() => setSet(key)}>{label}</button>
        ))}
      </div>}
      {printing && <p className="vs-court-note">Tutta la gara</p>}
      <Names team={team} opponent={opponent} />
      {own.rows.map((o, i) => {
        const t = other.rows[i]
        return (
          <div key={o.P} className="vs-tc-bal-row" title={`P${o.P}: ${team} ${o.won} vinti e ${o.lost} persi; ${opponent} ${t.won} vinti e ${t.lost} persi`}>
            <BalanceHalf row={o} max={max} flag={flag(own, o.P)} side="left" />
            <div className="vs-tc-bf-label">P{o.P}</div>
            <BalanceHalf row={t} max={max} flag={flag(other, t.P)} side="right" />
          </div>
        )
      })}
      <div className="vs-tc-legend vs-tc-bal-legend">
        <span><i className="best-box" />più redditizia</span><span><i className="worst-box" />più in difficoltà</span>
        <span>verso l’esterno saldo positivo, verso il centro negativo; ogni squadra nella propria P</span>
      </div>
      <Reading sentences={balanceReading(data.sets, set, { team, opponent })} />
    </div>
  )
}

function SequenceChart({ data, team, opponent, reading, printing }) {
  return (
    <>
      <div className="vs-tc-legend">
        <span><i className="bp" />Punto in break (della squadra al servizio)</span>
        <span><i className="cp round" />Punto in cambio palla</span>
        <span>Punteggio scritto alla fine di ogni serie di 2 o più punti. Sopra la P di {team}, sotto quella di {opponent}, per ogni turno di battuta: in blu chi batte (BP), in arancione chi riceve (CP)</span>
        <span>La linea segue i punti in ordine: quando cambia riga il punto passa all’altra squadra</span>
      </div>
      {data.sequence.map(seq => <SequenceStrip key={seq.set} seq={seq} team={team} opponent={opponent}
        columns={Math.max(...data.sequence.map(item => item.rallies.length))} />)}
      <p className="vs-court-note">A destra, i punti in break di ciascuna squadra nel set: quelli dell’avversaria sono i punti che {team} ha subito in cambio palla.</p>
      <Reading sentences={reading.sequence} />
      <RotationBalance data={data} team={team} opponent={opponent} printing={printing} />
    </>
  )
}

export default function TeamComparison({ match, printing = false, printToggle = () => null }) {
  const [tab, setTab] = useState('sets')
  const sets = useMemo(() => matchStates(match), [match])
  const team = match.team || 'Squadra analizzata'
  const opponent = match.opponent || 'Avversaria'
  const data = useMemo(() => teamComparison(sets), [sets])
  const reading = useMemo(() => comparisonReading(data, { team, opponent }), [data, team, opponent])
  if (!data.rallies) return null
  const props = { data, team, opponent, reading }
  const charts = { sets: <SetsChart {...props} />, rotations: <RotationsChart {...props} />, serve: <ServeChart {...props} />, sequence: <SequenceChart {...props} printing={printing} /> }

  return (
    <section className="vs-card vs-tc">
      <div className="vs-court-title"><h2 className="vs-card-title">Confronto tra le squadre</h2>{printToggle('teams')}</div>
      <p className="vs-card-subtitle">Le due squadre una di fronte all’altra: a sinistra {team}, a destra {opponent}. Il valore migliore è in evidenza.</p>
      <div className="vs-tc-tiles">
        <Tile label="Cambio palla" own={data.total.own.sideOutPct} other={data.total.other.sideOutPct} format={pct} />
        <Tile label="Break" own={data.total.own.breakPct} other={data.total.other.breakPct} format={pct} />
        <Tile label="Serie più lunga" own={data.longest.own} other={data.longest.other} />
        <Tile label="Punti dal 20 in poi" own={data.closing.own} other={data.closing.other} />
      </div>
      <p className="vs-tc-tiles-note">Punti dal 20 in poi: dal 10 nel quinto set.</p>
      {printing
        ? TABS.map(([key, label]) => <div key={key} className="vs-tc-print"><h3>{label}</h3>{charts[key]}</div>)
        : <>
          <div className="vs-flow-tabs vs-tc-tabs" role="tablist" aria-label="Confronto tra le squadre">
            {TABS.map(([key, label]) => (
              <button key={key} type="button" role="tab" id={`vs-tc-tab-${key}`} aria-selected={tab === key} aria-controls="vs-tc-panel"
                className={`vs-flow-tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>{label}</button>
            ))}
          </div>
          <div id="vs-tc-panel" role="tabpanel" aria-labelledby={`vs-tc-tab-${tab}`}>{charts[tab]}</div>
        </>}
    </section>
  )
}
