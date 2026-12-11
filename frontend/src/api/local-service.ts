import { MODULE_BY_KEY } from '@/data/modules'
import {
  BIRD_SEASON_REPORTS,
  listBirdReviews,
  allRows,
  listRows,
  nextReviewId,
  resetRows,
  resetBirdReviews,
  saveBirdReviews,
  saveRows,
} from '@/data/local-store'
import type {
  ActionResult,
  BirdReview,
  BirdReviewResult,
  BirdReviewSource,
  BirdSeasonReport,
  EntryRow,
  ModuleMeta,
  OverviewResult,
  PageResult,
} from '@/data/types'
import { domainFor } from '@/domain'

// 会写进数据的「往回走」动作：命中就把这条记录标成异常态，看板上能一眼看出来。
const NEGATIVE_ACTIONS = ['撤回', '撤销', '作废', '拒绝', '驳回', '停用', '忽略', '下线', '回滚']

export function moduleMeta(key: string): ModuleMeta {
  const meta = MODULE_BY_KEY.get(key)
  if (!meta) {
    throw new Error(`没有登记名为 ${key} 的业务模块`)
  }
  return meta
}

/** 标识类字段：查询词命中完整取值时按整值匹配，避免「北岭-7」带出「北岭-70」。 */
const IDENTIFIER_FIELD = /(编号|样线|站点|水体|区域)$/

export function filterRows(rows: EntryRow[], filters: Record<string, string>): EntryRow[] {
  const pairs = Object.entries(filters).filter(([, value]) => value.trim() !== '')
  if (pairs.length === 0) {
    return rows
  }
  // 先按字段收集完整取值，供「整值精确匹配」用，避免每行重复扫描全量。
  const exactValues = new Map<string, Set<string>>()
  for (const [field] of pairs) {
    if (IDENTIFIER_FIELD.test(field)) {
      exactValues.set(field, new Set(rows.map((row) => String(row[field] ?? ''))))
    }
  }
  return rows.filter((row) =>
    pairs.every(([field, value]) => {
      const query = value.trim()
      const cell = String(row[field] ?? '')
      if (exactValues.get(field)?.has(query)) {
        return cell === query
      }
      return cell.includes(query)
    }),
  )
}

/** 首屏只交付当前页，3200 条鸟类调查也不会一次性挂到 DOM 上。 */
export const DEFAULT_PAGE_SIZE = 100

function statusCountsFor(rows: EntryRow[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const row of rows) {
    const status = String(row.status)
    counts[status] = (counts[status] ?? 0) + 1
  }
  return counts
}

export function listEntries(
  key: string,
  filters: Record<string, string> = {},
  page = 1,
  size = DEFAULT_PAGE_SIZE,
): PageResult {
  const matched = filterRows(listRows(key), filters)
  const safeSize = Math.max(1, Math.floor(size) || DEFAULT_PAGE_SIZE)
  const pageCount = Math.max(1, Math.ceil(matched.length / safeSize))
  const safePage = Math.min(Math.max(1, Math.floor(page) || 1), pageCount)
  const start = (safePage - 1) * safeSize
  return {
    items: matched.slice(start, start + safeSize),
    total: matched.length,
    page: safePage,
    size: safeSize,
    statusCounts: statusCountsFor(matched),
  }
}

export function createEntry(key: string, values: Record<string, string>): ActionResult {
  const meta = moduleMeta(key)
  const missing = domainFor(key).validate(values)
  if (missing.length) {
    return { ok: false, message: `缺少必填字段：${missing.join('、')}` }
  }
  const rows = listRows(key)
  const id = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
  const entry: EntryRow = {
    id,
    ...Object.fromEntries(meta.fields.map((field) => [field, values[field]?.trim() ?? ''])),
    status: meta.statuses[0],
    pending: true,
    abnormal: false,
  }
  saveRows(key, [...rows, entry])
  return { ok: true, message: `${meta.entity}已登记` }
}

