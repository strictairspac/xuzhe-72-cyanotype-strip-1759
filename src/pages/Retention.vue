<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import SectionHead from '../components/SectionHead.vue'
import CornerSheet from '../components/CornerSheet.vue'
import CheckScopeCard from '../components/CheckScopeCard.vue'
import LedgerTimeline from '../components/LedgerTimeline.vue'
import { retentionWorkspace, useRetention, useWorkspace } from '../store'
import { exportRetentionLedger } from '../core/retention-export'
import { rowTime } from '../core/workspace'
import {
  ALL_CORNERS,
  CUT_SIDES,
  CUT_SPECS,
  CORNERS,
  ORIENTATION_LABEL,
  ORDER_STATUS_LABEL,
  ORIGINAL_ID,
  allHalvesReturned,
  buildHalfScope,
  buildWholeScope,
  targetLabel,
  verifyLedger,
} from '../domain/retention'
import type {
  CornerId,
  CutOrientation,
  HalfPart,
  HalfSide,
  LoanOrder,
  OrderStatus,
  RetentionLedgerState,
} from '../domain/retention'

const retentionStore = useRetention()
const workspaceStore = useWorkspace()

const ledger = computed<RetentionLedgerState>(() => retentionStore.state)
const role = computed(() => workspaceStore.state.role)
const readonly = computed(() => role.value === 'reader')

const checks = computed(() => verifyLedger(ledger.value))
const allChecksOk = computed(() => checks.value.every(check => check.ok))
const pendingOrders = computed(() => ledger.value.orders.filter(order => order.status === 'reserved'))
const halvesReturned = computed(() => allHalvesReturned(ledger.value))
const reversedOrders = computed(() => [...ledger.value.orders].reverse())

const wholeScope = buildWholeScope()

/* ---------------- 方案裁定 ---------------- */

const plan = ref<'whole' | 'split'>('split')
const wholeClaimant = ref('借展方经办人')
const planBusy = ref(false)

const orientation = ref<CutOrientation>('vertical')
const lentSide = ref<HalfSide>('right')
const splitClaimant = ref('借展方收样经办人')
const confirmCut = ref(false)

const sideOptions = computed(() => CUT_SIDES[orientation.value].map(side => ({
  side,
  label: CUT_SPECS[orientation.value][side].label,
  corners: CUT_SPECS[orientation.value][side].corners,
})))

watch(orientation, (next) => {
  if (!CUT_SIDES[next].includes(lentSide.value)) {
    lentSide.value = next === 'vertical' ? 'right' : 'bottom'
  }
})

const previewScopes = computed(() => CUT_SIDES[orientation.value].map(side => {
  const spec = CUT_SPECS[orientation.value][side]
  return {
    side,
    scope: buildHalfScope({
      label: spec.label,
      corners: spec.corners,
      role: side === lentSide.value ? 'lent' : 'retained',
    }),
  }
}))

const actionMsg = ref<{ ok: boolean; text: string } | null>(null)
function showResult(result: { ok: boolean; message: string }) {
  actionMsg.value = { ok: result.ok, text: result.message }
}

const originalBlockReason = computed(() => {
  const original = ledger.value.original
  if (original.structural === 'split') return '原样已裁开：不能再按整张建立领用（终局规则）。'
  if (original.occupancy !== 'home') return '原样正被占用：请在下方借出单完成发件/归还，或重置演示台账。'
  return ''
})

async function doWholeClaim() {
  if (readonly.value || planBusy.value) return
  const name = wholeClaimant.value.trim()
  if (!name) {
    actionMsg.value = { ok: false, text: '请填写借展方领样人。' }
    return
  }
  planBusy.value = true
  try {
    const result = await retentionWorkspace.claim({
      requestKey: `REQ-${crypto.randomUUID()}`,
      claimantId: 'BORROWER-WHOLE',
      claimantName: name,
      targetKind: 'original',
      targetId: ledger.value.original.id,
    }, 120)
    showResult(result)
  } finally {
    planBusy.value = false
  }
}

function doSplit() {
  if (readonly.value) return
  if (!confirmCut.value) {
    actionMsg.value = { ok: false, text: '请先勾选「已知悉裁开不可逆」再确认裁半。' }
    return
  }
  const result = retentionWorkspace.split({
    orientation: orientation.value,
    lentSide: lentSide.value,
    operator: role.value === 'reviewer' ? '复核员' : '录入员',
    lentClaimant: splitClaimant.value,
  })
  showResult(result)
  if (result.ok) confirmCut.value = false
}

