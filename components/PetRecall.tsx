'use client'

// Come-back (回訪) UI pieces for the Pet Parents page: sex, weeks, booking note, spending, text language.
// All maths lives in lib/recall.ts. These only show and edit settings — nothing here sends a text.
import { useEffect, useState } from 'react'
import {
  BATH_OPTIONS, GROOM_OPTIONS, RECALL_STATUS, bookingLink, cycleText, fmtMD, fmtMDY, fmtMoney, recallMessage,
  type RecallInfo, type SmsLang, type Visit, type VisitKind,
} from '@/lib/recall'

export type PetSettings = {
  sex?: 'male' | 'female' | null
  bath_weeks?: number | null
  groom_weeks?: number | null
  recall_paused?: boolean | null
  booking_note?: string | null
}
export type SavePet = (patch: PetSettings) => void

export const SMS_LANGS: { key: SmsLang; label: string }[] = [
  { key: 'en', label: 'English' }, { key: 'zh-tw', label: '繁體中文' }, { key: 'zh-cn', label: '简体中文' },
]

// Photo frame colour: blue = male, pink = female.
export const sexFrame = (sex?: string | null) =>
  sex === 'male' ? 'ring-2 ring-blue-500' : sex === 'female' ? 'ring-2 ring-pink-400' : ''