export function runAction(key: string, id: number, action: string): ActionResult {
  // 按登记编号的动作只绑定到这一笔记录，换屏、翻页后也不会落到同名的另一笔上。
  if (key === 'bird' && action === '撤回记录') {
    const row = listRows('bird').find((item) => Number(item.id) === id)
    if (row && String(row['登记编号'])) return withdrawBirdRegistration(String(row['登记编号']))
  }
  const meta = moduleMeta(key)
  const target = domainFor(key).actionTarget(action)
  if (!target) {
    return { ok: false, message: `${meta.entity}没有登记「${action}」这个动作` }
  }
  const rows = listRows(key)
  const index = rows.findIndex((row) => Number(row.id) === id)
  if (index < 0) {
    return { ok: false, message: `没有找到编号为 ${id} 的${meta.entity}` }
  }
  const hold = meta.hold
  if (hold && action === hold.action) {
    const link = rows[index][hold.match_field]
    if (!link || listRows(hold.source).some(row => row[hold.match_field] === link && row.status === hold.source_status)) {
      return { ok: false, message: hold.message }
    }
  }
  const lastStatus = meta.statuses[meta.statuses.length - 1]
  // 已撤回的记录不能借「确认记录」回到已确认，否则交接后旧调查会重新生效。
  if (rows[index].status === '已撤回' && target === '已确认') {
    return { ok: false, message: `登记编号 ${rows[index]['登记编号'] ?? id} 已撤回，不能重新确认；请另建新登记` }
  }
  const updated: EntryRow = {
    ...rows[index],
    status: target,
    pending: target !== lastStatus && target !== '已确认',
    abnormal: NEGATIVE_ACTIONS.some((verb) => action.startsWith(verb)),
  }
  const next = [...rows]
  next[index] = updated
  saveRows(key, next)
  // 鸟类调查撤回后，已出过的复核回执仍保留当时采用的编号与计数；
  // 但尚未回交的整线复核不能再拿其它编号办正式采用，由 adoptBirdReview 拦住。
  return { ok: true, message: `${meta.entity}已${action}，当前状态「${target}」` }
}

