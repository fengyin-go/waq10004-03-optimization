import { beforeEach, describe, expect, it } from 'vitest'

import {
  adoptBirdReview,
  claimBirdRetest,
  createBirdReview,
  dispatchBirdRetest,
  findBirdRegistration,
  getBirdReceipt,
  listBirdReviewEntries,
  listEntries,
  resetModule,
  returnBirdRetest,
  runAction,
  withdrawBirdRegistration,
} from '@/api/local-service'
import { listRows, resetBirdReviews } from '@/data/local-store'

const original = () => listRows('bird').find((row) => row['登记编号'] === 'H-3206')!
const successor = () => listRows('bird').find((row) => row['登记编号'] === 'B-18')!

describe('鸟类调查交接', () => {
  beforeEach(() => {
    resetModule('bird')
    resetBirdReviews()
  })

  it('3200 条数据首屏只交付 100 行，总量仍为 3200', () => {
    const first = listEntries('bird', {}, 1, 100)
    expect(listRows('bird')).toHaveLength(3200)
    expect(first.items).toHaveLength(100)
    expect(first.total).toBe(3200)
    expect(first.statusCounts['已确认']).toBeGreaterThan(0)
  })

  it('北岭-7 精确覆盖到含 H-3206 / B-18 的两笔登记', () => {
    const result = listEntries('bird', { 调查样线: '北岭-7' }, 1, 100)
    expect(result.total).toBe(2)
    expect(result.items.map((row) => row['登记编号']).sort()).toEqual(['B-18', 'H-3206'])
    // 末端样线也能查到
    expect(listEntries('bird', { 调查样线: '北岭-80' }, 1, 100).total).toBe(78)
  })

  it('H-3206 撤回后不能作为新复核，B-18 的 3 只可独立采用', () => {
    expect(withdrawBirdRegistration('H-3206').ok).toBe(true)
    expect(findBirdRegistration('H-3206')?.status).toBe('已撤回')
    const rejected = createBirdReview({ transect: '北岭-7', registrationNos: ['H-3206'], mode: '局部采用' })
    expect(rejected.ok).toBe(false)
    const accepted = createBirdReview({ transect: '北岭-7', registrationNos: ['B-18'], mode: '局部采用' })
    expect(accepted.ok).toBe(true)
    expect(accepted.review?.adoptedSources.map((item) => item.登记编号)).toEqual(['B-18'])
    expect(accepted.review?.adoptedCount).toBe(3)
  })

  it('已撤回调查不能借确认动作恢复', () => {
    expect(runAction('bird', Number(original().id), '撤回记录').ok).toBe(true)
    expect(runAction('bird', Number(original().id), '确认记录').ok).toBe(false)
    expect(findBirdRegistration('H-3206')?.status).toBe('已撤回')
  })

  it('整线复核须派出并领取北坡复测，回交前不能办正式采用', () => {
    const created = createBirdReview({ transect: '北岭-7', registrationNos: ['B-18'], mode: '整线复核' })
    expect(created.ok).toBe(true)
    const id = created.review!.id

    expect(adoptBirdReview(id).ok).toBe(false)
    expect(dispatchBirdRetest(id).review?.retest).toMatchObject({ segment: '北坡子站', status: '待领取' })
    expect(claimBirdRetest(id).review?.retest.status).toBe('已领取')
    expect(adoptBirdReview(id).ok).toBe(false)
    expect(returnBirdRetest(id).review?.status).toBe('待续办')

    const adopted = adoptBirdReview(id, ['B-18'])
    expect(adopted.ok).toBe(true)
    expect(adopted.review?.adoptedSources.map((item) => item.登记编号)).toEqual(['B-18'])
    expect(adopted.review?.adoptedCount).toBe(3)
    expect(listBirdReviewEntries('北岭-7')[0].status).toBe('已办结')
  })

  it('交接回执保留当时计数，旧季报按原回执编号查历史数据', () => {
    const created = createBirdReview({ transect: '北岭-7', registrationNos: ['B-18'], mode: '局部采用' })
    const receipt = getBirdReceipt(created.review!.receiptNo)
    expect(receipt?.review?.adoptedCount).toBe(3)
    withdrawBirdRegistration('B-18')
    const after = getBirdReceipt(created.review!.receiptNo)
    expect(after?.review?.adoptedSources[0]).toMatchObject({ 登记编号: 'B-18', 数量: 3 })

    const old = getBirdReceipt('RPT-2025-Q4-77')
    expect(old?.report).toMatchObject({ registrationNo: 'H-3206', measuredCount: 7 })
  })

  it('登记编号检索覆盖全部样线，包括末端的北岭-80', () => {
    const tail = listRows('bird').find((row) => row['调查样线'] === '北岭-80')!
    const result = listEntries('bird', { 登记编号: String(tail['登记编号']) }, 1, 100)
    expect(result.total).toBe(1)
    expect(result.items[0].id).toBe(tail.id)
    // 「北岭-8」正好是完整样线编号，只返回该样线 40 条，不会带出「北岭-80」
    const partial = listEntries('bird', { 调查样线: '北岭-8' }, 1, 100)
    expect(partial.total).toBe(40)
    expect(partial.items.every((row) => row['调查样线'] === '北岭-8')).toBe(true)
  })

  it('同线同名不会选错记录：B-18 与 H-3206 同时存在时按编号分别识别', () => {
    expect(original()['鸟种名称']).toBe(successor()['鸟种名称'])
    expect(original()['调查样线']).toBe(successor()['调查样线'])
    const created = createBirdReview({ transect: '北岭-7', registrationNos: ['B-18'], mode: '局部采用' })
    expect(created.review?.sources).toHaveLength(1)
    expect(created.review?.sources[0].rowId).toBe(Number(successor().id))
  })
})
