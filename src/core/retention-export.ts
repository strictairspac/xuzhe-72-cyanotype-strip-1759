import { meta } from './workspace'
import { buildLedgerCertificate } from '../domain/retention'
import type { RetentionLedgerState } from '../domain/retention'

/** 导出留样台账凭证 JSON：含裁定、两半可查范围、去向、订单、事件与规则自检。 */
export function exportRetentionLedger(state: RetentionLedgerState) {
  const certificate = buildLedgerCertificate(state)
  const text = JSON.stringify({ workspace: meta.title, ...certificate }, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: `${meta.slug}-retention-ledger-${new Date().toISOString().slice(0, 10)}.json`,
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
