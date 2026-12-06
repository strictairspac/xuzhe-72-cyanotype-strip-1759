/**
 * 留样册·蓝晒原样 领域引擎（纯 TypeScript，不依赖 Vue / DOM）。
 *
 * 业务铁律（来自留样场景）：
 * 1. 全册只有一张四角有斑的蓝晒原样，四角斑 TL/TR/BL/BR 齐全。
 * 2. 借展方整张、半张都收：整张可四角同框比对；裁半后每半只见两角。
 * 3. 扫描件看不出纸纹，纸纹复核必须落在实物上，因此裁半方案保留一份在图房。
 * 4. 两人同时提交领样，原纸只够兑现一份：同一标的至多一笔有效占用。
 * 5. 裁出的两半分别记去向，两条记录都指向同一张母样。
 * 6. 借出中断后占用保留（订单停在 reserved），重试复用同一单号，发件记录至多一条。
 * 7. 裁开不可逆：即使两半都已归还，母样永远不得再按整张借出。
 */

export type CornerId = 'TL' | 'TR' | 'BL' | 'BR'
export type CutOrientation = 'vertical' | 'horizontal'
export type HalfSide = 'left' | 'right' | 'top' | 'bottom'
export type StructuralStatus = 'intact' | 'split'
export type OccupancyState = 'home' | 'reserved' | 'out'
export type OrderStatus = 'reserved' | 'shipped' | 'returned'
export type TargetKind = 'original' | 'half'
export type DestinationKind = 'borrower' | 'room'
export type ClaimOutcome = 'granted' | 'rejected'

export const LEDGER_SCHEMA = 'retention-ledger/v1'
export const ORIGINAL_ID = 'CY72-YS-001'
export const ORIGINAL_CODE = 'CY-72-YS-01'

export type ErrorCode =
  | 'OK'
  | 'VALIDATION'
  | 'STORAGE_ERROR'
  | 'TARGET_NOT_FOUND'
  | 'TARGET_OCCUPIED'
  | 'ORIGINAL_SPLIT_IRREVERSIBLE'
  | 'SPLIT_ALREADY_DONE'
  | 'WHOLE_LOAN_ACTIVE'
  | 'ORDER_NOT_FOUND'
  | 'ORDER_NOT_DISPATCHABLE'
  | 'NOT_SHIPPED'
  | 'DISPATCH_INTERRUPTED'

export type LedgerEventType =
  | 'ledger_seeded'
  | 'claim_granted'
  | 'claim_rejected'
  | 'split_cut'
  | 'destination_recorded'
  | 'occupation_held'
  | 'dispatch_interrupted'
  | 'shipped'
  | 'dispatch_replayed'
  | 'returned'
  | 'all_halves_returned'
  | 'action_blocked'

export interface CornerInfo {
  id: CornerId
  label: string
  short: string
}

export const CORNERS: Record<CornerId, CornerInfo> = {
  TL: { id: 'TL', label: '左上斑', short: '左上' },
  TR: { id: 'TR', label: '右上斑', short: '右上' },
  BL: { id: 'BL', label: '左下斑', short: '左下' },
  BR: { id: 'BR', label: '右下斑', short: '右下' },
}

export const ALL_CORNERS: CornerId[] = ['TL', 'TR', 'BL', 'BR']

export interface CutSideSpec {
  side: HalfSide
  label: string
  corners: CornerId[]
  description: string
}

export const CUT_SIDES: Record<CutOrientation, HalfSide[]> = {
  vertical: ['left', 'right'],
  horizontal: ['top', 'bottom'],
}

export const CUT_SPECS: Record<CutOrientation, Record<HalfSide, CutSideSpec>> = {
  vertical: {
    left: {
      side: 'left',
      label: '左半（竖裁）',
      corners: ['TL', 'BL'],
      description: '沿中线竖裁，保留纸幅左列两角',
    },
    right: {
      side: 'right',
      label: '右半（竖裁）',
      corners: ['TR', 'BR'],
      description: '沿中线竖裁，保留纸幅右列两角',
    },
    top: { side: 'top', label: '上半（横裁）', corners: [], description: '' },
    bottom: { side: 'bottom', label: '下半（横裁）', corners: [], description: '' },
  },
  horizontal: {
    top: {
      side: 'top',
      label: '上半（横裁）',
      corners: ['TL', 'TR'],
      description: '沿中线横裁，保留纸幅上行两角',
    },
    bottom: {
      side: 'bottom',
      label: '下半（横裁）',
      corners: ['BL', 'BR'],
      description: '沿中线横裁，保留纸幅下行两角',
    },
    left: { side: 'left', label: '左半（竖裁）', corners: [], description: '' },
    right: { side: 'right', label: '右半（竖裁）', corners: [], description: '' },
  },
}

export const ORIENTATION_LABEL: Record<CutOrientation, string> = {
  vertical: '竖裁（左右各两角）',
  horizontal: '横裁（上下各两角）',
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  reserved: '已占用·待发件',
  shipped: '已发件·在外',
  returned: '已归还入库',
}

