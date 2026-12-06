import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { workspace } from './core/state'
import { retentionWorkspace } from './core/retention'

export const useWorkspace = defineStore('workspace', () => {
  const state = shallowRef(workspace.state())
  workspace.subscribe(() => { state.value = workspace.state() })
  return { state }
})

export const useRetention = defineStore('retention', () => {
  const state = shallowRef(retentionWorkspace.state())
  retentionWorkspace.subscribe(() => { state.value = retentionWorkspace.state() })
  return { state }
})

export { workspace, retentionWorkspace }
