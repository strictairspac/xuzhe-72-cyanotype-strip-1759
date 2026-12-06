import {
  createSeedLedger,
  markOrderShipped,
  recordDispatchInterruption,
  recoverLedger,
  returnOrder,
  splitOriginal,
  submitClaim,
} from '../domain/retention'
import type {
  ClaimInput,
  EngineResult,
  RetentionLedgerState,
  SplitInput,
} from '../domain/retention'
import { clearRetention, readRetention, writeRetention } from './retention-storage'

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

export function createRetentionWorkspace() {
  const loaded = readRetention()
  const recovered = recoverLedger(loaded ?? createSeedLedger())
  let current: RetentionLedgerState = recovered.state
  if (loaded && recovered.repaired) writeRetention(current)

  const observers = new Set<() => void>()

  function commit(next: RetentionLedgerState): string {
    const error = writeRetention(next)
    if (error) return error
    current = next
    for (const refresh of observers) refresh()
    return ''
  }

  /** 把引擎结果落盘并广播；存储失败时回退为当前台账，不应用该次变更。 */
  function apply<T>(result: EngineResult<T>): EngineResult<T> {
    const storageError = commit(result.state)
    if (storageError) {
      return { ...result, ok: false, code: 'STORAGE_ERROR', message: storageError, state: current }
    }
    return result
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },

    /** 重新读取浏览器存储并做占用恢复（对应“重开页面恢复原来的占用”）。 */
    reload() {
      const loadedState = readRetention() ?? createSeedLedger()
      const recoveredState = recoverLedger(loadedState)
      current = recoveredState.state
      if (recoveredState.repaired) writeRetention(current)
      for (const refresh of observers) refresh()
      return recoveredState.pending
    },

    /** 重置为唯一一张未裁蓝晒原样的演示台账。 */
    reset() {
      clearRetention()
      current = createSeedLedger()
      writeRetention(current)
      for (const refresh of observers) refresh()
      return current
    },

    /**
     * 领样受理。刻意保留一个异步等待：两人同时点提交时，
     * 临界区（引擎的同步占用守卫 + 落盘）仍按 JS 单线程顺序执行，
     * 先到者占用，后到者收到 TARGET_OCCUPIED。
     */
    async claim(input: ClaimInput, latencyMs?: number): Promise<EngineResult> {
      await delay(latencyMs ?? 18 + Math.random() * 46)
      return apply(submitClaim(current, input))
    },

    split(input: SplitInput): EngineResult {
      return apply(splitOriginal(current, input))
    },

    /**
     * 发件：
     * - interrupt=true 模拟通道在签收前中断，订单停在 reserved，占用保留；
     * - 正常或重试都走 markOrderShipped，订单已有发件记录时幂等返回。
     */
    async dispatch(orderId: string, options: { interrupt?: boolean; latencyMs?: number } = {}): Promise<EngineResult> {
      await delay(options.latencyMs ?? (options.interrupt ? 420 : 300))
      if (options.interrupt) {
        return apply(recordDispatchInterruption(
          current,
          orderId,
          '发件通道中断：签收确认未返回，纸质件状态未知，申请单与占用保留。',
        ))
      }
      return apply(markOrderShipped(current, orderId))
    },

    returnOrder(orderId: string): EngineResult {
      return apply(returnOrder(current, orderId))
    },
  }
}

export const retentionWorkspace = createRetentionWorkspace()