/* ---------------- 两人并发领样台 ---------------- */

interface ClaimPerson {
  name: string
  busy: boolean
}
interface ClaimResultView {
  key: string
  name: string
  ok: boolean
  message: string
  requestKey: string
}

const claimants = ref<[ClaimPerson, ClaimPerson]>([
  { name: '领样人·甲', busy: false },
  { name: '领样人·乙', busy: false },
])
const claimTarget = ref(`original:${ORIGINAL_ID}`)
const claimResults = ref<ClaimResultView[]>([])
const bothBusy = ref(false)

function parseTarget(value: string): { kind: 'original' | 'half'; id: string } {
  const separator = value.indexOf(':')
  const kind = value.slice(0, separator) as 'original' | 'half'
  return { kind, id: value.slice(separator + 1) }
}

async function submitOne(index: 0 | 1) {
  const person = claimants.value[index]
  if (readonly.value || person.busy) return
  person.busy = true
  try {
    const target = parseTarget(claimTarget.value)
    const requestKey = `CLAIM-${crypto.randomUUID()}`
    const result = await retentionWorkspace.claim({
      requestKey,
      claimantId: `CLAIMANT-${index + 1}`,
      claimantName: person.name.trim() || (index === 0 ? '领样人·甲' : '领样人·乙'),
      targetKind: target.kind,
      targetId: target.id,
    })
    claimResults.value.unshift({
      key: `${requestKey}-${Date.now()}`,
      name: person.name.trim() || (index === 0 ? '领样人·甲' : '领样人·乙'),
      ok: result.ok,
      message: result.message,
      requestKey,
    })
  } finally {
    person.busy = false
  }
}

async function submitBoth() {
  if (bothBusy.value || readonly.value) return
  bothBusy.value = true
  try {
    await Promise.all([submitOne(0), submitOne(1)])
  } finally {
    bothBusy.value = false
  }
}

/* ---------------- 发件 / 中断 / 归还 / 半张领用 ---------------- */

const busyOrderId = ref('')

async function doDispatch(order: LoanOrder, interrupt: boolean) {
  if (readonly.value || busyOrderId.value) return
  busyOrderId.value = order.id
  try {
    const result = await retentionWorkspace.dispatch(order.id, { interrupt })
    showResult(result)
  } finally {
    busyOrderId.value = ''
  }
}

function doReturn(order: LoanOrder) {
  if (readonly.value) return
  showResult(retentionWorkspace.returnOrder(order.id))
}

async function loanPart(part: HalfPart) {
  if (readonly.value) return
  const result = await retentionWorkspace.claim({
    requestKey: `REQ-${crypto.randomUUID()}`,
    claimantId: part.role === 'retained' ? 'ROOM-REVIEW' : 'BORROWER-HALF-AGAIN',
    claimantName: part.role === 'retained'
      ? '图房复核员（纸纹复核调阅）'
      : '借展方经办人（半张再借）',
    targetKind: 'half',
    targetId: part.id,
  }, 80)
  showResult(result)
}

/* ---------------- 台账维护 ---------------- */

const resetArmed = ref(false)
let resetTimer: ReturnType<typeof setTimeout> | undefined

function onReset() {
  if (readonly.value) return
  if (!resetArmed.value) {
    resetArmed.value = true
    resetTimer = setTimeout(() => { resetArmed.value = false }, 3600)
    return
  }
  clearTimeout(resetTimer)
  resetArmed.value = false
  retentionWorkspace.reset()
  claimResults.value = []
  plan.value = 'split'
  orientation.value = 'vertical'
  lentSide.value = 'right'
  confirmCut.value = false
  actionMsg.value = { ok: true, text: '演示台账已重置：留样册恢复为唯一一张四角有斑的未裁蓝晒原样。' }
}

function reloadStorage() {
  const pending = retentionWorkspace.reload()
  actionMsg.value = {
    ok: true,
    text: `已从浏览器存储重新载入台账并恢复占用：${pending.length} 笔待发件订单仍为 reserved，重试复用原单号，不会重复发件。`,
  }
}

function downloadCertificate() {
  exportRetentionLedger(ledger.value)
}

/* ---------------- 展示辅助 ---------------- */

