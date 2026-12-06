import { meta } from './workspace'
import { LEDGER_SCHEMA } from '../domain/retention'
import type { RetentionLedgerState } from '../domain/retention'

const key = meta.slug + ':retention-ledger:v1'

/** 读取留样台账；结构不可信或版本不符时返回 undefined，由调用方装载样例。 */
export function readRetention(): RetentionLedgerState | undefined {
  try {
    if (typeof localStorage === 'undefined') return undefined
    const data = JSON.parse(localStorage.getItem(key) ?? 'null') as RetentionLedgerState | null
    if (!data || data.schema !== LEDGER_SCHEMA) return undefined
    if (!data.original || !Array.isArray(data.parts) || !Array.isArray(data.orders)
      || !Array.isArray(data.claims) || !Array.isArray(data.events)) return undefined
    if (!['intact', 'split'].includes(data.original.structural)) return undefined
    return data
  } catch {
    return undefined
  }
}

export function writeRetention(state: RetentionLedgerState): string {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存留样台账，请释放存储空间后重试，或先导出台账凭证。'
  }
}

export function clearRetention() {
  try {
    localStorage.removeItem(key)
  } catch {
    // 忽略隐私模式等存储不可用场景
  }
}

export const retentionStorageKey = key
