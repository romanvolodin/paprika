import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { NButton, NConfigProvider, NDialogProvider, NMessageProvider, NSelect } from 'naive-ui'
import ShotTasksBulkModal from '@/components/shots/ShotTasksBulkModal.vue'
import * as tasksApi from '@/api/tasks'
import type { ShotTaskBulkCreateOut, TaskStatusOut, TaskTypeOut } from '@/types/api'

vi.mock('@/api/tasks')

function buildType(): TaskTypeOut {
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
  }
}

function buildStatus(): TaskStatusOut {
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
  }
}

function mountModal(pinia: ReturnType<typeof createPinia>) {
  const submitted: ShotTaskBulkCreateOut[] = []
  const Host = defineComponent({
    setup() {
      return () =>
        h(NConfigProvider, null, {
          default: () =>
            h(NMessageProvider, null, {
              default: () =>
                h(NDialogProvider, null, {
                  default: () =>
                    h(ShotTasksBulkModal, {
                      show: true,
                      shotIds: [10, 11],
                      shotNames: { 10: '0010', 11: '0020' },
                      projectId: 1,
                      companyId: 7,
                      members: [],
                      onSubmitted: (result: ShotTaskBulkCreateOut) => submitted.push(result),
                    }),
                }),
            }),
        })
    },
  })
  const wrapper = mount(Host, { attachTo: document.body, global: { plugins: [pinia] } })
  return { wrapper, submitted }
}

function confirmButton(wrapper: ReturnType<typeof mount>) {
  const found = wrapper.findAllComponents(NButton).find((button) => button.text() === 'Добавить')
  if (!found) throw new Error('No confirm button')
  return found
}

describe('ShotTasksBulkModal', () => {
  let pinia: ReturnType<typeof createPinia>

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    vi.clearAllMocks()
    vi.mocked(tasksApi.listTaskTypes).mockResolvedValue({ items: [buildType()] })
    vi.mocked(tasksApi.listTaskStatuses).mockResolvedValue({ items: [buildStatus()] })
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('shows the title and the number of selected shots', async () => {
    mountModal(pinia)
    await flushPromises()

    expect(document.body.textContent).toContain('Добавить задачи на кадры')
    expect(document.body.textContent).toContain('Выбрано кадров: 2')
  })

  it('submits the picked existing task with the shared fields', async () => {
    vi.mocked(tasksApi.bulkCreateShotTasks).mockResolvedValue({
      shot_tasks_created: 2,
      tasks_created: 0,
      skipped: [],
    })
    const { wrapper, submitted } = mountModal(pinia)
    await flushPromises()

    wrapper.findAllComponents(NSelect)[0]!.vm.$emit('update:value', [100])
    await flushPromises()
    await confirmButton(wrapper).trigger('click')
    await flushPromises()

    expect(tasksApi.bulkCreateShotTasks).toHaveBeenCalledWith(1, {
      shot_ids: [10, 11],
      tasks: [{ task_id: 100 }],
      status_id: 1,
      assignee_id: null,
      estimated_hours: null,
    })
    expect(submitted).toHaveLength(1)
    expect(submitted[0]!.shot_tasks_created).toBe(2)
  })

  it('warns about the skipped duplicates', async () => {
    vi.mocked(tasksApi.bulkCreateShotTasks).mockResolvedValue({
      shot_tasks_created: 1,
      tasks_created: 0,
      skipped: [{ shot_id: 10, task_id: 100, task_code: 'CLN1', task_name: 'Клинап' }],
    })
    const { wrapper } = mountModal(pinia)
    await flushPromises()

    wrapper.findAllComponents(NSelect)[0]!.vm.$emit('update:value', [100])
    await flushPromises()
    await confirmButton(wrapper).trigger('click')
    await flushPromises()

    expect(document.body.textContent).toContain('Часть задач пропущена')
    expect(document.body.textContent).toContain('CLN1 Клинап — кадр 0010')
  })
})