export function resetModule(key: string): PageResult {
  resetRows(key)
  if (key === 'bird') resetBirdReviews()
  return listEntries(key)
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function exportEntries(
  key: string,
  filters: Record<string, string> = {},
): { filename: string; content: string } {
  const meta = moduleMeta(key)
  const header = ['id', ...meta.fields, 'status']
  const lines = [header.map(csvCell).join(',')]
  for (const row of filterRows(listRows(key), filters)) {
    lines.push([row.id, ...meta.fields.map((field) => row[field] ?? ''), row.status].map(csvCell).join(','))
  }
  return { filename: `${meta.key}.csv`, content: `\uFEFF${lines.join('\n')}` }
}

export function downloadEntries(key: string, filters: Record<string, string> = {}): void {
  const { filename, content } = exportEntries(key, filters)
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export function loadOverview(): OverviewResult {
  const rows = allRows()
  const modules = [...MODULE_BY_KEY.values()].map((meta) => {
    const entries = rows[meta.key] ?? []
    return {
      name: meta.name,
      created: entries.length,
      pending: entries.filter((row) => row.pending).length,
      abnormal: entries.filter((row) => row.abnormal).length,
    }
  })
  const cards = [
    { label: '业务模块', value: modules.length },
    { label: '登记总量', value: modules.reduce((sum, item) => sum + item.created, 0) },
    { label: '待处理', value: modules.reduce((sum, item) => sum + item.pending, 0) },
    { label: '异常量', value: modules.reduce((sum, item) => sum + item.abnormal, 0) },
  ]
  return { cards, modules }
}


export function getOverview() {
  const all = allRows()
  const plots = all['plot'] || []
  const quadrats = all['quadrat'] || []
  const wildlifes = all['wildlife'] || []
  const summaries = all['summary'] || []
  const species = [...new Set(wildlifes.map(w => w['物种名称']).filter(Boolean))]
  return {
    totalPlots: plots.length,
    confirmedPlots: plots.filter(p => p.status === '已确认').length,
    pendingQuadrats: quadrats.filter(q => q.pending).length,
    speciesCount: species.length,
    summariesCompleted: summaries.filter(s => s.status === '已确认').length,
  }
}

// ==== 鸟类复核清单 ====
// 复核按登记编号识别记录：同一样线上同名或换屏都不会把另一笔记录当成这一笔。

export const BIRD_REVIEW_SEGMENTS = ['北坡子站', '山脊子站', '东谷子站']

function asSource(row: EntryRow): BirdReviewSource {
  return {
    rowId: Number(row.id),
    登记编号: String(row['登记编号'] ?? ''),
    数量: Number(row['遇见数量']) || 0,
    状态: String(row.status),
  }
}

function findBirdRow(registrationNo: string): EntryRow | undefined {
  return listRows('bird').find((row) => String(row['登记编号']) === registrationNo)
}

/** 只把已确认、未撤回且确属该样线的记录当作可采用的复核来源。 */
function resolveSources(transect: string, registrationNos: string[]): { sources?: BirdReviewSource[]; message?: string } {
  const rows = listRows('bird').filter((row) => String(row['调查样线']) === transect)
  const sources: BirdReviewSource[] = []
  const seen = new Set<string>()

  for (const no of registrationNos) {
    const code = String(no).trim()
    if (!code || seen.has(code)) continue
    seen.add(code)
    const row = rows.find((item) => String(item['登记编号']) === code)
    if (!row) {
      return { message: `样线${transect}上没有登记编号为 ${code} 的记录` }
    }
    if (row.status === '已撤回') {
      return { message: `登记编号 ${code} 已撤回，不能作为新复核的采用来源` }
    }
    if (row.status !== '已确认') {
      return { message: `登记编号 ${code} 当前状态为「${row.status}」，需已确认才能办理复核` }
    }
    sources.push(asSource(row))
  }

  if (!sources.length) {
    return { message: '复核至少要采用一笔已确认的登记记录' }
  }
  return { sources }
}

export function listBirdReviewEntries(transect = '', receiptNo = ''): BirdReview[] {
  return listBirdReviews().filter(
    (review) =>
      (!transect.trim() || review.transect.includes(transect.trim())) &&
      (!receiptNo.trim() || review.receiptNo.includes(receiptNo.trim())),
  )
}

export function createBirdReview(input: {
  transect: string
  registrationNos: string[]
  mode: '局部采用' | '整线复核'
  segment?: string
  note?: string
}): BirdReviewResult {
  const transect = input.transect.trim()
  if (!transect) return { ok: false, message: '请填写调查样线' }
  const resolved = resolveSources(transect, input.registrationNos)
  if (!resolved.sources) return { ok: false, message: resolved.message ?? '复核来源无效' }

  const segment = (input.segment ?? BIRD_REVIEW_SEGMENTS[0]).trim() || BIRD_REVIEW_SEGMENTS[0]
  const adoptedCount = resolved.sources.reduce((sum, item) => sum + item.数量, 0)
  const id = nextReviewId()
  const receiptNo = `RPT-2026-${String(id).padStart(3, '0')}`
  const review: BirdReview = {
    id,
    receiptNo,
    transect,
    mode: input.mode,
    status: input.mode === '局部采用' ? '局部采用' : '待复测',
    sources: resolved.sources,
    adoptedSources: input.mode === '局部采用' ? resolved.sources : [],
    // 整线复核保留原计数，回交前不能拿别的登记编号办正式采用。
    adoptedCount: input.mode === '局部采用' ? adoptedCount : 0,
    originalNo: resolved.sources[0].登记编号,
    retest: { segment, status: '待派发', dispatchNo: '' },
    createdAt: new Date().toISOString().slice(0, 10),
    note: input.note?.trim() ?? '',
  }
  saveBirdReviews([...listBirdReviews(), review])
  return {
    ok: true,
    message: `${review.receiptNo} 已建单；北坡复测待派发`,
    review,
  }
}

/** 派出北坡复测，形成可领取的工单。 */
export function dispatchBirdRetest(reviewId: number, segment?: string): BirdReviewResult {
  const reviews = listBirdReviews()
  const index = reviews.findIndex((item) => item.id === reviewId)
  if (index < 0) return { ok: false, message: `没有找到编号为 ${reviewId} 的复核单` }
  const review = reviews[index]
  if (review.status === '已办结') return { ok: false, message: '该复核单已办结，不能再派复测' }
  if (review.retest.status === '已领取' || review.retest.status === '已回交') {
    return { ok: true, message: `复测 ${review.retest.dispatchNo} 已发出`, review }
  }
  const nextSegment = (segment ?? review.retest.segment).trim() || '北坡子站'
  const updated: BirdReview = {
    ...review,
    retest: {
      segment: nextSegment,
      status: '待领取',
      dispatchNo: review.retest.dispatchNo || `RT-${review.receiptNo.slice(4)}`,
    },
  }
  reviews[index] = updated
  saveBirdReviews(reviews)
  return { ok: true, message: `${nextSegment}复测已发出，接班人可以领取`, review: updated }
}

/** 接班人领取复测工单。 */
export function claimBirdRetest(reviewId: number): BirdReviewResult {
  const reviews = listBirdReviews()
  const index = reviews.findIndex((item) => item.id === reviewId)
  if (index < 0) return { ok: false, message: `没有找到编号为 ${reviewId} 的复核单` }
  const review = reviews[index]
  if (review.retest.status !== '待领取') {
    return { ok: false, message: '没有可领取的复测工单，请先派出北坡复测' }
  }
  const updated: BirdReview = { ...review, retest: { ...review.retest, status: '已领取' } }
  reviews[index] = updated
  saveBirdReviews(reviews)
  return { ok: true, message: `${updated.retest.segment}复测已领取，等待外业组回交`, review: updated }
}

/** 外业组回交复测，原复核单回到可续办状态。 */
export function returnBirdRetest(reviewId: number, measuredCount?: number): BirdReviewResult {
  const reviews = listBirdReviews()
  const index = reviews.findIndex((item) => item.id === reviewId)
  if (index < 0) return { ok: false, message: `没有找到编号为 ${reviewId} 的复核单` }
  const review = reviews[index]
  if (review.retest.status !== '已领取') {
    return { ok: false, message: '复测尚未领取，不能回交' }
  }
  const updated: BirdReview = {
    ...review,
    status: '待续办',
    retest: { ...review.retest, status: '已回交' },
    note: measuredCount === undefined
      ? review.note
      : `${review.note ? `${review.note}；` : ''}复测回交实测 ${measuredCount} 只`,
  }
  reviews[index] = updated
  saveBirdReviews(reviews)
  return { ok: true, message: `${review.receiptNo} 已回交，可继续办理原单`, review: updated }
}

/**
 * 续办 / 正式采用。
 * - 待复测：回交前不能办正式采用，也不能拿 B-18 这类其它登记先采用。
 * - 待续办：外业回交后按实际采用的登记编号落账。
 * - 局部采用 / 已办结：回执已出，不能重复采用。
 */
export function adoptBirdReview(reviewId: number, registrationNos?: string[]): BirdReviewResult {
  const reviews = listBirdReviews()
  const index = reviews.findIndex((item) => item.id === reviewId)
  if (index < 0) return { ok: false, message: `没有找到编号为 ${reviewId} 的复核单` }
  const review = reviews[index]
  if (review.status === '已办结' || review.status === '局部采用') {
    return { ok: false, message: '该复核单已经出过回执，不能重复采用' }
  }
  if (review.status === '待复测') {
    return { ok: false, message: '北坡复测尚未回交，不能办正式采用' }
  }

  const codes = registrationNos?.length ? registrationNos : review.sources.map((item) => item.登记编号)
  // 已撤回的登记编号不能进入正式采用；整线复核续办时要改用当前有效的登记编号。
  const resolved = resolveSources(review.transect, codes)
  if (!resolved.sources) return { ok: false, message: resolved.message ?? '采用来源无效' }
  if (!review.retest.segment) {
    return { ok: false, message: '缺少复测子站信息，不能办结' }
  }

  const updated: BirdReview = {
    ...review,
    status: '已办结',
    adoptedSources: resolved.sources,
    adoptedCount: resolved.sources.reduce((sum, item) => sum + item.数量, 0),
  }
  reviews[index] = updated
  saveBirdReviews(reviews)
  return { ok: true, message: `${review.receiptNo} 已办结，实际采用 ${updated.adoptedSources.map((item) => item.登记编号).join('、')}`, review: updated }
}

/** 撤回调查登记：既是工作台动作，也供外业组按登记编号直接撤回原调查。 */
export function withdrawBirdRegistration(registrationNo: string): ActionResult {
  const rows = listRows('bird')
  const index = rows.findIndex((row) => String(row['登记编号']) === registrationNo.trim())
  if (index < 0) return { ok: false, message: `没有找到登记编号为 ${registrationNo.trim()} 的鸟类调查` }
  if (rows[index].status === '已撤回') {
    return { ok: true, message: `登记编号 ${registrationNo.trim()} 已撤回` }
  }
  const next = [...rows]
  next[index] = { ...rows[index], status: '已撤回', pending: false, abnormal: true }
  saveRows('bird', next)
  return { ok: true, message: `登记编号 ${registrationNo.trim()} 已撤回作废` }
}

/** 回执按回执编号查询；旧季报按当时的回执编号查历史计数。 */
export function getBirdReceipt(receiptNo: string): { review?: BirdReview; report?: BirdSeasonReport } | null {
  const code = receiptNo.trim()
  if (!code) return null
  const review = listBirdReviews().find((item) => item.receiptNo === code)
  if (review) return { review }
  const report = BIRD_SEASON_REPORTS.find((item) => item.receiptNo === code)
  if (report) return { report }
  return null
}

/** 按登记编号反查：撤回后仍能核查得到该笔登记。 */
export function findBirdRegistration(registrationNo: string): EntryRow | undefined {
  return findBirdRow(registrationNo.trim())
}
