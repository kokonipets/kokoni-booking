'use client'

import { useState } from 'react'

// Pet birthday: month is enough; day and year are optional.
// Stored in the DATE column as YYYY-MM-DD. With no year picked it's saved as 2000
// (a leap year, so Feb 29 is valid) — 2000 means "year unknown". No day = 01.
const PLACEHOLDER_YEAR = '2000'

const MONTHS: Record<'en' | 'zh-tw' | 'zh-cn', string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  'zh-tw': ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
  'zh-cn': ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
}
const LABELS = {
  en: { month: 'Month', day: 'Day', year: 'Year' },
  'zh-tw': { month: '月', day: '日', year: '年' },
  'zh-cn': { month: '月', day: '日', year: '年' },
}
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

function parse(value: string): { y: string; m: string; d: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '')
  return match ? { y: match[1] === PLACEHOLDER_YEAR ? '' : match[1], m: match[2], d: match[3] } : { y: '', m: '', d: '' }
}
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
const daysIn = (m: string, y: string) => {
  if (!m) return 31
  const n = DAYS_IN_MONTH[parseInt(m, 10) - 1]
  return m === '02' && y && !isLeap(parseInt(y, 10)) ? 28 : n
}

export default function BirthdayPicker({ value, onChange, lang = 'en' }: {
  value: string
  onChange: (v: string) => void
  lang?: 'en' | 'zh-tw' | 'zh-cn'
}) {
  const initial = parse(value)
  const [month, setMonth] = useState(initial.m)
  const [day, setDay] = useState(initial.d)
  const [year, setYear] = useState(initial.y)

  const emit = (y: string, m: string, d: string) => {
    onChange(m ? `${y || PLACEHOLDER_YEAR}-${m}-${d || '01'}` : '')
  }
  // Pick a valid day for the new month/year (drops Feb 30 etc.)
  const fitDay = (d: string, m: string, y: string) => (d && parseInt(d, 10) > daysIn(m, y) ? '' : d)

  const maxDay = daysIn(month, year)
  const thisYear = new Date().getFullYear()
  const years = Array.from({ length: 26 }, (_, i) => String(thisYear - i))
  const cls = 'w-full min-w-0 border border-gray-200 rounded-xl px-3 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-400'

  return (
    <div className="grid grid-cols-3 gap-2">
      <select
        value={month}
        aria-label={LABELS[lang].month}
        onChange={e => {
          const m = e.target.value
          const d = m ? fitDay(day, m, year) : ''
          setMonth(m); setDay(d)
          emit(year, m, d)
        }}
        className={cls}
      >
        <option value="">{LABELS[lang].month}</option>
        {MONTHS[lang].map((name, i) => (
          <option key={i} value={String(i + 1).padStart(2, '0')}>{name}</option>
        ))}
      </select>
      <select
        value={day}
        aria-label={LABELS[lang].day}
        disabled={!month}
        onChange={e => { setDay(e.target.value); emit(year, month, e.target.value) }}
        className={`${cls} disabled:opacity-50`}
      >
        <option value="">{LABELS[lang].day}</option>
        {Array.from({ length: maxDay }, (_, i) => String(i + 1).padStart(2, '0')).map(d => (
          <option key={d} value={d}>{parseInt(d, 10)}</option>
        ))}
      </select>
      <select
        value={year}
        aria-label={LABELS[lang].year}
        onChange={e => {
          const y = e.target.value
          const d = fitDay(day, month, y)
          setYear(y); setDay(d)
          emit(y, month, d)
        }}
        className={cls}
      >
        <option value="">{LABELS[lang].year}</option>
        {years.map(y => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  )
}
