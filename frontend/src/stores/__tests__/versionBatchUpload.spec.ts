import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useVersionBatchUploadStore } from '@/stores/versionBatchUpload'
import * as projectsApi from '@/api/projects'
import * as shotsApi from '@/api/shots'
import * as versionsApi from '@/api/versions'
import type { CompanyOut, ProjectOut, VersionOut } from '@/types/api'

vi.mock('@/api/projects')
vi.mock('@/api/shots')
vi.mock('@/api/versions')

const company = { id: 7, name: 'Acme', slug: 'acme' } as CompanyOut
const project = { id: 1, company_id: 7, code: 'PRJ', name: 'Film' } as ProjectOut

function file(name: string) {
  return new File(['x'], name, { type: 'application/octet-stream' })
}

function version() {
  return { id: 1 } as VersionOut
}

async function readyStore(shotNames: Array<{ id: number; name: string }>) {
  vi.mocked(shotsApi.listShotNames).mockResolvedValue({ items: shotNames })
  const store = useVersionBatchUploadStore()
  await store.open(company, 'PRJ')
  return store
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  vi.mocked(projectsApi.listProjects).mockResolvedValue({
    items: [project],
    total: 1,
    page: 1,
    page_size: 1,
  })
  vi.mocked(shotsApi.listShotNames).mockResolvedValue({ items: [] })
  vi.mocked(versionsApi.uploadVersion).mockResolvedValue(version())
})

describe('open', () => {
  it('loads the project and its shot names', async () => {
    const store = await readyStore([{ id: 5, name: 'PRJ_0010' }])

    expect(store.state).toBe('ready')
    expect(store.project).toEqual(project)
    expect(store.shots).toEqual([{ id: 5, name: 'PRJ_0010' }])
    expect(projectsApi.listProjects).toHaveBeenCalledWith(7, { code: 'PRJ', page_size: 1 })
    expect(shotsApi.listShotNames).toHaveBeenCalledWith(1)
  })

  it('is not-found for an unknown project code', async () => {
    vi.mocked(projectsApi.listProjects).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 1,
    })

    const store = useVersionBatchUploadStore()
    await store.open(company, 'PRJ')

    expect(store.state).toBe('not-found')
  })

  it('is an error when loading fails', async () => {
    vi.mocked(projectsApi.listProjects).mockRejectedValue(new Error('boom'))

    const store = useVersionBatchUploadStore()
    await store.open(company, 'PRJ')

    expect(store.state).toBe('error')
  })
})

describe('addFiles', () => {
  it('matches a file to a shot and keeps the version name without extension', async () => {
    const store = await readyStore([{ id: 5, name: 'PRJ_0010' }])

    store.addFiles([file('PRJ_0010_v02.mp4')])

    expect(store.rows).toHaveLength(1)
    expect(store.rows[0].name).toBe('PRJ_0010_v02')
    expect(store.rows[0].shotId).toBe(5)
    expect(store.rows[0].auto).toBe(true)
  })

  it('leaves an unmatched file without a shot', async () => {
    const store = await readyStore([{ id: 5, name: 'PRJ_0010' }])

    store.addFiles([file('OTHER_v01.mp4')])

    expect(store.rows[0].shotId).toBeNull()
    expect(store.rows[0].auto).toBe(false)
  })

  it('counts files with an unsupported extension instead of adding them', async () => {
    const store = await readyStore([])

    const result = store.addFiles([file('a.mp4'), file('b.mov')])

    expect(result).toEqual({ added: 1, rejected: 1 })
    expect(store.rows.map((row) => row.name)).toEqual(['a'])
  })

  it('keeps the selected files in alphabetical order of the version name', async () => {
    const store = await readyStore([])

    store.addFiles([file('b_v02.mp4'), file('c_v01.mp4'), file('a_v01.mp4')])

    expect(store.rows.map((row) => row.name)).toEqual(['a_v01', 'b_v02', 'c_v01'])
  })

  it('re-sorts when more files are added later', async () => {
    const store = await readyStore([])
    store.addFiles([file('c_v01.mp4')])

    store.addFiles([file('a_v01.mp4')])

    expect(store.rows.map((row) => row.name)).toEqual(['a_v01', 'c_v01'])
  })
})