export const EVENT_TYPE_LABEL: Record<LedgerEventType, string> = {
  ledger_seeded: '建账',
  claim_granted: '领样兑现',
  claim_rejected: '领样拒绝',
  split_cut: '裁半裁定',
  destination_recorded: '去向登记',
  occupation_held: '占用挂单',
  dispatch_interrupted: '发件中断',
  shipped: '发件完成',
  dispatch_replayed: '幂等重试',
  returned: '归还入库',
  all_halves_returned: '两半齐还',
  action_blocked: '规则拦截',
}

export interface OriginalRecord {
  id: string
  code: string
  name: string
  medium: string
  cornerSpots: CornerId[]
  hasPaperTexture: true
  scanShowsTexture: false
  structural: StructuralStatus
  occupancy: OccupancyState
  currentOrderId?: string
  splitId?: string
  homeLocation: string
  createdAt: string
}

export interface SplitRecord {
  id: string
  orientation: CutOrientation
  cutAt: string
  operator: string
  decision: string
  lentSide: HalfSide
}

export interface HalfPart {
  id: string
  code: string
  parentId: string
  splitId: string
  orientation: CutOrientation
  side: HalfSide
  label: string
  corners: CornerId[]
  role: 'retained' | 'lent'
  destination: string
  destinationKind: DestinationKind
  homeLocation: string
  occupancy: OccupancyState
  currentOrderId?: string
  lastReturnedAt?: string
  createdAt: string
}

export interface ShipmentRecord {
  id: string
  orderId: string
  at: string
  channel: string
  manifest: string[]
}

export interface LoanOrder {
  id: string
  targetKind: TargetKind
  targetId: string
  form: 'whole' | 'half'
  claimantId: string
  claimantName: string
  destination: string
  status: OrderStatus
  createdAt: string
  updatedAt: string
  dispatchAttempts: number
  shipments: ShipmentRecord[]
  lastError?: string
  interruptedAt?: string
  returnedAt?: string
}

export interface ClaimRecord {
  id: string
  requestKey: string
  claimantId: string
  claimantName: string
  targetKind: TargetKind
  targetId: string
  at: string
  outcome: ClaimOutcome
  code: ErrorCode
  message: string
  orderId?: string
}

export interface LedgerEvent {
  id: string
  at: string
  type: LedgerEventType
  message: string
  actor?: string
  refId?: string
}

export interface RetentionLedgerState {
  schema: typeof LEDGER_SCHEMA
  version: number
  createdAt: string
  original: OriginalRecord
  split?: SplitRecord
  parts: HalfPart[]
  orders: LoanOrder[]
  claims: ClaimRecord[]
  events: LedgerEvent[]
}

export interface ScopeView {
  title: string
  roleLabel: string
  cornerText: string
  can: string[]
  cannot: string[]
}

export interface EngineResult<T = unknown> {
  ok: boolean
  code: ErrorCode
  message: string
  state: RetentionLedgerState
  data?: T
  idempotent?: boolean
}

export interface ClaimInput {
  requestKey: string
  claimantId: string
  claimantName: string
  targetKind: TargetKind
  targetId?: string
  actor?: string
  destination?: string
  at?: string
}

export interface ClaimData {
  claim: ClaimRecord
  order?: LoanOrder
}

export interface SplitInput {
  orientation: CutOrientation
  lentSide: HalfSide
  operator?: string
  lentClaimant?: string
  lentRequestKey?: string
  at?: string
}

export interface SplitData {
  split: SplitRecord
  parts: HalfPart[]
  order: LoanOrder
}

export interface DispatchOptions {
  channel?: string
  at?: string
}

export interface InvariantCheck {
  id: string
  label: string
  ok: boolean
  detail: string
}

let sequence = 0
function uid(prefix: string): string {
  sequence += 1
  const rand = globalThis.crypto?.randomUUID?.().replaceAll('-', '').slice(0, 10)
    ?? Math.random().toString(16).slice(2, 12)
  return `${prefix}-${rand}-${sequence.toString(36)}`
}

function clone(state: RetentionLedgerState): RetentionLedgerState {
  return structuredClone(state)
}

function event(at: string, type: LedgerEventType, message: string, extra: Partial<LedgerEvent> = {}): LedgerEvent {
  return { id: uid('EVT'), at, type, message, ...extra }
}

function addEvent(
  next: RetentionLedgerState,
  at: string,
  type: LedgerEventType,
  message: string,
  extra: Partial<LedgerEvent> = {},
): LedgerEvent {
  const item = event(at, type, message, extra)
  next.events.push(item)
  return item
}

export function cornerLabels(corners: CornerId[]): string[] {
  return corners.map(corner => CORNERS[corner].label)
}

export function cornerText(corners: CornerId[]): string {
  return cornerLabels(corners).join('、')
}

export function targetLabel(state: RetentionLedgerState, kind: TargetKind, id: string): string {
  if (kind === 'original') {
    return state.original.id === id ? `${state.original.name}（整张）` : id
  }
  const part = state.parts.find(item => item.id === id)
  return part ? `${part.label}（${part.code}）` : id
}

