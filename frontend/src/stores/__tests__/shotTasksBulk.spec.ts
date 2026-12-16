import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useShotTasksBulkStore } from '@/stores/shotTasksBulk'
import * as tasksApi from '@/api/tasks'
import type { TaskStatusOut, TaskTypeOut } from '@/types/api'

vi.mock('@/api/tasks')

function buildType(overrides: Partial<TaskTypeOut> = {}): TaskTypeOut {
  return {
    id: 3,
    company_id: 7,
    name: 'Композ',
    abbreviation: 'CMP',
    color: '#FF5733',
    created_by: null,
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function buildStatus(overrides: Partial<TaskStatusOut> = {}): TaskStatusOut {
  return {
    id: 1,
    company_id: 7,
    name: 'Не начата',
    color: '#FF5733',
    order: 0,
    is_default: true,
    created_by: null,
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function mockOptions() {
  vi.mocked(tasksApi.listTaskTypes).mockResolvedValue({ items: [buildType()] })
  vi.mocked(tasksApi.listTaskStatuses).mockResolvedValue({
    items: [buildStatus({ id: 1, name: 'Не начата', is_default: true })],
  })
}

describe('useShotTasksBulkStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('open loads the company task types and statuses and preselects the default status', async () => {
    mockOptions()

    const store = useShotTasksBulkStore()
    await store.open(7)

    expect(tasksApi.listTaskTypes).toHaveBeenCalledWith(7)
    expect(tasksApi.listTaskStatuses).toHaveBeenCalledWith(7)
    expect(store.types).toHaveLength(1)
    expect(store.statuses).toHaveLength(1)
    expect(store.statusId).toBe(1)
    expect(store.isLoadingOptions).toBe(false)
  })

  it('open for the same company does not reload the options', async () => {
    mockOptions()
    const store = useShotTasksBulkStore()
    await store.open(7)
    vi.mocked(tasksApi.listTaskTypes).mockClear()

    await store.open(7)

    expect(tasksApi.listTaskTypes).not.toHaveBeenCalled()
  })

  it('cannot submit without a task and while a new task is incomplete', async () => {
    mockOptions()
    const store = useShotTasksBulkStore()
    await store.open(7)

    expect(store.canSubmit).toBe(false)

    store.addNewTask()
    expect(store.hasIncompleteNewTask).toBe(true)
    expect(store.canSubmit).toBe(false)

    store.newTasks[0].name = 'Ротоскоп'
    store.newTasks[0].type_id = 3
    expect(store.hasIncompleteNewTask).toBe(false)
    expect(store.canSubmit).toBe(true)
  })

  it('can submit once an existing task is picked', async () => {
    mockOptions()
    const store = useShotTasksBulkStore()
    await store.open(7)

    store.existingTaskIds = [100]

    expect(store.canSubmit).toBe(true)
  })

  it('submit sends the existing and the new tasks with the shared fields', async () => {
    mockOptions()
    vi.mocked(tasksApi.bulkCreateShotTasks).mockResolvedValue({
      shot_tasks_created: 4,
      tasks_created: 1,
      skipped: [],
    })
    const store = useShotTasksBulkStore()
    await store.open(7)
    store.existingTaskIds = [100]
    store.addNewTask()
    store.newTasks[0].name = '  Ротоскоп  '
    store.newTasks[0].type_id = 3
    store.statusId = 2
    store.assigneeId = 5
    store.estimatedHours = 4

    const result = await store.submit(1, [10, 11])

    expect(tasksApi.bulkCreateShotTasks).toHaveBeenCalledWith(1, {
      shot_ids: [10, 11],
      tasks: [
        { task_id: 100 },
        { name: 'Ротоскоп', type_id: 3 },
      ],
      status_id: 2,
      assignee_id: 5,
      estimated_hours: 4,
    })
    expect(result.shot_tasks_created).toBe(4)
    expect(store.isSubmitting).toBe(false)
  })

  it('add and remove manage the new task drafts', async () => {
    mockOptions()
    const store = useShotTasksBulkStore()
    await store.open(7)

    store.addNewTask()
    store.addNewTask()
    expect(store.newTasks).toHaveLength(2)

    store.removeNewTask(store.newTasks[0].id)
    expect(store.newTasks).toHaveLength(1)
  })
})
