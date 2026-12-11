import { SEED_ROWS } from './seed'
import type { BirdReview, BirdSeasonReport, EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
const STORAGE_KEY = 'eco-monitor:entries'
const REVIEW_KEY = 'eco-monitor:bird-reviews'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): Record<string, EntryRow[]> {
  const fallback = clone(SEED_ROWS)
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    return { ...fallback, ...parsed }
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: Record<string, EntryRow[]> | null = null

export function allRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

export function saveRows(key: string, rows: EntryRow[]): void {
  const next = { ...allRows(), [key]: rows }
  cache = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}

// ==== 鸟类复核清单 ====
// 复核回执与调查记录分开存放：调查被撤回后回执仍要能查到当时采用的登记编号和计数。

// 旧季报是历史快照，只读；复核办理不会改写它。
export const BIRD_SEASON_REPORTS: BirdSeasonReport[] = [
  {
    id: 1,
    receiptNo: 'RPT-2025-Q4-77',
    transect: '北岭-7',
    registrationNo: 'H-3206',
    measuredCount: 7,
    recordedAt: '2025-12-28',
    note: '北坡子站缺证，当季按 7 只暂记',
  },
  {
    id: 2,
    receiptNo: 'RPT-2025-Q4-18',
    transect: '北岭-7',
    registrationNo: 'B-18',
    measuredCount: 3,
    recordedAt: '2025-12-28',
    note: '接班实测 3 只',
  },
]

let reviewCache: BirdReview[] | null = null

function seedReviews(): BirdReview[] {
  // 旧季报只保留在 BIRD_SEASON_REPORTS 里作为历史快照；
  // 当前复核清单从空白开始，避免把有缺证的样线直接显示成已办结。
  return []
}

export function listBirdReviews(): BirdReview[] {
  if (reviewCache === null) {
    if (typeof window === 'undefined' || !window.localStorage) {
      reviewCache = seedReviews()
    } else {
      const raw = window.localStorage.getItem(REVIEW_KEY)
      if (!raw) {
        reviewCache = seedReviews()
        window.localStorage.setItem(REVIEW_KEY, JSON.stringify(reviewCache))
      } else {
        try {
          reviewCache = JSON.parse(raw) as BirdReview[]
        } catch {
          reviewCache = seedReviews()
        }
      }
    }
  }
  return reviewCache
}

export function saveBirdReviews(reviews: BirdReview[]): void {
  reviewCache = reviews
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(REVIEW_KEY, JSON.stringify(reviews))
  }
}

/** 回到空白复核清单；旧季报是只读历史，不随之清除。 */
export function resetBirdReviews(): BirdReview[] {
  reviewCache = []
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(REVIEW_KEY, JSON.stringify([]))
  }
  return reviewCache
}

export function nextReviewId(): number {
  return Math.max(0, ...listBirdReviews().map((item) => item.id)) + 1
}