export function activeOrderFor(
  state: RetentionLedgerState,
  kind: TargetKind,
  id: string,
): LoanOrder | undefined {
  return state.orders.find(order =>
    order.targetKind === kind
    && order.targetId === id
    && (order.status === 'reserved' || order.status === 'shipped'),
  )
}

export function allHalvesReturned(state: RetentionLedgerState): boolean {
  return state.parts.length === 2
    && state.parts.every(part => state.orders.some(
      order => order.targetKind === 'half' && order.targetId === part.id && order.status === 'returned',
    ))
}

/** 整张方案的可查范围说明。 */
export function buildWholeScope(): ScopeView {
  return {
    title: '整张蓝晒原样',
    roleLabel: '未裁·整件流通',
    cornerText: `四角斑齐全：${cornerText(ALL_CORNERS)}，可整张同框比对四角。`,
    can: [
      `四角有斑可同框互比：${cornerText(ALL_CORNERS)}`,
      '可直接查看整张实物的蓝晒纸纹与纸基状态（扫描件只能留影像，看不出纸纹）',
      '借展方收整张时，四角核对与纸纹查验都在同一件实物上进行',
    ],
    cannot: [
      '整张借出在外期间，图房无法随时调看实物纸纹，须等归还或约定现场复核时间',
      '任何扫描件都不能作为纸纹复核依据',
    ],
  }
}

/** 裁半后某一侧的可查范围说明（页面“写清两边还能查什么”的依据）。 */
export function buildHalfScope(args: {
  label: string
  corners: CornerId[]
  role: 'retained' | 'lent'
}): ScopeView {
  const missing = ALL_CORNERS.filter(corner => !args.corners.includes(corner))
  const roleNote = args.role === 'retained'
    ? '图房留存半张固定在留样册纸纹复核位，复核员可随时调实物查纸纹'
    : '外借半张在借展方；纸纹复核须在交接时查验或调回实物，扫描件不可替代'
  return {
    title: args.label,
    roleLabel: args.role === 'retained' ? '图房留存份' : '借展外借份',
    cornerText: `本半保留两角：${cornerText(args.corners)}（另两角在另一半上）。`,
    can: [
      `可比对本半两角斑：${cornerText(args.corners)}`,
      '可对本半实物复核蓝晒纸纹——扫描件看不出纸纹，必须看实物',
      roleNote,
      '本半的去向、单号与母样编号分别记账，可凭记录追溯',
    ],
    cannot: [
      `${cornerText(missing)}不在本半，单凭这半张无法比对那两角`,
      '要四角同框，须两半拼合或调齐两半的去向记录',
      '扫描件再清晰也不能证明纸纹，纸纹复核只认实物',
    ],
  }
}

export function createSeedLedger(at?: string): RetentionLedgerState {
  const now = at ?? new Date().toISOString()
  const original: OriginalRecord = {
    id: ORIGINAL_ID,
    code: ORIGINAL_CODE,
    name: '蓝晒原样·四角有斑',
    medium: '蓝晒（氰版印相）',
    cornerSpots: [...ALL_CORNERS],
    hasPaperTexture: true,
    scanShowsTexture: false,
    structural: 'intact',
    occupancy: 'home',
    homeLocation: '溪尾社区图房 · 留样册第 72 号页',
    createdAt: now,
  }
  const state: RetentionLedgerState = {
    schema: LEDGER_SCHEMA,
    version: 1,
    createdAt: now,
    original,
    parts: [],
    orders: [],
    claims: [],
    events: [],
  }
  addEvent(
    state,
    now,
    'ledger_seeded',
    `留样册建档：全册只剩一张四角有斑的蓝晒原样 ${ORIGINAL_CODE}；${cornerText(ALL_CORNERS)}四斑齐全。纸纹只存于实物，扫描件看不出纸纹。`,
    { refId: ORIGINAL_ID },
  )
  return state
}

function failure(
  state: RetentionLedgerState,
  code: ErrorCode,
  message: string,
): EngineResult<never> {
  return { ok: false, code, message, state }
}

function blockedResult(
  state: RetentionLedgerState,
  at: string,
  code: ErrorCode,
  message: string,
  refId?: string,
): EngineResult<never> {
  const next = clone(state)
  addEvent(next, at, 'action_blocked', message, { refId })
  next.version += 1
  return { ok: false, code, message, state: next }
}

/**
 * 两人同时提交领样的原子受理入口。
 * 同一 requestKey 幂等返回；同一标的已有有效占用时，后来者被拒。
 */
