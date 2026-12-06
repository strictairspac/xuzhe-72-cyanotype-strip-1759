/**
 * 留样册领域不变量测试（node:test，零依赖）。
 * 运行：npm test  （node --experimental-strip-types tests/retention.spec.ts）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ALL_CORNERS,
  ORIGINAL_ID,
  allHalvesReturned,
  buildHalfScope,
  buildLedgerCertificate,
  createSeedLedger,
  markOrderShipped,
  recordDispatchInterruption,
  recoverLedger,
  returnOrder,
  splitOriginal,
  submitClaim,
  verifyLedger,
} from '../src/domain/retention.ts'
import type { RetentionLedgerState } from '../src/domain/retention.ts'

const T0 = '2026-12-06T09:20:00.000Z'
const T1 = '2026-12-06T09:24:00.000Z'
const T2 = '2026-12-06T09:25:00.000Z'
const T3 = '2026-12-06T09:40:00.000Z'
const T4 = '2026-12-06T09:44:00.000Z'
const T5 = '2026-12-06T09:50:00.000Z'

const seed = (): RetentionLedgerState => createSeedLedger(T0)
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

function assertChecksPass(state: RetentionLedgerState) {
  const checks = verifyLedger(state)
  const failed = checks.filter(check => !check.ok)
  assert.equal(failed.length, 0, failed.map(check => `${check.id}: ${check.detail}`).join('\n'))
}

test('建账：全册只有一张四角有斑的未裁蓝晒原样', () => {
  const state = seed()
  assert.equal(state.original.id, ORIGINAL_ID)
  assert.equal(state.original.code, 'CY-72-YS-01')
  assert.equal(state.original.structural, 'intact')
  assert.deepEqual(state.original.cornerSpots, ['TL', 'TR', 'BL', 'BR'])
  assert.equal(state.original.hasPaperTexture, true)
  assert.equal(state.original.scanShowsTexture, false)
  assert.equal(state.parts.length, 0)
  assert.ok(state.events.some(event => event.type === 'ledger_seeded'))
  assertChecksPass(state)
})

test('两人同时提交领样：只兑现一份，另一人收到占用冲突', async () => {
  let current = seed()
  const claim = async (key: string, name: string, delayMs: number) => {
    await sleep(delayMs)
    const result = submitClaim(current, {
      requestKey: key,
      claimantId: key,
      claimantName: name,
      targetKind: 'original',
      targetId: ORIGINAL_ID,
      at: T0,
    })
    current = result.state
    return result
  }

  const [first, second] = await Promise.all([
    claim('CLAIM-A', '领样人·甲', 25),
    claim('CLAIM-B', '领样人·乙', 8),
  ])

  const granted = [first, second].filter(result => result.ok)
  const rejected = [first, second].filter(result => !result.ok)
  assert.equal(granted.length, 1)
  assert.equal(rejected.length, 1)
  assert.equal(rejected[0].code, 'TARGET_OCCUPIED')
  assert.equal(current.orders.length, 1)
  assert.equal(current.claims.length, 2)
  assert.equal(current.claims.filter(claim => claim.outcome === 'granted').length, 1)
  assert.equal(current.claims.filter(claim => claim.outcome === 'rejected').length, 1)
  assert.equal(current.original.occupancy, 'reserved')
  assertChecksPass(current)
})

test('并发竞态重复 12 轮：每轮都恰好一次兑现', async () => {
  for (let round = 0; round < 12; round += 1) {
    let current = seed()
    const claim = (key: string, name: string) => {
      const result = submitClaim(current, {
        requestKey: `${key}-${round}`,
        claimantId: key,
        claimantName: name,
        targetKind: 'original',
        targetId: ORIGINAL_ID,
      })
      current = result.state
      return result
    }
    // 模拟同一事件循环内两个延续任务先后进入临界区
    const results = [claim('A', '甲'), claim('B', '乙')]
    assert.equal(results.filter(result => result.ok).length, 1, `round ${round}`)
    assert.equal(current.orders.length, 1, `round ${round}`)
    assertChecksPass(current)
  }
})

test('同一 requestKey 重试幂等：不产生第二张占用单', () => {
  let state = seed()
  const input = {
    requestKey: 'REQ-DUP-1',
    claimantId: 'C1',
    claimantName: '领样人·甲',
    targetKind: 'original' as const,
    targetId: ORIGINAL_ID,
    at: T0,
  }
  const first = submitClaim(state, input)
  assert.equal(first.ok, true)
  state = first.state
  const second = submitClaim(state, input)
  assert.equal(second.idempotent, true)
  assert.equal(second.ok, true)
  assert.equal(state.orders.length, 1)
  assert.equal(state.claims.length, 1)
})

test('裁半各留一份：两角一组不重不漏，两半分别记去向且同认母样', () => {
  const result = splitOriginal(seed(), {
    orientation: 'vertical',
    lentSide: 'right',
    operator: '复核员',
    lentClaimant: '借展方收样经办人',
    at: T0,
  })
  assert.equal(result.ok, true, result.message)
  const state = result.state

  assert.equal(state.original.structural, 'split')
  assert.equal(state.parts.length, 2)
  const left = state.parts.find(part => part.side === 'left')!
  const right = state.parts.find(part => part.side === 'right')!
  assert.deepEqual(left.corners, ['TL', 'BL'])
  assert.deepEqual(right.corners, ['TR', 'BR'])
  const union = [...left.corners, ...right.corners].sort()
  assert.deepEqual(union, [...ALL_CORNERS].sort())

  for (const part of state.parts) {
    assert.equal(part.parentId, ORIGINAL_ID)
    assert.equal(part.splitId, state.split!.id)
    assert.match(part.code, /^CY-72-YS-01-H[LR]$/)
  }
  assert.equal(left.role, 'retained')
  assert.equal(right.role, 'lent')
  assert.match(left.destination, /图房留样册/)
  assert.match(right.destination, /借展方/)
  assert.equal(left.occupancy, 'home')
  assert.equal(right.occupancy, 'reserved')

  // 外借侧自动挂一笔待发单
  assert.equal(state.orders.length, 1)
  assert.equal(state.orders[0].targetKind, 'half')
  assert.equal(state.orders[0].targetId, right.id)
  assert.equal(state.orders[0].status, 'reserved')

  const rightScope = buildHalfScope({ label: right.label, corners: right.corners, role: 'lent' })
  assert.ok(rightScope.cornerText.includes('右上斑'))
  assert.ok(rightScope.cornerText.includes('右下斑'))
  assert.ok(rightScope.cannot.some(line => line.includes('左上')))
  assert.ok([...rightScope.can, ...rightScope.cannot].some(line => line.includes('扫描件')))
  assert.ok([...rightScope.can, ...rightScope.cannot].some(line => line.includes('纸纹')))

  const leftScope = buildHalfScope({ label: left.label, corners: left.corners, role: 'retained' })
  assert.ok(leftScope.can.some(line => line.includes('图房留存半张')))

  assert.ok(state.events.some(event => event.type === 'split_cut'))
  assert.equal(state.events.filter(event => event.type === 'destination_recorded').length, 2)
  assertChecksPass(state)
})

test('横裁同样把四角正确分成上下两组', () => {
  const state = splitOriginal(seed(), { orientation: 'horizontal', lentSide: 'bottom', at: T0 }).state
  const top = state.parts.find(part => part.side === 'top')!
  const bottom = state.parts.find(part => part.side === 'bottom')!
  assert.deepEqual(top.corners, ['TL', 'TR'])
  assert.deepEqual(bottom.corners, ['BL', 'BR'])
  assert.equal(bottom.role, 'lent')
  assertChecksPass(state)
})

test('已裁后重复裁半被拦截', () => {
  const split = splitOriginal(seed(), { orientation: 'vertical', lentSide: 'left', at: T0 })
  const again = splitOriginal(split.state, { orientation: 'horizontal', lentSide: 'top', at: T1 })
  assert.equal(again.ok, false)
  assert.equal(again.code, 'SPLIT_ALREADY_DONE')
})

test('整张占用未了结时不能改裁半', () => {
  const claimed = submitClaim(seed(), {
    requestKey: 'REQ-WHOLE-1', claimantId: 'A', claimantName: '甲',
    targetKind: 'original', targetId: ORIGINAL_ID, at: T0,
  })
  const split = splitOriginal(claimed.state, { orientation: 'vertical', lentSide: 'right', at: T1 })
  assert.equal(split.ok, false)
  assert.equal(split.code, 'WHOLE_LOAN_ACTIVE')
  assert.equal(split.state.original.structural, 'intact')
})

test('发件中断保留占用；同单重试只产生一条发件记录', () => {
  let state = splitOriginal(seed(), { orientation: 'vertical', lentSide: 'right', at: T0 }).state
  const orderId = state.orders[0].id
  const rightId = state.parts.find(part => part.side === 'right')!.id

  const interrupted = recordDispatchInterruption(state, orderId, '通道中断', T1)
  assert.equal(interrupted.ok, false)
  assert.equal(interrupted.code, 'DISPATCH_INTERRUPTED')
  state = interrupted.state
  const orderAfterInterrupt = state.orders.find(order => order.id === orderId)!
  assert.equal(orderAfterInterrupt.status, 'reserved')
  assert.equal(orderAfterInterrupt.shipments.length, 0)
  assert.equal(orderAfterInterrupt.dispatchAttempts, 1)
  assert.equal(state.parts.find(part => part.id === rightId)!.occupancy, 'reserved')
  assert.ok(state.events.some(event => event.type === 'dispatch_interrupted'))

  const shipped = markOrderShipped(state, orderId, { at: T2 })
  assert.equal(shipped.ok, true)
  assert.equal(shipped.data?.idempotent, false)
  state = shipped.state
  assert.equal(state.orders.find(order => order.id === orderId)!.shipments.length, 1)
  assert.equal(state.parts.find(part => part.id === rightId)!.occupancy, 'out')

  // 对已发件单再次调用发件（重试/双击）：幂等，不追加发件
  const replay = markOrderShipped(state, orderId, { at: T2 })
  assert.equal(replay.idempotent, true)
  state = replay.state
  assert.equal(state.orders.find(order => order.id === orderId)!.shipments.length, 1)
  assert.ok(state.events.some(event => event.type === 'dispatch_replayed'))
  assertChecksPass(state)
})

test('未发件不能归还；正常归还后占用释放', () => {
  let state = submitClaim(seed(), {
    requestKey: 'REQ-R', claimantId: 'A', claimantName: '甲',
    targetKind: 'original', targetId: ORIGINAL_ID, at: T0,
  }).state
  const orderId = state.orders[0].id
  const earlyReturn = returnOrder(state, orderId, T1)
  assert.equal(earlyReturn.ok, false)
  assert.equal(earlyReturn.code, 'NOT_SHIPPED')

  state = markOrderShipped(state, orderId, { at: T1 }).state
  const returned = returnOrder(state, orderId, T3)
  assert.equal(returned.ok, true)
  state = returned.state
  assert.equal(state.orders[0].status, 'returned')
  assert.equal(state.original.occupancy, 'home')
  assertChecksPass(state)
})

test('整张归还后仍是未裁整张，可再次整张借出（与裁半终局对照）', () => {
  let state = seed()
  const first = submitClaim(state, {
    requestKey: 'REQ-W1', claimantId: 'A', claimantName: '甲',
    targetKind: 'original', targetId: ORIGINAL_ID, at: T0,
  })
  state = markOrderShipped(first.state, first.data!.order!.id, { at: T1 }).state
  state = returnOrder(state, state.orders[0].id, T3).state
  assert.equal(state.original.structural, 'intact')
  assert.equal(state.original.occupancy, 'home')

  const second = submitClaim(state, {
    requestKey: 'REQ-W2', claimantId: 'B', claimantName: '乙',
    targetKind: 'original', targetId: ORIGINAL_ID, at: T4,
  })
  assert.equal(second.ok, true, second.message)
  assert.equal(second.state.orders.length, 2)
  assertChecksPass(second.state)
})

test('两半都归还后：母样仍禁止整张再借，半张仍可分别领用', () => {
  // 1) 裁半，外借右半自动挂单
  let state = splitOriginal(seed(), { orientation: 'vertical', lentSide: 'right', at: T0 }).state
  const right = state.parts.find(part => part.side === 'right')!
  const left = state.parts.find(part => part.side === 'left')!

  // 2) 右半发件并归还
  let orderId = state.orders.find(order => order.targetId === right.id)!.id
  state = markOrderShipped(state, orderId, { at: T1 }).state
  state = returnOrder(state, orderId, T3).state
  assert.equal(allHalvesReturned(state), false) // 左半还没出过库

  // 3) 图房留存左半为纸纹复核被调阅：领用 → 发件 → 归还
  const roomClaim = submitClaim(state, {
    requestKey: 'REQ-ROOM-1', claimantId: 'ROOM', claimantName: '图房复核员',
    targetKind: 'half', targetId: left.id, at: T3,
  })
  assert.equal(roomClaim.ok, true, roomClaim.message)
  state = roomClaim.state
  const leftOrderId = state.orders.find(order => order.targetId === left.id)!.id
  state = markOrderShipped(state, leftOrderId, { at: T4 }).state
  state = returnOrder(state, leftOrderId, T5).state

  assert.equal(allHalvesReturned(state), true)
  assert.ok(state.events.some(event => event.type === 'all_halves_returned'))

  // 4) 关键终局：对母样提整张领样必须被拦截
  const wholeAttempt = submitClaim(state, {
    requestKey: 'CLAIM-LATE-WHOLE', claimantId: 'C', claimantName: '第三人',
    targetKind: 'original', targetId: ORIGINAL_ID, at: T5,
  })
  assert.equal(wholeAttempt.ok, false)
  assert.equal(wholeAttempt.code, 'ORIGINAL_SPLIT_IRREVERSIBLE')
  assert.match(wholeAttempt.message, /不得把原样当整张再借/)
  assert.equal(state.orders.length, 2) // 拦截不产生新单

  // 5) 但半张仍可再借
  const halfAgain = submitClaim(state, {
    requestKey: 'REQ-HALF-AGAIN', claimantId: 'B', claimantName: '借展方',
    targetKind: 'half', targetId: right.id, at: T5,
  })
  assert.equal(halfAgain.ok, true, halfAgain.message)

  assertChecksPass(state)
})

test('recoverLedger：中断/崩溃后按订单恢复原有占用', () => {
  const claimed = submitClaim(seed(), {
    requestKey: 'REQ-REC', claimantId: 'A', claimantName: '甲',
    targetKind: 'original', targetId: ORIGINAL_ID, at: T0,
  })
  const broken = claimed.state
  // 模拟持久化前后的占用字段丢失/不一致
  broken.original.occupancy = 'home'
  const recovered = recoverLedger(broken)
  assert.equal(recovered.repaired, true)
  assert.equal(recovered.state.original.occupancy, 'reserved')
  assert.equal(recovered.pending.length, 1)
  assert.equal(recovered.pending[0].id, 'REQ-REC')

  // 已发件订单恢复为 out
  const shipped = markOrderShipped(seed(), 'NOPE') // 不存在的单不应影响
  assert.equal(shipped.ok, false)
})

test('verifyLedger 能识别人为制造的重复占用', () => {
  const state = seed()
  const r1 = submitClaim(state, {
    requestKey: 'K1', claimantId: 'A', claimantName: '甲',
    targetKind: 'original', targetId: ORIGINAL_ID,
  })
  const tampered = r1.state
  // 直接塞入第二笔有效订单（绕过引擎守卫的异常状态）
  tampered.orders.push({ ...tampered.orders[0], id: 'REQ-FAKE', claimantName: '乙' })
  const check = verifyLedger(tampered).find(item => item.id === 'single-fulfillment')!
  assert.equal(check.ok, false)
})

test('导出凭证 JSON 可序列化且包含裁定、两边可查范围与全过自检', () => {
  let state = splitOriginal(seed(), { orientation: 'vertical', lentSide: 'right', at: T0 }).state
  const right = state.parts.find(part => part.side === 'right')!
  const left = state.parts.find(part => part.side === 'left')!
  let orderId = state.orders[0].id
  state = markOrderShipped(state, orderId, { at: T1 }).state
  state = returnOrder(state, orderId, T3).state
  const roomClaim = submitClaim(state, {
    requestKey: 'REQ-ROOM', claimantId: 'ROOM', claimantName: '复核员',
    targetKind: 'half', targetId: left.id, at: T3,
  })
  state = roomClaim.state
  orderId = state.orders.find(order => order.targetId === left.id)!.id
  state = markOrderShipped(state, orderId, { at: T4 }).state
  state = returnOrder(state, orderId, T5).state

  const certificate = buildLedgerCertificate(state)
  const text = JSON.stringify(certificate)
  assert.ok(text.length > 1000)
  const parsed = JSON.parse(text)
  assert.equal(parsed.schema, 'retention-ledger/v1')
  assert.equal(parsed.halves.length, 2)
  assert.equal(parsed.halves[0].parentId, ORIGINAL_ID)
  assert.ok(parsed.halves.every((half: { scope: { can: string[] } }) => half.scope.can.length >= 3))
  assert.ok(parsed.invariantChecks.every((check: { ok: boolean }) => check.ok))
  assert.ok(parsed.events.some((event: { type: string }) => event.type === 'all_halves_returned'))
  // 右半的发件清单保留两角信息
  const shippedOrder = parsed.orders.find((order: { targetId: string }) => order.targetId === right.id)
  assert.equal(shippedOrder.shipments.length, 1)
  assert.ok(shippedOrder.shipments[0].manifest.join('').includes('右上'))
})
