import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { isAxiosError } from 'axios'
import * as projectsApi from '@/api/projects'
import * as shotsApi from '@/api/shots'
import * as versionsApi from '@/api/versions'
import { describeVersionUploadError } from '@/utils/apiError'
import {
  isAllowedVersionFile,
  matchShotForVersion,
  versionNameFromFile,
} from '@/utils/versionBatchUpload'
import type { CompanyOut, ProjectOut, ShotNameOut } from '@/types/api'

export type BatchUploadState = 'loading' | 'ready' | 'not-found' | 'error'

export type BatchRowStatus =
  | 'pending'
  | 'uploading'
  | 'processing'
  | 'done'
  | 'error'
  | 'cancelled'

export interface BatchUploadRow {
  id: number
  file: File
  /** The version name the backend will derive from the file. */
  name: string
  size: number
  /** The shot the version goes to, chosen automatically or by hand. */
  shotId: number | null
  /** True when `shotId` came from the name match, not from the user. */
  auto: boolean
  status: BatchRowStatus
  progress: number
  error: string | null
}

export interface AddFilesResult {
  added: number
  rejected: number
}

// The list is shown and uploaded in alphabetical order of the version name.
function compareRows(a: BatchUploadRow, b: BatchUploadRow): number {
  return a.name.localeCompare(b.name) || a.file.name.localeCompare(b.file.name)
}

export const useVersionBatchUploadStore = defineStore('versionBatchUpload', () => {
  const state = ref<BatchUploadState>('loading')
  const project = ref<ProjectOut | null>(null)
  const shots = ref<ShotNameOut[]>([])
  const rows = ref<BatchUploadRow[]>([])
  const isUploading = ref(false)

  // A newer `open` invalidates an earlier one still in flight.
  let openToken = 0
  let nextRowId = 0
  // Abort controllers of the in-flight uploads, by row id.
  const controllers = new Map<number, AbortController>()
  let stopRequested = false

  const uploadableRows = computed(() =>
    rows.value.filter(
      (row) =>
        row.shotId !== null &&
        row.status !== 'done' &&
        row.status !== 'cancelled' &&
        row.status !== 'uploading' &&
        row.status !== 'processing',
    ),
  )
  const canUpload = computed(() => !isUploading.value && uploadableRows.value.length > 0)
  const hasRows = computed(() => rows.value.length > 0)

  async function open(company: CompanyOut, projectCode: string) {
    const token = ++openToken
    state.value = 'loading'
    project.value = null
    shots.value = []
    reset()

    try {
      const candidates = await projectsApi.listProjects(company.id, {
        code: projectCode,
        page_size: 1,
      })
      const found = candidates.items[0]
      if (token !== openToken) return
      if (!found) {
        state.value = 'not-found'
        return
      }

      const names = await shotsApi.listShotNames(found.id)
      if (token !== openToken) return
      project.value = found
      shots.value = names.items
      state.value = 'ready'
    } catch (error) {
      if (token !== openToken) return
      state.value = isAxiosError(error) && error.response?.status === 404 ? 'not-found' : 'error'
    }
  }

  function reset() {
    stopRequested = false
    controllers.clear()
    rows.value = []
    isUploading.value = false
  }

  /**
   * Adds the files that the upload accepts, matching each version name to
   * a shot. Files with an unsupported extension are counted, not added.
   * The rows are kept in alphabetical order of the version name.
   */
  function addFiles(files: readonly File[]): AddFilesResult {
    let added = 0
    let rejected = 0
    for (const file of files) {
      if (!isAllowedVersionFile(file.name)) {
        rejected += 1
        continue
      }
      const name = versionNameFromFile(file.name)
      const match = matchShotForVersion(name, shots.value)
      rows.value.push({
        id: nextRowId++,
        file,
        name,
        size: file.size,
        shotId: match?.id ?? null,
        auto: match !== null,
        status: 'pending',
        progress: 0,
        error: null,
      })
      added += 1
    }
    if (added > 0) rows.value.sort(compareRows)
    return { added, rejected }
  }

  function setShot(rowId: number, shotId: number | null) {
    const row = rows.value.find((candidate) => candidate.id === rowId)
    if (!row || isUploading.value) return
    row.shotId = shotId
    row.auto = false
    if (row.status === 'error' || row.status === 'cancelled') {
      row.status = 'pending'
      row.error = null
    }
  }

  function removeRow(rowId: number) {
    if (isUploading.value) return
    rows.value = rows.value.filter((row) => row.id !== rowId)
  }

  function clearRows() {
    if (isUploading.value) return
    rows.value = []
  }

  async function uploadRow(row: BatchUploadRow) {
    const shotId = row.shotId
    if (shotId === null) return
    row.status = 'uploading'
    row.progress = 0
    row.error = null
    const controller = new AbortController()
    controllers.set(row.id, controller)
    try {
      await versionsApi.uploadVersion(
        shotId,
        row.file,
        (loaded, total) => {
          row.progress = total ? Math.round((loaded / total) * 100) : 0
          if (loaded >= total) row.status = 'processing'
        },
        controller.signal,
      )
      row.status = 'done'
      row.progress = 100
    } catch (error) {
      if (controller.signal.aborted) {
        row.status = 'cancelled'
      } else {
        row.status = 'error'
        row.error = describeVersionUploadError(error)
      }
    } finally {
      controllers.delete(row.id)
    }
  }

  /** Uploads the rows that have a shot, one after another. */
  async function startUpload() {
    if (isUploading.value || !canUpload.value) return
    isUploading.value = true
    stopRequested = false
    try {
      for (const row of rows.value) {
        if (stopRequested) break
        if (row.shotId === null || row.status === 'done' || row.status === 'cancelled') {
          continue
        }
        await uploadRow(row)
      }
    } finally {
      isUploading.value = false
      controllers.clear()
    }
  }

  /** Cancels a single row: aborts it, or drops it from the queue. */
  function cancelRow(rowId: number) {
    const row = rows.value.find((candidate) => candidate.id === rowId)
    if (!row) return
    if (row.status === 'uploading' || row.status === 'processing') {
      controllers.get(rowId)?.abort()
    } else if (row.status === 'pending' || row.status === 'error') {
      row.status = 'cancelled'
    }
  }

  /** Aborts the current upload and drops every queued row. */
  function cancelAll() {
    stopRequested = true
    for (const row of rows.value) {
      if (row.status === 'uploading' || row.status === 'processing') {
        controllers.get(row.id)?.abort()
      } else if (row.status === 'pending' || row.status === 'error') {
        row.status = 'cancelled'
      }
    }
  }

  return {
    state,
    project,
    shots,
    rows,
    isUploading,
    hasRows,
    uploadableRows,
    canUpload,
    open,
    reset,
    addFiles,
    setShot,
    removeRow,
    clearRows,
    startUpload,
    cancelRow,
    cancelAll,
  }
})