describe('setShot', () => {
  it('assigns a shot by hand and clears the auto flag', async () => {
    const store = await readyStore([{ id: 5, name: 'PRJ_0010' }])
    store.addFiles([file('OTHER_v01.mp4')])

    store.setShot(store.rows[0].id, 5)

    expect(store.rows[0].shotId).toBe(5)
    expect(store.rows[0].auto).toBe(false)
  })
})

describe('startUpload', () => {
  it('uploads only the rows that have a shot, one after another', async () => {
    const store = await readyStore([
      { id: 5, name: 'PRJ_0010' },
      { id: 6, name: 'PRJ_0020' },
    ])
    store.addFiles([file('PRJ_0010_v01.mp4'), file('OTHER_v01.mp4'), file('PRJ_0020_v01.mp4')])
    const uploaded: number[] = []
    vi.mocked(versionsApi.uploadVersion).mockImplementation(async (shotId) => {
      uploaded.push(shotId)
      return version()
    })

    await store.startUpload()

    // The rows are alphabetical, so the unmatched one sits between them.
    expect(store.rows.map((row) => row.name)).toEqual(['OTHER_v01', 'PRJ_0010_v01', 'PRJ_0020_v01'])
    expect(uploaded).toEqual([5, 6])
    expect(store.rows.map((row) => row.status)).toEqual(['pending', 'done', 'done'])
    expect(store.isUploading).toBe(false)
  })

  it('reports progress and marks a row as processing after the last byte', async () => {
    const store = await readyStore([{ id: 5, name: 'PRJ_0010' }])
    store.addFiles([file('PRJ_0010_v01.mp4')])
    const seen: Array<[string, number]> = []
    vi.mocked(versionsApi.uploadVersion).mockImplementation(async (_id, _file, onProgress) => {
      onProgress?.(50, 100)
      seen.push([store.rows[0].status, store.rows[0].progress])
      onProgress?.(100, 100)
      seen.push([store.rows[0].status, store.rows[0].progress])
      return version()
    })

    await store.startUpload()

    expect(seen).toEqual([
      ['uploading', 50],
      ['processing', 100],
    ])
    expect(store.rows[0].status).toBe('done')
  })

  it('keeps the error message of a failed row and leaves the others alone', async () => {
    const store = await readyStore([{ id: 5, name: 'PRJ_0010' }])
    store.addFiles([file('PRJ_0010_v01.mp4')])
    vi.mocked(versionsApi.uploadVersion).mockRejectedValue(new Error('boom'))

    await store.startUpload()

    expect(store.rows[0].status).toBe('error')
    expect(store.rows[0].error).toBe('Не удалось загрузить версию.')
  })
})

describe('cancel', () => {
  it('drops a queued row from the run', async () => {
    const store = await readyStore([{ id: 5, name: 'PRJ_0010' }])
    store.addFiles([file('PRJ_0010_v01.mp4')])

    store.cancelRow(store.rows[0].id)

    expect(store.rows[0].status).toBe('cancelled')
    expect(store.canUpload).toBe(false)
  })

  it('aborts the in-flight upload and stops the queue', async () => {
    const store = await readyStore([
      { id: 5, name: 'PRJ_0010' },
      { id: 6, name: 'PRJ_0020' },
    ])
    store.addFiles([file('PRJ_0010_v01.mp4'), file('PRJ_0020_v01.mp4')])
    vi.mocked(versionsApi.uploadVersion).mockImplementation(
      (_id, _file, _onProgress, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )

    const upload = store.startUpload()
    store.cancelAll()
    await upload

    expect(store.rows.map((row) => row.status)).toEqual(['cancelled', 'cancelled'])
    expect(store.isUploading).toBe(false)
  })
})