export function submitClaim(state: RetentionLedgerState, input: ClaimInput): EngineResult<ClaimData> {
  const at = input.at ?? new Date().toISOString()
  const key = input.requestKey.trim()
  const name = input.claimantName.trim()
  if (!key) return failure(state, 'VALIDATION', '缺少领样请求幂等键（requestKey）。')
  if (!name) return failure(state, 'VALIDATION', '请填写领样人姓名。')
  if (input.targetKind !== 'original' && input.targetKind !== 'half') {
    return failure(state, 'VALIDATION', '领样标的类型只能是整张原样或半张。')
  }

  const replay = state.claims.find(claim => claim.requestKey === key)
  if (replay) {
    const order = replay.orderId ? state.orders.find(item => item.id === replay.orderId) : undefined
    return {
      ok: replay.outcome === 'granted',
      code: replay.code,
      message: replay.outcome === 'granted'
        ? `同一领样请求 ${key} 已受理过，幂等返回原占用单 ${replay.orderId ?? ''}，未重复兑现。`
        : `同一领样请求 ${key} 已有拒绝记录：${replay.message}`,
      state,
      idempotent: true,
      data: { claim: replay, order },
    }
  }

  const targetId = input.targetId?.trim() || (input.targetKind === 'original' ? state.original.id : '')
  if (!targetId) return failure(state, 'TARGET_NOT_FOUND', '未指定领样的半张编号。')

  const next = clone(state)

  const reject = (code: ErrorCode, message: string): EngineResult<ClaimData> => {
    const claim: ClaimRecord = {
      id: uid('CLM'),
      requestKey: key,
      claimantId: input.claimantId || name,
      claimantName: name,
      targetKind: input.targetKind,
      targetId,
      at,
      outcome: 'rejected',
      code,
      message,
    }
    next.claims.push(claim)
    addEvent(next, at, 'claim_rejected', `${name} 提交领样被拒：${message}`, {
      actor: input.actor ?? name,
      refId: targetId,
    })
    next.version += 1
    return { ok: false, code, message, state: next, data: { claim } }
  }

  if (input.targetKind === 'original') {
    if (targetId !== next.original.id) return failure(state, 'TARGET_NOT_FOUND', `找不到原样 ${targetId}。`)
    if (next.original.structural === 'split') {
      return reject(
        'ORIGINAL_SPLIT_IRREVERSIBLE',
        `原样 ${next.original.code} 已裁成两半并分别记账，裁开不可逆；即使两半都已归还，也不得把原样当整张再借。可按半张分别登记领用。`,
      )
    }
  } else {
    const part = next.parts.find(item => item.id === targetId)
    if (!part) return failure(state, 'TARGET_NOT_FOUND', `找不到半张 ${targetId}。`)
  }

  const occupied = activeOrderFor(next, input.targetKind, targetId)
  if (occupied) {
    return reject(
      'TARGET_OCCUPIED',
      `${targetLabel(next, input.targetKind, targetId)} 已被 ${occupied.claimantName} 的领用单 ${occupied.id} 占用（${ORDER_STATUS_LABEL[occupied.status]}）。原纸只够兑现一份，本次提交不重复占用。`,
    )
  }

  const orderId = key.startsWith('REQ-') || key.startsWith('CLAIM-') ? key : `REQ-${key}`
  const destination = input.destination?.trim()
    || (input.targetKind === 'original'
      ? '溪尾借展方 · 展场（收整张）'
      : next.parts.find(item => item.id === targetId)?.destination
        ?? '溪尾借展方 · 展场（收半张）')

  const order: LoanOrder = {
    id: orderId,
    targetKind: input.targetKind,
    targetId,
    form: input.targetKind === 'original' ? 'whole' : 'half',
    claimantId: input.claimantId || name,
    claimantName: name,
    destination,
    status: 'reserved',
    createdAt: at,
    updatedAt: at,
    dispatchAttempts: 0,
    shipments: [],
  }
  next.orders.push(order)

  if (input.targetKind === 'original') {
    next.original.occupancy = 'reserved'
    next.original.currentOrderId = order.id
  } else {
    const part = next.parts.find(item => item.id === targetId)!
    part.occupancy = 'reserved'
    part.currentOrderId = order.id
  }

  const claim: ClaimRecord = {
    id: uid('CLM'),
    requestKey: key,
    claimantId: order.claimantId,
    claimantName: name,
    targetKind: input.targetKind,
    targetId,
    at,
    outcome: 'granted',
    code: 'OK',
    message: `领样兑现：${targetLabel(next, input.targetKind, targetId)} 已占用给 ${name}，单号 ${order.id}，待发件。`,
    orderId: order.id,
  }
  next.claims.push(claim)
  addEvent(
    next,
    at,
    'claim_granted',
    `${name} 同时提交的领样先行兑现：${targetLabel(next, input.targetKind, targetId)} 建立占用单 ${order.id}。原纸只够一份，其他并发提交将收到占用冲突回执。`,
    { actor: input.actor ?? name, refId: order.id },
  )
  addEvent(next, at, 'occupation_held', `占用恢复点：${order.id} 锁定 ${targetLabel(next, input.targetKind, targetId)}，中断后仍保持 reserved，重试只走同一单号。`, { refId: order.id })
  next.version += 1
  return { ok: true, code: 'OK', message: claim.message, state: next, data: { claim, order } }
}

/**
 * 裁定「裁半各留一份」：不可逆地把母样裁成两个半张，
 * 分别登记去向、角斑范围与可查内容；外借侧自动挂一笔待发占用单。
 */
