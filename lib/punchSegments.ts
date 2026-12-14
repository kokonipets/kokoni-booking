// Split a clock-in session at its breaks, so a day reads "8:46a–12:40p · 1:16p–6:04p"
// instead of one span with a hidden break total.
export type PunchSession = { start: string; end: string | null; breaks?: { start: string; end: string | null }[] }

export function workSegments(s: PunchSession): { start: string; end: string | null }[] {
  const brs = (s.breaks || []).filter(b => b.start).slice().sort((a, b) => a.start.localeCompare(b.start))
  if (!brs.length) return [{ start: s.start, end: s.end }]
  const out: { start: string; end: string | null }[] = []
  let cur: string | null = s.start
  for (const b of brs) {
    if (cur) out.push({ start: cur, end: b.start })
    cur = b.end // null = break still going
  }
  if (cur) out.push({ start: cur, end: s.end })
  return out
}