export function StatusChip({ info }: { info: RecallInfo }) {
  const s = RECALL_STATUS[info.status]
  const extra = info.status === 'booked' && info.booked ? ` ${fmtMD(info.booked)}`
    : (info.status === 'overdue' || info.status === 'winback') && info.daysLeft !== null ? ` ${-info.daysLeft} 天` : ''
  return <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold whitespace-nowrap ${s.cls}`}>{s.label}{extra}</span>
}

export function SexPicker({ sex, onSave }: { sex?: string | null; onSave: SavePet }) {
  const dot = (value: 'male' | 'female', label: string, fill: string, ring: string) => {
    const on = sex === value
    return (
      <button type="button" aria-label={label} title={label} aria-pressed={on}
        onClick={() => onSave({ sex: on ? null : value })}
        className={`w-7 h-7 rounded-full bg-white flex items-center justify-center transition-all ${on ? `ring-2 ${ring}` : `ring-1 ring-gray-200 ${sex ? 'opacity-40 hover:opacity-100' : ''}`}`}>
        <span className={`w-4 h-4 rounded-full ${fill}`} />
      </button>
    )
  }
  return (
    <div role="group" aria-label="性別 Sex" className="flex items-center gap-2 mt-1.5">
      <span className="text-xs text-gray-500">性別</span>
      {dot('male', '公 Male', 'bg-blue-500', 'ring-blue-500')}
      {dot('female', '母 Female', 'bg-pink-400', 'ring-pink-400')}
    </div>
  )
}

function WeeksRow({ kind, value, options, cycle, next, onSave }: {
  kind: VisitKind; value?: number | null; options: number[]; cycle: string; next: string; onSave: (w: number | null) => void
}) {
  const isCustom = value != null && value !== 0 && !options.includes(value)
  const [custom, setCustom] = useState(isCustom)
  const [text, setText] = useState(value ? String(value) : '')
  useEffect(() => { setCustom(isCustom); setText(value ? String(value) : '') }, [value, isCustom])
  const btn = (on: boolean) => `min-h-[36px] px-2.5 rounded-xl text-sm font-semibold border transition-colors ${on ? 'bg-sky-700 border-sky-700 text-white' : 'bg-white border-gray-200 text-gray-600 hover:border-sky-400'}`
  const commit = () => {
    const n = Math.round(Number(text))
    if (n >= 1 && n <= 52) { if (n !== value) onSave(n) }
    else { setText(value ? String(value) : ''); setCustom(isCustom) }
  }
  const bath = kind === 'bath'
  return (
    <div role="group" aria-label={bath ? '洗澡週期' : '美容週期'} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="w-36 flex-shrink-0">
        <p className="text-sm font-bold text-gray-700">{bath ? '🛁 洗澡' : '✂️ 美容'}</p>
        <p className="text-[11px] text-gray-500 leading-tight">{bath ? 'Bath & Brush' : 'Simply Cute / Asian Fusion'}</p>
        <p className="text-xs text-gray-500">目前週期：{cycle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[240px]">
        {options.map(w => {
          const on = !custom && value === w
          return <button key={w} type="button" aria-pressed={on} onClick={() => onSave(on ? null : w)} className={btn(on)}>{w} 週</button>
        })}
        <button type="button" aria-pressed={value === 0} onClick={() => onSave(value === 0 ? null : 0)} className={btn(!custom && value === 0)}>不需要</button>
        <button type="button" aria-pressed={custom} onClick={() => setCustom(true)} className={btn(custom)}>自訂</button>
        {custom && (
          <label className="flex items-center gap-1 text-sm text-gray-600">
            <input type="number" min={1} max={52} value={text} aria-label="自訂週數" autoFocus={!isCustom}
              onChange={e => setText(e.target.value)} onBlur={commit}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
              className="w-16 h-9 border border-gray-300 rounded-xl px-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300" />週
          </label>
        )}
      </div>
      <div className="text-right min-w-[72px]">
        <p className="text-[11px] text-gray-500">下次{bath ? '洗澡' : '美容'}</p>
        <p className="text-sm font-bold text-gray-700">{next}</p>
      </div>
    </div>
  )
}

// Price details of the most recent visit, always visible.
function LastVisit({ v }: { v: Visit }) {
  const line = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-3 ${strong ? 'font-bold text-gray-800' : 'text-gray-600'}`}><span>{label}</span><span className="whitespace-nowrap">{value}</span></div>
  )
  const detailed = v.addons.length > 0 || v.discount > 0
  return (
    <div className="mt-3 bg-gray-50 rounded-xl px-3 py-2.5 text-xs">
      <p className="font-bold text-gray-700 mb-1.5">上次消費 · {fmtMDY(v.date)}{v.groomer && <span className="font-normal text-gray-500"> · ✂️ {v.groomer.split(' ')[0]}</span>}</p>
      {v.amount === null ? <><p className="text-gray-600">{v.service}</p><p className="text-gray-500 mt-0.5">沒有記錄金額</p></> : (
        <div className="space-y-1">
          {line(v.service, fmtMoney(detailed && v.base !== null ? v.base : v.amount))}
          {v.addons.map((a, i) => <div key={i}>{line(`＋ ${a.name}`, a.price ? fmtMoney(a.price) : '—')}</div>)}
          {v.discount > 0 && line(`折扣${v.discountLabel ? `（${v.discountLabel}）` : ''}`, `−${fmtMoney(v.discount)}`)}
          <div className="border-t border-gray-200 pt-1">{line(`消費${v.method ? `（${v.method}）` : ''}`, fmtMoney(v.amount), true)}</div>
          {line('小費', v.tip ? fmtMoney(v.tip) : '—')}
        </div>
      )}
    </div>
  )
}