function orderTargetLabel(order: LoanOrder): string {
  return targetLabel(ledger.value, order.targetKind, order.targetId)
}

function orderStatusTone(status: OrderStatus): 'good' | 'warn' | 'neutral' {
  if (status === 'shipped') return 'warn'
  if (status === 'returned') return 'good'
  return 'neutral'
}

function orderStatusLabel(status: OrderStatus): string {
  return ORDER_STATUS_LABEL[status]
}

function partStateLabel(part: HalfPart): string {
  if (part.occupancy === 'out') return '已发件·在外'
  if (part.occupancy === 'reserved') return '已占用·待发件'
  return part.lastReturnedAt ? '已归还·在库' : '在库·可查'
}

function partStateTone(part: HalfPart): 'good' | 'warn' | 'neutral' {
  if (part.occupancy === 'out') return 'warn'
  if (part.occupancy === 'reserved') return 'neutral'
  return 'good'
}

function originalStateLabel(): string {
  const original = ledger.value.original
  if (original.structural === 'split') return '已裁开 · 整张形态终结'
  if (original.occupancy === 'reserved') return '被领用单占用 · 待发件'
  if (original.occupancy === 'out') return '整张借出 · 在外'
  return '在留样册 · 可整张借出'
}

function cornerList(corners: readonly CornerId[]): string {
  return corners.map(id => CORNERS[id].short).join('、')
}
</script>