export function splitOriginal(state: RetentionLedgerState, input: SplitInput): EngineResult<SplitData> {
  const at = input.at ?? new Date().toISOString()
  if (input.orientation !== 'vertical' && input.orientation !== 'horizontal') {
    return failure(state, 'VALIDATION', '裁线方向只能是竖裁或横裁。')
  }
  const sides = CUT_SIDES[input.orientation]
  if (!sides.includes(input.lentSide)) {
    return failure(state, 'VALIDATION', '外借侧必须属于所选裁线方向。')
  }
  const operator = input.operator?.trim() || '留样页操作员'

  if (state.original.structural === 'split') {
    return blockedResult(
      state,
      at,
      'SPLIT_ALREADY_DONE',
      `${state.original.code} 已按 ${state.split ? ORIENTATION_LABEL[state.split.orientation] : '原方案'} 裁开，两半去向已分别记账，不能重复裁半。`,
      state.original.id,
    )
  }
  const activeWhole = activeOrderFor(state, 'original', state.original.id)
  if (activeWhole) {
    return blockedResult(
      state,
      at,
      'WHOLE_LOAN_ACTIVE',
      `整张领用单 ${activeWhole.id}（${activeWhole.claimantName}）仍在${ORDER_STATUS_LABEL[activeWhole.status]}，须先了结该单才能改裁半方案。`,
      activeWhole.id,
    )
  }

  const next = clone(state)
  const splitId = uid('SPLIT')
  const orderId = input.lentRequestKey?.trim() || uid('REQ')
  const lentSpec = CUT_SPECS[input.orientation][input.lentSide]
  const retainedSide = sides.find(side => side !== input.lentSide)!
  const retainedSpec = CUT_SPECS[input.orientation][retainedSide]
  const now = at

  const split: SplitRecord = {
    id: splitId,
    orientation: input.orientation,
    cutAt: now,
    operator,
    decision: '裁半各留一份：一侧交借展方（收半张，只见两角），一侧留图房留样册（保纸纹供复核）。',
    lentSide: input.lentSide,
  }

  const makePart = (spec: CutSideSpec, role: 'retained' | 'lent'): HalfPart => {
    const sideCode = spec.side[0].toUpperCase()
    return {
      id: `${ORIGINAL_ID}-H-${sideCode}`,
      code: `${ORIGINAL_CODE}-H${sideCode}`,
      parentId: ORIGINAL_ID,
      splitId,
      orientation: input.orientation,
      side: spec.side,
      label: spec.label,
      corners: [...spec.corners],
      role,
      destination: role === 'lent'
        ? '溪尾借展方 · 展场（收半张）'
        : '图房留样册 · 第 72 号页纸纹复核位',
      destinationKind: role === 'lent' ? 'borrower' : 'room',
      homeLocation: `图房留样册 · 第 72 号页 · 半张归位夹（${spec.label}）`,
      occupancy: role === 'lent' ? 'reserved' : 'home',
      currentOrderId: role === 'lent' ? orderId : undefined,
      createdAt: now,
    }
  }

  // 按裁线两侧的固定顺序记账，保证两半角斑不重不漏。
  const parts = sides.map(side => makePart(CUT_SPECS[input.orientation][side], side === input.lentSide ? 'lent' : 'retained'))
  const lentPart = parts.find(part => part.side === input.lentSide)!
  const retainedPart = parts.find(part => part.side !== input.lentSide)!

  const order: LoanOrder = {
    id: orderId,
    targetKind: 'half',
    targetId: lentPart.id,
    form: 'half',
    claimantId: 'BORROWER-HALF',
    claimantName: input.lentClaimant?.trim() || '借展方收样经办人',
    destination: lentPart.destination,
    status: 'reserved',
    createdAt: now,
    updatedAt: now,
    dispatchAttempts: 0,
    shipments: [],
  }

  next.split = split
  next.parts = parts
  next.orders.push(order)
  next.original.structural = 'split'
  next.original.splitId = splitId
  next.original.occupancy = 'home'
  next.original.currentOrderId = undefined

  addEvent(
    next,
    now,
    'split_cut',
    `留样裁定「裁半各留一份」并执行：${ORIGINAL_CODE} 沿${input.orientation === 'vertical' ? '中线竖裁' : '中线横裁'}。${lentSpec.label}（${cornerText(lentSpec.corners)}）交借展方；${retainedSpec.label}（${cornerText(retainedSpec.corners)}）留图房纸纹复核位。裁开不可逆，母样此后不再按整张流通。`,
    { actor: operator, refId: splitId },
  )
  for (const part of parts) {
    addEvent(
      next,
      now,
      'destination_recorded',
      `${part.label} 去向分别记账：${part.destination}；保留角斑 ${cornerText(part.corners)}；记录编号 ${part.code}，母样 ${ORIGINAL_CODE}（${splitId}）——两半都认同一张原样。`,
      { refId: part.id },
    )
  }
  addEvent(
    next,
    now,
    'occupation_held',
    `外借侧 ${lentPart.label} 建立发件占用单 ${order.id}（${order.claimantName}），中断后占用仍在；留存侧 ${retainedPart.label} 在图房库位，可随时做纸纹复核。`,
    { refId: order.id },
  )
  next.version += 1
  return { ok: true, code: 'OK', message: '裁半完成：两半去向与可查范围已分别登记。', state: next, data: { split, parts, order } }
}