export function RecallPanel({ pet, info, onSave }: { pet: PetSettings & { id: string; name: string }; info: RecallInfo; onSave: SavePet }) {
  const [showSpend, setShowSpend] = useState(false)
  const [note, setNote] = useState(pet.booking_note ?? '')
  useEffect(() => { setNote(pet.booking_note ?? '') }, [pet.booking_note])
  const next = (kind: VisitKind, weeks?: number | null) =>
    weeks == null ? '未設定' : weeks === 0 ? '不需要' : (() => { const v = info.plan.find(p => p.kind === kind); return v ? fmtMD(v.date) : info.plan.length > 0 && kind === 'bath' ? '併入美容' : '—' })()

  return (
    <div className="mx-4 mb-3 space-y-3">
      <div className="border-t border-gray-100 pt-3 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-sm font-bold text-gray-700 flex items-center gap-2">多久回來一次 <StatusChip info={info} /></p>
          {info.avgWeeks !== null && <p className="text-xs text-gray-500">整體平均每 {info.avgWeeks} 週來店一次</p>}
        </div>
        <WeeksRow kind="bath" value={pet.bath_weeks} options={BATH_OPTIONS} cycle={cycleText(info.bathCycle)} next={next('bath', pet.bath_weeks)} onSave={w => onSave({ bath_weeks: w })} />
        <WeeksRow kind="groom" value={pet.groom_weeks} options={GROOM_OPTIONS} cycle={cycleText(info.groomCycle)} next={next('groom', pet.groom_weeks)} onSave={w => onSave({ groom_weeks: w })} />
        {info.plan.length > 0 && (
          <div>
            <p className="text-xs text-gray-500 mb-1.5">接下來的安排</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {info.plan.map((v, i) => (
                <div key={i} className={`rounded-xl px-3 py-2 ${v.kind === 'groom' ? 'bg-amber-100 text-amber-900' : 'bg-sky-100 text-sky-900'}`}>
                  <p className="font-bold">{fmtMD(v.date)}{i === 0 && info.daysLeft !== null && info.daysLeft < 0 && <span className="text-xs font-semibold text-red-700 ml-1">逾期 {-info.daysLeft} 天</span>}</p>
                  <p className="text-xs font-semibold">{v.kind === 'groom' ? '✂️ 美容（含洗澡）' : '🛁 洗澡'}</p>
                </div>
              ))}
            </div>
            {!!pet.bath_weeks && !!pet.groom_weeks && <p className="text-[11px] text-gray-500 mt-1.5">洗澡後不到 2 週就要美容時，會合併成一次美容（美容已包含洗澡）。</p>}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-xs text-gray-500">
            {info.lastBath && <>上次洗澡 {fmtMD(info.lastBath)}</>}{info.lastBath && info.lastGroom && ' · '}{info.lastGroom && <>上次美容 {fmtMD(info.lastGroom)}</>}
          </p>
          <button type="button" aria-pressed={!!pet.recall_paused} onClick={() => onSave({ recall_paused: !pet.recall_paused })}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">
            {pet.recall_paused ? '恢復提醒' : '暫停提醒'}
          </button>
        </div>
      </div>

      <div className="border-t border-gray-100 pt-3">
        <label className="block text-sm font-bold text-gray-700">預約備註
          <textarea rows={2} value={note} maxLength={1000} onChange={e => setNote(e.target.value)}
            onBlur={() => { const t = note.trim(); if (t !== (pet.booking_note ?? '')) onSave({ booking_note: t || null }) }}
            placeholder="例如：只能約週末、指定美容師、兩隻要一起約…"
            className="mt-1.5 block w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-normal text-gray-700 bg-white placeholder:text-gray-400 placeholder:italic placeholder:[-webkit-text-fill-color:#9ca3af] focus:outline-none focus:ring-2 focus:ring-sky-300" />
        </label>
      </div>

      {info.visits.length === 0 && (
        <p className="border-t border-gray-100 pt-3 text-xs text-gray-500">還沒有消費紀錄{info.booked ? `：第一次預約是 ${fmtMD(info.booked)}，完成付款後會顯示價格` : ''}</p>
      )}
      {info.visits.length > 0 && (
        <div className="border-t border-gray-100 pt-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex flex-wrap gap-x-7 gap-y-2">
              {[['累計消費', fmtMoney(info.totalSpent)], ['平均每次', info.paidVisits ? fmtMoney(Math.round(info.totalSpent / info.paidVisits)) : '—'], ['來店次數', `${info.visits.length} 次`]].map(([l, v]) => (
                <div key={l}><p className="text-[11px] text-gray-500">{l}</p><p className="text-base font-bold text-gray-800">{v}</p></div>
              ))}
            </div>
            <button type="button" aria-expanded={showSpend} onClick={() => setShowSpend(s => !s)}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">{showSpend ? '收起全部紀錄' : '看全部紀錄'}</button>
          </div>
          <LastVisit v={info.visits[0]} />
          {showSpend && (
            <div className="mt-2 border border-gray-100 rounded-xl overflow-auto max-h-80">
              <table className="w-full text-xs min-w-[440px]">
                <thead className="bg-gray-50 text-gray-500 sticky top-0"><tr>
                  <th className="text-left font-semibold px-3 py-2">日期</th><th className="text-left font-semibold px-3 py-2">服務</th>
                  <th className="text-left font-semibold px-3 py-2">美容師</th><th className="text-right font-semibold px-3 py-2">消費</th><th className="text-right font-semibold px-3 py-2">小費</th>
                </tr></thead>
                <tbody>{info.visits.map(v => (
                  <tr key={v.id} className="border-t border-gray-100 text-gray-700">
                    <td className="px-3 py-2 whitespace-nowrap">{fmtMDY(v.date)}</td><td className="px-3 py-2">{v.service}</td>
                    <td className="px-3 py-2">{(v.groomer ?? '').split(' ')[0] || '—'}</td>
                    <td className="px-3 py-2 text-right font-semibold">{v.amount === null ? '—' : fmtMoney(v.amount)}</td>
                    <td className="px-3 py-2 text-right">{v.tip ? fmtMoney(v.tip) : '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Per-client on/off for automatic come-back texts. Off by default.
export function AutoTextSwitch({ on, optedIn, label, onChange }: { on: boolean; optedIn: boolean; label: string; onChange: (on: boolean) => void }) {
  const locked = !optedIn && !on
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={locked} title={locked ? '客人未同意簡訊，不能開啟' : undefined}
      onClick={() => onChange(!on)} className="inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed">
      <span className={`relative w-10 h-6 rounded-full transition-colors ${on ? 'bg-emerald-600' : 'bg-gray-300'}`}>
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
      </span>
      <span className={`text-xs font-bold ${on ? 'text-emerald-700' : 'text-gray-500'}`}>{on ? 'ON' : 'OFF'}</span>
    </button>
  )
}

export function OwnerSmsLanguage({ clientName, lang, optedIn, autoOn, pets, onSave, onAuto }: {
  clientName: string; lang?: string | null; optedIn: boolean; autoOn: boolean; onAuto: (on: boolean) => void
  pets: { name: string; info: RecallInfo }[]; onSave: (l: SmsLang) => void
}) {
  const current = (SMS_LANGS.find(l => l.key === lang)?.key ?? 'en') as SmsLang
  const first = pets
    .filter(p => p.info.plan[0] && ['ok', 'soon'].includes(p.info.status))
    .sort((a, b) => a.info.plan[0].date.localeCompare(b.info.plan[0].date))[0]
  return (
    <div className="flex items-start gap-2 pt-2 border-t border-gray-100">
      <span className="text-gray-400 mt-0.5">💬</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1">
          <p className="text-sm font-semibold text-gray-700">自動回訪提醒</p>
          <AutoTextSwitch on={autoOn} optedIn={optedIn} label="自動回訪提醒" onChange={onAuto} />
        </div>
        <p className="text-[11px] text-gray-500 mb-2">{autoOn ? '已開啟：等自動簡訊功能上線後才會開始發送' : '關閉中：不會自動發回訪簡訊'}</p>
        <p className="text-xs text-gray-400 mb-1">回訪簡訊語言</p>
        <div role="group" aria-label="回訪簡訊語言" className="flex flex-wrap gap-1.5">
          {SMS_LANGS.map(l => (
            <button key={l.key} type="button" aria-pressed={current === l.key} onClick={() => { if (lang !== l.key) onSave(l.key) }}
              className={`text-xs font-semibold px-3 py-1.5 rounded-lg border ${current === l.key ? 'bg-sky-700 border-sky-700 text-white' : 'bg-white border-gray-200 text-gray-600 hover:border-sky-400'}`}>{l.label}</button>
          ))}
        </div>
        {first && (
          <div className="mt-2">
            <p className="text-[11px] text-gray-500 mb-1">簡訊預覽</p>
            <p className="text-xs text-gray-700 bg-gray-100 rounded-xl rounded-bl-sm px-3 py-2 whitespace-pre-line break-words">
              {recallMessage({ lang: current, clientName, petName: first.name, kind: first.info.plan[0].kind, link: bookingLink(current) })}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
