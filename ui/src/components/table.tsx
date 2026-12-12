import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react'

export type SortDir = 'asc' | 'desc'
type Getter<T> = (row: T) => string | number | null | undefined

/** Client-side sort over a keyed set of getters. Nulls sort last either way. */
export function useSort<T>(rows: T[], getters: Record<string, Getter<T>>, initial: [string, SortDir]) {
  const [[key, dir], setSort] = useState<[string, SortDir]>(initial)
  const sorted = useMemo(() => {
    const g = getters[key]
    if (!g) return rows
    return [...rows].sort((a, b) => {
      const x = g(a), y = g(b)
      if (x == null && y == null) return 0
      if (x == null) return 1
      if (y == null) return -1
      const c = x < y ? -1 : x > y ? 1 : 0
      return dir === 'asc' ? c : -c
    })
  }, [rows, key, dir]) // eslint-disable-line react-hooks/exhaustive-deps
  const th = (k: string, label: ReactNode, right = false) => (
    <th className={right ? 'r' : undefined} aria-sort={key === k ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button className="sort-btn" data-active={key === k} onClick={() => setSort([k, key === k && dir === 'desc' ? 'asc' : 'desc'])}>
        {label}{key === k ? (dir === 'asc' ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />) : <ArrowUpDown aria-hidden style={{ opacity: 0.4 }} />}
      </button>
    </th>
  )
  return { sorted, th }
}

export function usePage<T>(rows: T[], size: number) {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const p = Math.min(page, pages - 1)
  return { slice: rows.slice(p * size, p * size + size), page: p, pages, setPage, total: rows.length, size }
}

export function Pager({ page, pages, setPage, total, size, noun }: { page: number; pages: number; setPage: (p: number) => void; total: number; size: number; noun: string }) {
  if (!total) return null
  return (
    <div className="table-foot">
      <span>{page * size + 1} to {Math.min(total, (page + 1) * size)} of {total} {noun}</span>
      <span className="row">
        <button className="btn btn-sm btn-icon" onClick={() => setPage(page - 1)} disabled={page === 0} aria-label="Previous page"><ChevronLeft aria-hidden /></button>
        <span className="mono">{page + 1} / {pages}</span>
        <button className="btn btn-sm btn-icon" onClick={() => setPage(page + 1)} disabled={page >= pages - 1} aria-label="Next page"><ChevronRight aria-hidden /></button>
      </span>
    </div>
  )
}