<template>
  <main class="retention-page">
    <SectionHead title="留样册 · 蓝晒原样" hint="只剩一张四角有斑的蓝晒原样：定下整张借出或裁半各留一份，写清两边还能查什么；并发领样只兑现一份，中断可恢复、重试不重复发件。">
      <div class="head-actions">
        <AppButton secondary @click="reloadStorage">重新载入存储</AppButton>
        <AppButton secondary :disabled="readonly" @click="onReset">
          {{ resetArmed ? '再点一次确认重置' : '重置演示台账' }}
        </AppButton>
        <AppButton primary :disabled="readonly" @click="downloadCertificate">导出台账凭证</AppButton>
      </div>
    </SectionHead>

    <p v-if="pendingOrders.length" class="recovery-banner" role="status">
      <strong>占用恢复：</strong>有 {{ pendingOrders.length }} 笔借出单停在「已占用·待发件」（含发件中断后恢复的占用）。
      原纸占用仍在原申请单上，对同一单重试不会重复发件。
      <span class="recovery-ids">{{ pendingOrders.map(order => order.id).join('、') }}</span>
    </p>

    <p v-if="actionMsg" :class="['action-msg', actionMsg.ok ? 'ok' : 'bad']" role="alert">{{ actionMsg.text }}</p>
    <p v-if="readonly" class="feedback">当前为访客身份，留样台账只读；切换到录入员或复核员可操作。</p>

    <section class="panel verify-panel">
      <div class="actions">
        <h2>台账规则自检</h2>
        <StatusPill :tone="allChecksOk ? 'good' : 'warn'">{{ allChecksOk ? `${checks.length} 项全部满足` : '存在异常' }}</StatusPill>
      </div>
      <ul class="verify-grid">
        <li v-for="check in checks" :key="check.id" :class="check.ok ? 'ok' : 'bad'">
          <span class="verify-mark" aria-hidden="true">{{ check.ok ? '✓' : '!' }}</span>
          <div>
            <strong>{{ check.label }}</strong>
            <small>{{ check.detail }}</small>
          </div>
        </li>
      </ul>
    </section>

    <div class="ret-grid">
      <div class="ret-main">
        <!-- 唯一原样档案 -->
        <section class="panel original-card">
          <div class="card-head">
            <div>
              <h2>唯一原样档案</h2>
              <p class="mono code-line">{{ ledger.original.code }} · {{ ledger.original.name }} · {{ ledger.original.medium }}</p>
            </div>
            <StatusPill :tone="ledger.original.structural === 'intact' ? 'good' : 'warn'">{{ originalStateLabel() }}</StatusPill>
          </div>
          <div class="original-body">
            <CornerSheet :corners="ALL_CORNERS" caption="四角有斑：左上 / 右上 / 左下 / 右下" />
            <dl class="fact-list">
              <div><dt>四角斑</dt><dd>{{ cornerList(ledger.original.cornerSpots) }}，四处齐全；整张可四角同框比对。</dd></div>
              <div><dt>纸纹</dt><dd>纸纹只存于实物，<strong>扫描件看不出纸纹</strong>；纸纹复核必须调实物。</dd></div>
              <div><dt>留样位置</dt><dd>{{ ledger.original.homeLocation }}</dd></div>
              <div><dt>当前形态</dt><dd>{{ ledger.original.structural === 'intact' ? '未裁整张' : `已按 ${ledger.split ? ORIENTATION_LABEL[ledger.split.orientation] : '裁线'} 裁开，不可逆` }}</dd></div>
            </dl>
          </div>
        </section>

        <!-- 方案裁定 -->
        <section class="panel plan-panel">
          <h2>留样方案裁定</h2>
          <p class="panel-lead">
            借展方收整张也收半张：<strong>整张能比四角，半张只见两角</strong>。图房想留纸纹供复核、扫描件看不出纸纹，
            因此可选整张借出，或裁半各留一份——外借半张供展陈与两角核对，图房留存半张保纸纹复核。
          </p>

          <div class="plan-toggle" role="radiogroup" aria-label="留样方案">
            <label class="plan-option" :class="{ active: plan === 'whole' }">
              <input v-model="plan" type="radio" value="whole" :disabled="readonly">
              <span><strong>方案一 · 整张借出</strong><small>一张原样整件交借展方，四角可同框比对；纸纹随实物在外，归还后图房再复核</small></span>
            </label>
            <label class="plan-option" :class="{ active: plan === 'split' }">
              <input v-model="plan" type="radio" value="split" :disabled="readonly">
              <span><strong>方案二 · 裁半各留一份（推荐）</strong><small>裁成两半分别记账：一侧交借展方只见两角，一侧留图房专查纸纹</small></span>
            </label>
          </div>

          <div v-if="plan === 'whole'" class="plan-detail">
            <div class="whole-scope-grid">
              <CheckScopeCard :scope="wholeScope" />
              <CornerSheet :corners="ALL_CORNERS" caption="整张：四角斑全部在件" />
            </div>
            <div class="whole-action">
              <label class="field whole-name"><span>借展方领样人</span>
                <input v-model="wholeClaimant" maxlength="24" :disabled="readonly">
              </label>
              <AppButton primary :disabled="readonly || planBusy || Boolean(originalBlockReason)" @click="doWholeClaim">
                {{ planBusy ? '受理中…' : '按整张建立领用并占用' }}
              </AppButton>
            </div>
            <p v-if="originalBlockReason" class="feedback">{{ originalBlockReason }}</p>
            <p v-else class="hint">提交后生成占用单（reserved），可在右栏「借出单」中发件、模拟中断与重试。</p>
          </div>

          <div v-else class="plan-detail">
            <div class="cut-controls">
              <label class="field"><span>裁线方向</span>
                <select v-model="orientation" :disabled="readonly || ledger.original.structural === 'split'">
                  <option value="vertical">竖裁：左半（左上+左下）／右半（右上+右下）</option>
                  <option value="horizontal">横裁：上半（左上+右上）／下半（左下+右下）</option>
                </select>
              </label>
              <label class="field"><span>外借侧（交借展方）</span>
                <select v-model="lentSide" :disabled="readonly || ledger.original.structural === 'split'">
                  <option v-for="option in sideOptions" :key="option.side" :value="option.side">
                    {{ option.label }} — 保留{{ cornerList(option.corners) }}
                  </option>
                </select>
              </label>
              <label class="field"><span>借展经办人</span>
                <input v-model="splitClaimant" maxlength="24" :disabled="readonly || ledger.original.structural === 'split'">
              </label>
            </div>

            <div class="split-preview">
              <CornerSheet
                :corners="ALL_CORNERS"
                :orientation="orientation"
                :active-side="lentSide"
                :caption="`${ORIENTATION_LABEL[orientation]}；高亮为外借侧「${CUT_SPECS[orientation][lentSide].label}」`"
              />
              <div class="scope-grid">
                <CheckScopeCard v-for="item in previewScopes" :key="item.side" :scope="item.scope" />
              </div>
            </div>

            <label class="confirm-line">
              <input v-model="confirmCut" type="checkbox" :disabled="readonly || ledger.original.structural === 'split'">
              <span>我已知悉：裁开不可逆；裁后即使两半都归还，母样也不再按整张借出，只能按半张分别登记。</span>
            </label>
            <div class="actions action-row">
              <AppButton
                primary
                :disabled="readonly || ledger.original.structural === 'split' || ledger.original.occupancy !== 'home' || !confirmCut"
                @click="doSplit"
              >
                {{ ledger.split ? '已完成裁半登记' : '确认裁半，分别登记两份去向' }}
              </AppButton>
              <span v-if="ledger.split" class="muted">裁半已执行，下方「裁定记录」永久保留两边可查范围。</span>
            </div>
          </div>
        </section>

        <!-- 裁定后：两边还能查什么（永久记录） -->
        <section v-if="ledger.split" class="panel decision-record">
          <div class="actions">
            <h2>裁定记录 · 两边还能查什么</h2>
            <StatusPill tone="warn">裁单 {{ ledger.split.id }}</StatusPill>
          </div>
          <p class="panel-lead">
            裁定人 {{ ledger.split.operator }} · {{ rowTime(ledger.split.cutAt) }}。{{ ledger.split.decision }}
          </p>
          <div class="scope-grid decision-scopes">
            <div v-for="part in ledger.parts" :key="part.id" class="part-scope-cell">
              <CornerSheet :corners="part.corners" :orientation="part.orientation" :active-side="part.side" />
              <CheckScopeCard
                :scope="buildHalfScope({ label: part.label, corners: part.corners, role: part.role })"
              />
            </div>
          </div>
        </section>

        <!-- 两半去向台账 -->
        <section class="panel">
          <div class="actions">
            <h2>裁出的两半 · 分别记去向</h2>
            <StatusPill tone="good">两条记录同属一张原样 {{ ledger.original.code }}</StatusPill>
          </div>
          <div class="table-scroll">
            <table>
              <thead>
                <tr><th>半张记录</th><th>保留角斑</th><th>角色与去向</th><th>归位库位</th><th>状态</th><th>操作</th></tr>
              </thead>
              <tbody>
                <tr v-for="part in ledger.parts" :key="part.id">
                  <td>
                    <strong>{{ part.label }}</strong><br>
                    <small class="mono">{{ part.code }} → 母样 {{ ledger.original.code }}（{{ part.parentId }}）</small>
                  </td>
                  <td>{{ cornerList(part.corners) }}<br><small>半张只见两角</small></td>
                  <td>
                    {{ part.role === 'retained' ? '图房留存份' : '借展外借份' }}<br>
                    <small>{{ part.destination }}</small>
                  </td>
                  <td><small>{{ part.homeLocation }}</small></td>
                  <td><StatusPill :tone="partStateTone(part)">{{ partStateLabel(part) }}</StatusPill></td>
                  <td>
                    <AppButton v-if="part.occupancy === 'home'" class="small-button" secondary :disabled="readonly" @click="loanPart(part)">
                      {{ part.role === 'retained' ? '调阅纸纹并领用' : '登记半张领用' }}
                    </AppButton>
                    <small v-else class="mono">单 {{ part.currentOrderId }}</small>
                  </td>
                </tr>
                <tr v-if="!ledger.parts.length">
                  <td colspan="6" class="table-empty">尚未裁半。在上方选择「方案二 · 裁半各留一份」并确认后，这里会分别登记两半的去向与角斑范围。</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="halvesReturned" class="rule-banner warn" role="status">
            两半均已归还：{{ ledger.original.code }} 仍保持「已裁」终局——<strong>不得把原样当整张再借</strong>；
            两个半张仍可各自登记领用。
          </p>
        </section>
      </div>

      <aside class="ret-side">
        <!-- 并发领样台 -->
        <section class="panel claim-bench">
          <h2>两人同时提交领样</h2>
          <p class="panel-lead">原纸只够兑现一份。两位领样人并发提交，台账以同步占用守卫串行受理：先到者得样，后到者收到冲突回执，绝不重复兑现。</p>
          <label class="field"><span>领样标的</span>
            <select v-model="claimTarget" :disabled="readonly">
              <option :value="`original:${ledger.original.id}`" :disabled="ledger.original.structural === 'split'">
                原样整张（{{ ledger.original.code }}）{{ ledger.original.structural === 'split' ? '— 已裁，整张不可领' : '' }}
              </option>
              <option v-for="part in ledger.parts" :key="part.id" :value="`half:${part.id}`">
                {{ part.label }}（{{ cornerList(part.corners) }}）
              </option>
            </select>
          </label>

          <div v-for="(person, index) in claimants" :key="index" class="claim-person">
            <label class="field"><span>领样人{{ index === 0 ? '甲' : '乙' }}</span>
              <input v-model="person.name" maxlength="20" :disabled="readonly">
            </label>
            <AppButton secondary :disabled="readonly || person.busy" @click="submitOne(index as 0 | 1)">
              {{ person.busy ? '提交中…' : '单独提交' }}
            </AppButton>
          </div>
          <AppButton primary class="claim-both" :disabled="readonly || bothBusy" @click="submitBoth">
            {{ bothBusy ? '并发受理中…' : '两人同时提交' }}
          </AppButton>

          <ul v-if="claimResults.length" class="claim-results">
            <li v-for="result in claimResults" :key="result.key" :class="result.ok ? 'granted' : 'rejected'">
              <div class="claim-result-head">
                <strong>{{ result.name }}</strong>
                <StatusPill :tone="result.ok ? 'good' : 'warn'">{{ result.ok ? '兑现成功·已占用' : '未兑现·冲突回执' }}</StatusPill>
              </div>
              <p>{{ result.message }}</p>
              <small class="mono">{{ result.requestKey }}</small>
            </li>
          </ul>
          <p class="hint">演练建议：先点「重置演示台账」回到一张未裁原样，再点「两人同时提交」，可看到只有一人兑现。</p>
        </section>

        <!-- 借出单 / 发件恢复 -->
        <section class="panel orders-panel">
          <h2>借出单 · 发件与中断恢复</h2>
          <p class="panel-lead">每笔单有独立幂等号；中断后订单留在「已占用·待发件」，重试同一单只产生一条发件记录。</p>
          <div v-if="!reversedOrders.length" class="empty">暂无借出单。在左侧定下整张/裁半方案，或在上方领样台提交。</div>
          <article v-for="order in reversedOrders" :key="order.id" class="order-card">
            <div class="actions order-head">
              <strong>{{ order.form === 'whole' ? '整张借出' : '半张借出' }} · {{ orderTargetLabel(order) }}</strong>
              <StatusPill :tone="orderStatusTone(order.status)">{{ orderStatusLabel(order.status) }}</StatusPill>
            </div>
            <p class="order-meta">
              {{ order.claimantName }} · 去向：{{ order.destination }}<br>
              <small class="mono">单号 {{ order.id }} · 尝试 {{ order.dispatchAttempts }} 次 · 发件记录 {{ order.shipments.length }} 条</small>
            </p>
            <p v-if="order.lastError && order.status === 'reserved'" class="feedback order-error">上次中断：{{ order.lastError }}</p>
            <ul v-if="order.shipments.length" class="ship-list">
              <li v-for="shipment in order.shipments" :key="shipment.id">
                <small class="mono">{{ shipment.id }} · {{ rowTime(shipment.at) }} · {{ shipment.channel }}</small>
                <span>{{ shipment.manifest.join('；') }}</span>
              </li>
            </ul>
            <div class="actions action-row order-actions">
              <template v-if="order.status === 'reserved'">
                <AppButton primary :disabled="readonly || Boolean(busyOrderId)" @click="doDispatch(order, false)">
                  {{ busyOrderId === order.id ? '发件中…' : (order.dispatchAttempts > 0 ? '重试发件（同一单号）' : '发件') }}
                </AppButton>
                <AppButton secondary :disabled="readonly || Boolean(busyOrderId)" @click="doDispatch(order, true)">模拟中断</AppButton>
              </template>
              <template v-else-if="order.status === 'shipped'">
                <AppButton secondary :disabled="readonly || Boolean(busyOrderId)" @click="doDispatch(order, false)">
                  {{ busyOrderId === order.id ? '处理中…' : '幂等重试发件' }}
                </AppButton>
                <AppButton primary :disabled="readonly" @click="doReturn(order)">登记归还</AppButton>
              </template>
              <template v-else>
                <StatusPill tone="neutral">已归还 · {{ rowTime(order.returnedAt ?? order.updatedAt) }}</StatusPill>
              </template>
            </div>
          </article>
        </section>

        <LedgerTimeline :events="ledger.events" />
      </aside>
    </div>
  </main>
</template>
