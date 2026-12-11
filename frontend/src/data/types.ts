/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
  /** 按全量匹配结果统计的状态数量，与当前页无关。 */
  statusCounts: Record<string, number>
}

/** 鸟类复核：回执里保存办理当时实际采用的登记编号与计数。 */
export type BirdReviewSource = {
  rowId: number
  登记编号: string
  数量: number
  状态: string
}

export type BirdReviewMode = '局部采用' | '整线复核'

export type BirdRetestStatus = '待派发' | '待领取' | '已领取' | '已回交'

export type BirdRetest = {
  segment: string
  status: BirdRetestStatus
  dispatchNo: string
}

export type BirdReview = {
  id: number
  receiptNo: string
  transect: string
  mode: BirdReviewMode
  /** 局部采用 / 待复测 / 待续办 / 已办结 */
  status: string
  sources: BirdReviewSource[]
  /** 续办时实际落账的记录，与建单时的候选来源分开保存。 */
  adoptedSources: BirdReviewSource[]
  adoptedCount: number
  originalNo: string
  retest: BirdRetest
  createdAt: string
  note: string
}

export type BirdSeasonReport = {
  id: number
  receiptNo: string
  transect: string
  registrationNo: string
  measuredCount: number
  recordedAt: string
  note: string
}

export type BirdReviewResult = ActionResult & {
  review?: BirdReview
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}