/** 登记一次发件中断：订单保持 reserved，占用不释放，等待同一单号重试。 */
export function recordDispatchInterruption(
  state: RetentionLedgerState,
  orderId: string,
  message: string,
  at?: string,
): EngineResult {
  const now = at ?? new Date().toISOString()
  const order = state.orders.find(item => item.id === orderId)
  if (!order) return failure(state, 'ORDER_NOT_FOUND', `找不到借出单 ${orderId}。`)
  if (order.status === 'shipped') {
    return failure(state, 'ORDER_NOT_DISPATCHABLE', `借出单 ${orderId} 已发件，不能再登记中断。`)
  }
  if (order.status === 'returned') {
    return failure(state, 'ORDER_NOT_DISPATCHABLE', `借出单 ${orderId} 已归还，不能登记发件中断。`)
  }

  const next = clone(state)
  const target = next.orders.find(item => item.id === orderId)!
  target.dispatchAttempts += 1
  target.lastError = message
  target.interruptedAt = now
  target.updatedAt = now
  // 关键：状态仍为 reserved，目标占用仍是 reserved —— “恢复原来的占用”。
  const targetRecord = target.targetKind === 'original'
    ? next.original
    : next.parts.find(part => part.id === target.targetId)
  if (targetRecord) targetRecord.occupancy = 'reserved'

  addEvent(
    next,
    now,
    'dispatch_interrupted',
    `借出单 ${orderId} 第 ${target.dispatchAttempts} 次发件中断：${message} 占用原样保留（${targetLabel(next, target.targetKind, target.targetId)} 仍为已占用·待发件）。重试复用同一单号，不重复发件。`,
    { refId: orderId },
  )
  next.version += 1
  return { ok: false, code: 'DISPATCH_INTERRUPTED', message, state: next }
}

function buildManifest(state: RetentionLedgerState, order: LoanOrder): string[] {
  if (order.targetKind === 'original') {
    return [
      `${state.original.code} ${state.original.name}`,
      `四角斑：${cornerText(state.original.cornerSpots)}（整张可四角比对）`,
      '实物蓝晒纸纹（扫描件不替代纸纹复核）',
    ]
  }
  const part = state.parts.find(item => item.id === order.targetId)
  if (!part) return [order.targetId]
  return [
    `${part.code} ${part.label}（母样 ${part.parentId}）`,
    `角斑：${cornerText(part.corners)}（半张只见两角）`,
    `去向：${order.destination}`,
  ]
}

/**
 * 发件完成（或幂等重试）。
 * 同一订单已有发件记录时直接返回原记录，绝不追加第二条发件。
 */
export function markOrderShipped(
  state: RetentionLedgerState,
  orderId: string,
  options: DispatchOptions = {},
): EngineResult<{ shipment: ShipmentRecord; idempotent: boolean }> {
  const at = options.at ?? new Date().toISOString()
  const order = state.orders.find(item => item.id === orderId)
  if (!order) return failure(state, 'ORDER_NOT_FOUND', `找不到借出单 ${orderId}。`)

  const existing = order.shipments[0]
  if (order.status === 'shipped' || existing) {
    const next = clone(state)
    addEvent(
      next,
      at,
      'dispatch_replayed',
      `对借出单 ${orderId} 的发件重试幂等返回：复用发件记录 ${existing?.id ?? '—'}（${existing ? new Date(existing.at).toLocaleString('zh-CN') : ''}），未重复发件。`,
      { refId: orderId },
    )
    next.version += 1
    return {
      ok: true,
      code: 'OK',
      message: `该单已发件，重试返回原发件记录 ${existing?.id ?? ''}，没有重复发件。`,
      state: next,
      idempotent: true,
      data: { shipment: existing!, idempotent: true },
    }
  }
  if (order.status === 'returned') {
    return failure(state, 'ORDER_NOT_DISPATCHABLE', `借出单 ${orderId} 已归还入库；如需再次借出，请新建领用单。`)
  }

  const next = clone(state)
  const current = next.orders.find(item => item.id === orderId)!
  current.dispatchAttempts += 1
  current.status = 'shipped'
  current.updatedAt = at
  current.lastError = undefined
  current.interruptedAt = undefined

  const shipment: ShipmentRecord = {
    id: `SHIP-${orderId}`,
    orderId,
    at,
    channel: options.channel?.trim() || '图房留样专递',
    manifest: buildManifest(next, current),
  }
  current.shipments.push(shipment)

  const targetRecord = current.targetKind === 'original'
    ? next.original
    : next.parts.find(part => part.id === current.targetId)
  if (targetRecord) targetRecord.occupancy = 'out'

  addEvent(
    next,
    at,
    'shipped',
    `借出单 ${orderId} 发件成功，发件记录 ${shipment.id}（${shipment.channel}）：${targetLabel(next, current.targetKind, current.targetId)} 已交${current.claimantName}。清单：${shipment.manifest.join(' / ')}。`,
    { refId: shipment.id },
  )
  next.version += 1
  return {
    ok: true,
    code: 'OK',
    message: `发件完成：${shipment.id}。`,
    state: next,
    data: { shipment, idempotent: false },
  }
}

