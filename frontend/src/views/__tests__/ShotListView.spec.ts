import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { NConfigProvider, NDialogProvider, NMessageProvider } from 'naive-ui'
import { createMemoryHistory, createRouter } from 'vue-router'
import ShotListView from '@/views/ShotListView.vue'
import { useCurrentCompanyStore } from '@/stores/currentCompany'
import * as projectsApi from '@/api/projects'
import * as shotsApi from '@/api/shots'
import type { CompanyOut, ProjectOut, ShotOut } from '@/types/api'

vi.mock('@/api/projects')
vi.mock('@/api/shots')

const company: CompanyOut = {
  id: 7,
  name: 'Acme',
  slug: 'acme',
  my_permissions: [],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const project: ProjectOut = {
  id: 1,
  company_id: 7,
  name: 'Feature Film',
  code: 'PRJ',
  description: '',
  cover: null,
  start_date: null,
  deadline: null,
  is_active: true,
  my_permissions: [],
  my_sees_all_shots: true,
  created_by: null,
  updated_by: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const shot: ShotOut = {
  id: 10,
  project_id: 1,
  group_ids: [],
  status_id: 3,
  name: '0010',
  rec_timecode: null,
  duration: null,
  created_by: null,
  updated_by: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

async function mountView() {
  // Render the cards so the selection checkbox is available.
  localStorage.setItem('paprika:view-mode:shots', 'cards')
  useCurrentCompanyStore().companies = [company]

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/:companySlug/:projectCode', component: ShotListView },
      {
        path: '/:companySlug/:projectCode/shots/:shotName',
        name: 'shot-detail',
        component: { render: () => null },
      },
      {
        path: '/:companySlug/:projectCode/import',
        name: 'shot-import',
        component: { render: () => null },
      },
    ],
  })
  router.push('/acme/PRJ')
  await router.isReady()

  const Host = defineComponent({
    render: () =>
      h(NConfigProvider, null, {
        default: () =>
          h(NMessageProvider, null, {
            default: () =>
              h(NDialogProvider, null, {
                default: () => h(ShotListView, { companySlug: 'acme', projectCode: 'PRJ' }),
              }),
          }),
      }),
  })
  const wrapper = mount(Host, { global: { plugins: [router] } })
  for (let i = 0; i < 5; i += 1) await flushPromises()
  return wrapper
}

describe('ShotListView', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()

    vi.mocked(projectsApi.listProjects).mockResolvedValue({
      items: [project],
      total: 1,
      page: 1,
      page_size: 1,
    })
    vi.mocked(projectsApi.listProjectMembers).mockResolvedValue({ items: [] })
    vi.mocked(shotsApi.listShotStatuses).mockResolvedValue({ items: [] })
    vi.mocked(shotsApi.listShotGroups).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 100,
    })
    vi.mocked(shotsApi.getShotFilters).mockResolvedValue({
      status_ids: [],
      assignee_ids: [],
      has_unassigned: false,
      has_no_tasks: false,
      task_options: [],
    })
    vi.mocked(shotsApi.listShots).mockResolvedValue({
      items: [shot],
      total: 1,
      page: 1,
      page_size: 50,
    })
  })

  it('shows the number of selected shots and grows it when a card is ticked', async () => {
    const wrapper = await mountView()

    expect(wrapper.text()).not.toContain('Выбрано')

    await wrapper.get('.shot-card__select-zone').trigger('mouseenter')
    await wrapper.get('.shot-card .n-checkbox').trigger('click')
    await nextTick()

    expect(wrapper.text()).toContain('Выбрано: 1')
    expect(wrapper.get('a.shot-card').classes()).toContain('shot-card--selected')
  })

  it('offers the bulk "add tasks" action once shots are selected', async () => {
    vi.mocked(projectsApi.listProjects).mockResolvedValue({
      items: [{ ...project, my_permissions: ['task.create'] }],
      total: 1,
      page: 1,
      page_size: 1,
    })
    const wrapper = await mountView()

    expect(wrapper.text()).not.toContain('Действия')

    await wrapper.get('.shot-card__select-zone').trigger('mouseenter')
    await wrapper.get('.shot-card .n-checkbox').trigger('click')
    await nextTick()

    expect(wrapper.text()).toContain('Действия')
  })
})
