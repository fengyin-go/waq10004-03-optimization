<template>
  <section class="page" data-module="bird-review">
    <header class="page-head">
      <div>
        <h2>鸟类复核接件</h2>
        <p class="page-desc">按调查样线与登记编号识别原调查；复核回执保留办理当时的计数，撤回后仍可凭编号核查。</p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn" data-testid="back-to-bird" to="/bird">返回鸟类调查</RouterLink>
        <button class="btn" data-testid="export-review" type="button" @click="exportReviews">
          下载鸟类复核清单
        </button>
      </div>
    </header>

    <form class="filter-bar" data-testid="registration-lookup" @submit.prevent="lookupRegistration">
      <label class="filter-item">
        <span>按登记编号核查</span>
        <input v-model="lookupNo" data-testid="lookup-registration" placeholder="如 H-3206 / B-18" />
      </label>
      <button class="btn" data-testid="lookup-registration-submit" type="submit">核查登记</button>
      <button class="btn ghost" type="button" data-testid="withdraw-registration" @click="withdrawRegistration">
        撤回作废登记
      </button>
      <button class="btn ghost" type="button" data-testid="lookup-receipt" @click="lookupReceipt">
        按回执编号查计数
      </button>
      <label class="filter-item">
        <span>回执编号</span>
        <input v-model="receiptNo" data-testid="lookup-receipt-no" placeholder="如 RPT-2025-Q4-77" />
      </label>
    </form>

    <p v-if="lookupMessage" class="review-message" data-testid="lookup-message">{{ lookupMessage }}</p>

    <div v-if="lookedUp" class="receipt" data-testid="registration-card">
      <h4>登记 {{ lookedUp.登记编号 }}</h4>
      <p>调查样线：{{ lookedUp.调查样线 }} · 鸟种：{{ lookedUp.鸟种名称 }} · 计数：{{ lookedUp.遇见数量 }}</p>
      <p>当前状态：<strong :data-testid="'lookup-status'">{{ lookedUp.status }}</strong></p>
      <p>{{ lookedUp.附注 }}</p>
    </div>

    <div v-if="receipt" class="receipt" data-testid="review-receipt">
      <h4>回执 {{ receipt.review?.receiptNo ?? receipt.report?.receiptNo }}</h4>
      <template v-if="receipt.review">
        <p>复核单 {{ receipt.review.receiptNo }} · {{ receipt.review.transect }} · {{ receipt.review.status }}</p>
        <p>
          采用登记编号：
          {{ receipt.review.adoptedSources.map((item) => `${item.登记编号}（${item.数量} 只）`).join('、') || '—' }}
        </p>
        <p>
          合计采用 {{ receipt.review.adoptedCount }} 只；
          复测 {{ receipt.review.retest.segment }} {{ receipt.review.retest.status }}
        </p>
      </template>
      <template v-else-if="receipt.report">
        <p>旧季报 {{ receipt.report.receiptNo }} · {{ receipt.report.transect }}</p>
        <p>登记编号 {{ receipt.report.registrationNo }} 实测 {{ receipt.report.measuredCount }} 只（{{ receipt.report.recordedAt }}）</p>
        <p>{{ receipt.report.note }}</p>
      </template>
    </div>

    <div class="review-panel" data-testid="line-counts">
      <header class="review-head">
        <div>
          <h3>本样线现场计数</h3>
          <p class="page-desc">复核员以此页的实地计数为准；已撤回的记录仍显示，但不能作为新复核来源。</p>
        </div>
        <button class="btn" data-testid="load-line-counts" type="button" @click="loadLineCounts">按样线取现场计数</button>
      </header>
      <div v-if="lineRows.length" class="table-scroll">
        <table class="data-table review-table">
          <thead>
            <tr><th>登记编号</th><th>调查样线</th><th>鸟种名称</th><th>遇见数量</th><th>状态</th><th>负责人</th></tr>
          </thead>
          <tbody>
            <tr v-for="row in lineRows" :key="String(row.id)" :data-testid="`line-row-${row['登记编号']}`" :data-status="String(row.status)">
              <td>{{ row['登记编号'] }}</td>
              <td>{{ row['调查样线'] }}</td>
              <td>{{ row['鸟种名称'] }}</td>
              <td>{{ row['遇见数量'] }}</td>
              <td>{{ row.status }}</td>
              <td>{{ row['负责人'] }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="page-desc" data-testid="line-counts-empty">输入样线后点「按样线取现场计数」查看。</p>
    </div>

    <div class="review-panel" data-testid="season-reports">
      <header class="review-head">
        <div>
          <h3>旧季报（历史快照，只读）</h3>
          <p class="page-desc">季报按当时的回执编号记录实测计数，不随当前复核状态改写。</p>
        </div>
      </header>
      <div class="table-scroll">
        <table class="data-table review-table">
          <thead>
            <tr><th>回执编号</th><th>调查样线</th><th>登记编号</th><th>实测计数</th><th>记录日期</th><th>说明</th></tr>
          </thead>
          <tbody>
            <tr v-for="report in seasonReports" :key="report.id" :data-testid="`season-${report.receiptNo}`">
              <td>{{ report.receiptNo }}</td>
              <td>{{ report.transect }}</td>
              <td>{{ report.registrationNo }}</td>
              <td>{{ report.measuredCount }}</td>
              <td>{{ report.recordedAt }}</td>
              <td>{{ report.note }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="review-panel" data-testid="bird-review-panel">
      <header class="review-head">
        <div>
          <h3>鸟类复核清单</h3>
          <p class="page-desc">
            局部采用：先出 B-18 回执并独立派北坡；整线复核：保留原单待复测，回交后才能正式采用。
          </p>
        </div>
      </header>

      <form class="review-form" data-testid="review-create-form" @submit.prevent="submitReview('局部采用')">
        <label class="filter-item">
          <span>调查样线</span>
          <input v-model="reviewForm.transect" data-testid="review-transect" placeholder="如 北岭-7" />
        </label>
        <label class="filter-item">
          <span>采用登记编号（逗号分隔）</span>
          <input v-model="reviewForm.registrationNos" data-testid="review-registrations" placeholder="如 B-18" />
        </label>
        <label class="filter-item">
          <span>北坡复测子站</span>
          <select v-model="reviewForm.segment" data-testid="review-segment">
            <option v-for="segment in BIRD_REVIEW_SEGMENTS" :key="segment" :value="segment">{{ segment }}</option>
          </select>
        </label>
        <button class="btn" type="button" data-testid="review-create-partial" @click="submitReview('局部采用')">
          局部采用（本人先出回执）
        </button>
        <button class="btn primary" type="button" data-testid="review-create-line" @click="submitReview('整线复核')">
          整线复核（保留待复测）
        </button>
      </form>

      <form class="filter-bar" @submit.prevent="loadReviews">
        <label class="filter-item">
          <span>按样线</span>
          <input v-model="reviewFilter.transect" data-testid="review-filter-transect" placeholder="按调查样线检索复核单" />
        </label>
        <label class="filter-item">
          <span>按回执编号</span>
          <input v-model="reviewFilter.receiptNo" data-testid="review-filter-receipt" placeholder="按回执编号检索" />
        </label>
        <button class="btn" data-testid="review-query" type="submit">查询复核</button>
        <button class="btn ghost" type="button" data-testid="review-reset" @click="resetReviewFilter">重置</button>
        <label class="filter-item">
          <span>续办/正式采用登记编号</span>
          <input v-model="adoptNos" data-testid="review-adopt-nos" placeholder="留空则用建单来源，如 B-18" />
        </label>
      </form>

      <div class="table-scroll">
        <table class="data-table review-table">
          <thead>
            <tr>
              <th>回执编号</th><th>调查样线</th><th>办理方式</th><th>状态</th>
              <th>采用登记编号</th><th>采用计数</th><th>复测</th><th>办理动作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="review in reviews" :key="review.id" :data-testid="`review-row-${review.id}`" :data-status="review.status">
              <td>{{ review.receiptNo }}</td>
              <td>{{ review.transect }}</td>
              <td>{{ review.mode }}</td>
              <td>{{ review.status }}</td>
              <td data-testid="review-sources">
                {{ review.adoptedSources.length ? review.adoptedSources.map((item) => item.登记编号).join('、') : '—' }}
              </td>
              <td>{{ review.status === '待复测' || review.status === '待续办' ? '待回交' : review.adoptedCount }}</td>
              <td>
                {{ review.retest.segment }} · {{ review.retest.status }}
                <span v-if="review.retest.dispatchNo">（{{ review.retest.dispatchNo }}）</span>
              </td>
              <td class="row-actions">
                <button class="link" type="button" :data-testid="`review-dispatch-${review.id}`" @click="reviewAction('dispatch', review.id)">
                  派北坡复测
                </button>
                <button class="link" type="button" :data-testid="`review-claim-${review.id}`" @click="reviewAction('claim', review.id)">
                  领取复测
                </button>
                <button class="link" type="button" :data-testid="`review-return-${review.id}`" @click="reviewAction('return', review.id)">
                  外业回交
                </button>
                <button class="link" type="button" :data-testid="`review-adopt-${review.id}`" @click="reviewAction('adopt', review.id)">
                  正式采用
                </button>
              </td>
            </tr>
            <tr v-if="!reviews.length">
              <td colspan="8" class="empty-state">暂无鸟类复核单</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p v-if="reviewMessage" class="review-message" data-testid="review-message">{{ reviewMessage }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

import {
  BIRD_REVIEW_SEGMENTS,
  adoptBirdReview,
  claimBirdRetest,
  createBirdReview,
  dispatchBirdRetest,
  findBirdRegistration,
  getBirdReceipt,
  listBirdReviewEntries,
  listEntries,
  returnBirdRetest,
  withdrawBirdRegistration,
} from '@/api/local-service'
import { BIRD_SEASON_REPORTS } from '@/data/local-store'
import type { BirdReview, BirdSeasonReport, EntryRow } from '@/data/types'

const seasonReports = BIRD_SEASON_REPORTS
const lineRows = ref<EntryRow[]>([])

/** 从接班页面按样线取现场计数，不受工作台当前页影响。 */
function loadLineCounts() {
  const transect = reviewForm.value.transect.trim()
  lineRows.value = transect ? listEntries('bird', { 调查样线: transect }, 1, 100).items : []
}

const reviews = ref<BirdReview[]>([])
const reviewFilter = ref({ transect: '', receiptNo: '' })
const reviewForm = ref({ transect: '北岭-7', registrationNos: 'B-18', segment: BIRD_REVIEW_SEGMENTS[0] })
const reviewMessage = ref('')
const adoptNos = ref('')

const lookupNo = ref('')
const receiptNo = ref('')
const lookupMessage = ref('')
const lookedUp = ref<EntryRow | null>(null)
const receipt = ref<{ review?: BirdReview; report?: BirdSeasonReport } | null>(null)

async function loadReviews() {
  reviews.value = listBirdReviewEntries(reviewFilter.value.transect, reviewFilter.value.receiptNo)
}

function resetReviewFilter() {
  reviewFilter.value = { transect: '', receiptNo: '' }
  void loadReviews()
}

/** 撤回后凭登记编号核查：直接读当前数据，不依赖列表当前页。 */
function lookupRegistration() {
  const found = findBirdRegistration(lookupNo.value)
  lookedUp.value = found ?? null
  receipt.value = null
  if (!found) {
    lookupMessage.value = `没有找到登记编号 ${lookupNo.value.trim()} 的鸟类调查`
  }
}

/** 外业组在复核接件页按登记编号撤回原调查，随后仍能凭编号核查。 */
function withdrawRegistration() {
  const result = withdrawBirdRegistration(lookupNo.value)
  lookupMessage.value = result.message
  lookupRegistration()
  if (result.ok) {
    reviewMessage.value = result.message
  }
}

function lookupReceipt() {  const found = getBirdReceipt(receiptNo.value)
  receipt.value = found
  lookedUp.value = null
  lookupMessage.value = found ? '' : `没有找到回执编号 ${receiptNo.value.trim()}`
}

async function submitReview(mode: '局部采用' | '整线复核') {
  reviewMessage.value = ''
  const result = createBirdReview({
    transect: reviewForm.value.transect,
    registrationNos: reviewForm.value.registrationNos.split(/[,，\s]+/).filter(Boolean),
    mode,
    segment: reviewForm.value.segment,
  })
  reviewMessage.value = result.message
  if (result.ok) {
    await loadReviews()
  }
}

async function reviewAction(kind: 'dispatch' | 'claim' | 'return' | 'adopt', reviewId: number) {
  const codes = adoptNos.value.split(/[,，\s]+/).filter(Boolean)
  const result =
    kind === 'dispatch'
      ? dispatchBirdRetest(reviewId)
      : kind === 'claim'
        ? claimBirdRetest(reviewId)
        : kind === 'return'
          ? returnBirdRetest(reviewId)
          : adoptBirdReview(reviewId, codes.length ? codes : undefined)
  reviewMessage.value = result.message
  await loadReviews()
  if (result.ok && result.review) receipt.value = { review: result.review }
}

function exportReviews() {
  const lines = [
    ['回执编号', '调查样线', '办理方式', '状态', '采用登记编号', '采用计数', '复测子站', '复测状态', '派工号'],
    ...listBirdReviewEntries(reviewFilter.value.transect, reviewFilter.value.receiptNo).map((review) => [
      review.receiptNo,
      review.transect,
      review.mode,
      review.status,
      review.adoptedSources.map((item) => item.登记编号).join('、'),
      review.adoptedCount,
      review.retest.segment,
      review.retest.status,
      review.retest.dispatchNo,
    ]),
  ]
  const content = `﻿${lines.map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')}`
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'bird-reviews.csv'
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

onMounted(loadReviews)
</script>