/** 登记归还；整张归还后仍可再借，半张归还后母样仍保持 split 终局。 */
export function returnOrder(state: RetentionLedgerState, orderId: string, at?: string): EngineResult {
  const now = at ?? new Date().toISOString()
  const order = state.orders.find(item => item.id === orderId)
  if (!order) return failure(state, 'ORDER_NOT_FOUND', `找不到借出单 ${orderId}。`)
  if (order.status === 'returned') {
    return { ok: true, code: 'OK', message: `借出单 ${orderId} 已登记过归还，幂等返回。`, state, idempotent: true }
  }
  if (order.status === 'reserved') {
    return failure(state, 'NOT_SHIPPED', `借出单 ${orderId} 仍在占用待发，尚未发件，不能登记归还。`)
  }

  const next = clone(state)
  const current = next.orders.find(item => item.id === orderId)!
  current.status = 'returned'
  current.returnedAt = now
  current.updatedAt = now

  const targetRecord = current.targetKind === 'original'
    ? next.original
    : next.parts.find(part => part.id === current.targetId)
  if (targetRecord) targetRecord.occupancy = 'home'
  if (current.targetKind === 'half') {
    const part = next.parts.find(item => item.id === current.targetId)
    if (part) part.lastReturnedAt = now
  }

  if (current.targetKind === 'original') {
    addEvent(
      next,
      now,
      'returned',
      `整张原样 ${next.original.code} 已归还留样册（${orderId}）。它仍是未裁整张，可再次登记整张借出。`,
      { refId: orderId },
    )
  } else {
    const part = next.parts.find(item => item.id === current.targetId)
    addEvent(
      next,
      now,
      'returned',
      `${part?.label ?? current.targetId}（${part?.code ?? current.targetId}）已归还入库（${orderId}）；它仍归属已裁母样 ${next.original.code}，不会恢复为整张。`,
      { refId: orderId },
    )
    if (allHalvesReturned(next)) {
      addEvent(
        next,
        now,
        'all_halves_returned',
        `两半均已归还：${next.original.code} 保持「已裁」终局状态——不得把原样当整张再借；两个半张仍可分别登记领用。`,
        { refId: next.original.id },
      )
    }
  }
  next.version += 1
  return { ok: true, code: 'OK', message: '归还已登记，台账占用已释放。', state: next }
}

/**
 * 刷新/重开页面后的占用恢复：
 * 依据持久化订单把标的占用状态校正回订单所表示的状态，
 * 返回所有仍停在 reserved 的订单（中断后待重试的占用）。
 */
export function recoverLedger(input: RetentionLedgerState): {
  state: RetentionLedgerState
  pending: LoanOrder[]
  repaired: boolean
} {
  const next = clone(input)
  let repaired = false
  for (const order of next.orders) {
    if (order.status === 'reserved' || order.status === 'shipped') {
      const expected: OccupancyState = order.status === 'shipped' ? 'out' : 'reserved'
      const target = order.targetKind === 'original'
        ? next.original
        : next.parts.find(part => part.id === order.targetId)
      if (target && target.occupancy !== expected) {
        target.occupancy = expected
        target.currentOrderId = order.id
        repaired = true
      }
    } else if (order.status === 'returned') {
      const target = order.targetKind === 'original'
        ? next.original
        : next.parts.find(part => part.id === order.targetId)
      if (target && target.occupancy !== 'home') {
        target.occupancy = 'home'
        repaired = true
      }
    }
  }
  return { state: next, pending: next.orders.filter(order => order.status === 'reserved'), repaired }
}

/** 台账规则自检：页面与导出凭证共用，也是不变量的可执行说明。 */
export function verifyLedger(state: RetentionLedgerState): InvariantCheck[] {
  const checks: InvariantCheck[] = []

  checks.push({
    id: 'single-original',
    label: '全册只有一张蓝晒原样',
    ok: state.original.id === ORIGINAL_ID && state.parts.length <= 2,
    detail: `母样 ${state.original.code} · 半张 ${state.parts.length} 件`,
  })

  const cornersComplete = state.original.cornerSpots.length === 4
    && ALL_CORNERS.every(corner => state.original.cornerSpots.includes(corner))
  checks.push({
    id: 'four-corners',
    label: '原样四角有斑齐全',
    ok: cornersComplete,
    detail: `角斑 ${cornerText(state.original.cornerSpots)}`,
  })

  if (state.split) {
    const union = state.parts.flatMap(part => part.corners)
    const partition = state.parts.length === 2
      && new Set(union).size === 4
      && ALL_CORNERS.every(corner => union.includes(corner))
    checks.push({
      id: 'half-partition',
      label: '裁半后两角一组、不重不漏',
      ok: partition,
      detail: state.parts.map(part => `${part.label}→${cornerText(part.corners)}`).join('；'),
    })
    const sameOrigin = state.parts.every(part =>
      part.parentId === state.original.id && part.splitId === state.split!.id)
    checks.push({
      id: 'same-origin',
      label: '两半去向记录都认同一张原样',
      ok: sameOrigin && Boolean(state.split),
      detail: `母样 ${state.original.code} · 裁单 ${state.split.id}`,
    })
  } else {
    checks.push({ id: 'half-partition', label: '尚未裁半', ok: true, detail: '当前仍是完整整张，可走整张借出' })
    checks.push({ id: 'same-origin', label: '两半去向记录待裁半后生成', ok: true, detail: '—' })
  }

  const activeByTarget = new Map<string, LoanOrder[]>()
  for (const order of state.orders) {
    if (order.status === 'returned') continue
    const key = `${order.targetKind}:${order.targetId}`
    const list = activeByTarget.get(key) ?? []
    list.push(order)
    activeByTarget.set(key, list)
  }
  const noDoubleOccupancy = [...activeByTarget.values()].every(list => list.length === 1)
  const grantedCount = state.claims.filter(claim => claim.outcome === 'granted').length
  const rejectedCount = state.claims.filter(claim => claim.outcome === 'rejected').length
  checks.push({
    id: 'single-fulfillment',
    label: '两人同时领样只兑现一份（同一标的至多一笔有效占用）',
    ok: noDoubleOccupancy,
    detail: `领样提交 ${state.claims.length} 次 · 兑现 ${grantedCount} · 拒绝 ${rejectedCount} · 有效占用 ${activeByTarget.size} 个标的`,
  })

  const shipmentIdempotent = state.orders.every(order => {
    if (order.shipments.length > 1) return false
    if (order.status === 'shipped' || order.status === 'returned') return order.shipments.length === 1
    return order.shipments.length === 0
  })
  const shipmentTotal = state.orders.reduce((sum, order) => sum + order.shipments.length, 0)
  checks.push({
    id: 'no-duplicate-shipment',
    label: '重试不重复发件（每单发件记录至多一条）',
    ok: shipmentIdempotent,
    detail: `借出单 ${state.orders.length} 笔 · 发件记录 ${shipmentTotal} 条`,
  })

  if (state.original.structural === 'split') {
    const probe = submitClaim(clone(state), {
      requestKey: 'VERIFY-PROBE-ORIGINAL',
      claimantId: 'verify',
      claimantName: '规则自检探针',
      targetKind: 'original',
      targetId: state.original.id,
    })
    const blocked = !probe.ok && probe.code === 'ORIGINAL_SPLIT_IRREVERSIBLE'
    checks.push({
      id: 'no-whole-reloan-after-cut',
      label: allHalvesReturned(state)
        ? '两半都已归还，仍禁止把原样当整张再借'
        : '已裁原样永不按整张再借',
      ok: blocked,
      detail: blocked ? '整张领用探针被 ORIGINAL_SPLIT_IRREVERSIBLE 拦截' : '探针未被拦截，终局规则失效',
    })
  } else {
    checks.push({
      id: 'no-whole-reloan-after-cut',
      label: '未裁原样允许整张借出（裁半后转为永久拦截）',
      ok: true,
      detail: '当前 structural=intact',
    })
  }

  const occupancyConsistent = [...activeByTarget.entries()].every(([key, list]) => {
    const [kind, id] = key.split(':') as [TargetKind, string]
    const target = kind === 'original'
      ? state.original
      : state.parts.find(part => part.id === id)
    const expected: OccupancyState = list[0].status === 'shipped' ? 'out' : 'reserved'
    return Boolean(target) && target!.occupancy === expected
  })
  checks.push({
    id: 'occupancy-recoverable',
    label: '占用状态与订单一致，中断后可恢复原占用',
    ok: occupancyConsistent,
    detail: `待发件占用 ${state.orders.filter(order => order.status === 'reserved').length} 笔 · 在外 ${state.orders.filter(order => order.status === 'shipped').length} 笔`,
  })

  const claimsLinked = state.claims
    .filter(claim => claim.outcome === 'granted')
    .every(claim => state.orders.some(order => order.id === claim.orderId))
  checks.push({
    id: 'audit-trail',
    label: '每次兑现都挂占用单，每次拒绝都留痕',
    ok: claimsLinked,
    detail: `事件簿 ${state.events.length} 条`,
  })

  return checks
}

/** 导出凭证的汇总视图（JSON 下载与页面说明共用）。 */
export function buildLedgerCertificate(state: RetentionLedgerState) {
  return {
    schema: LEDGER_SCHEMA,
    exportedAt: new Date().toISOString(),
    original: {
      id: state.original.id,
      code: state.original.code,
      name: state.original.name,
      structural: state.original.structural,
      cornerSpots: state.original.cornerSpots,
      cornerScope: buildWholeScope(),
      homeLocation: state.original.homeLocation,
    },
    split: state.split ?? null,
    halves: state.parts.map(part => ({
      id: part.id,
      code: part.code,
      parentId: part.parentId,
      label: part.label,
      corners: part.corners,
      role: part.role,
      destination: part.destination,
      homeLocation: part.homeLocation,
      occupancy: part.occupancy,
      scope: buildHalfScope({ label: part.label, corners: part.corners, role: part.role }),
    })),
    orders: state.orders,
    claims: state.claims,
    events: state.events,
    invariantChecks: verifyLedger(state),
  }
}
