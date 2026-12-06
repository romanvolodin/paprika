import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { NMessageProvider } from 'naive-ui'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import VersionBatchUploadView from '@/views/VersionBatchUploadView.vue'
import { useAuthStore } from '@/stores/auth'
import { useCurrentCompanyStore } from '@/stores/currentCompany'
import * as projectsApi from '@/api/projects'
import * as shotsApi from '@/api/shots'
import * as versionsApi from '@/api/versions'
import type { CompanyOut, VersionOut } from '@/types/api'
import { buildProjectFor, type StarterRole } from './starterRoles'

vi.mock('@/api/projects')
vi.mock('@/api/shots')
vi.mock('@/api/versions')

const company = { id: 7, name: 'Acme', slug: 'acme' } as CompanyOut

async function mountView(role: StarterRole) {
  useAuthStore().currentUser = {
    id: 1,
    email: 'a@paprika.dev',
    first_name: 'A',
    last_name: 'One',
    avatar: null,
    is_active: true,
    date_joined: '2026-01-01T00:00:00Z',
    is_superuser: false,
    must_change_password: false,
  }
  const currentCompany = useCurrentCompanyStore()
  currentCompany.companies = [company]

  vi.mocked(projectsApi.listProjects).mockResolvedValue({
    items: [buildProjectFor(role)],
    total: 1,
    page: 1,
    page_size: 1,
  })
  vi.mocked(shotsApi.listShotNames).mockResolvedValue({
    items: [{ id: 5, name: 'PRJ_0010' }],
  })

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/:companySlug/:projectCode/versions/upload',
        component: VersionBatchUploadView,
        props: true,
      },
    ],
  })
  router.push('/acme/PRJ/versions/upload')
  await router.isReady()

  const Host = () => h(NMessageProvider, null, { default: () => h(RouterView) })
  const wrapper = mount(defineComponent({ render: Host }), { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

function selectFiles(wrapper: ReturnType<typeof mount>, files: File[]) {
  const input = wrapper.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: files, configurable: true })
  return input.trigger('change')
}

describe('VersionBatchUploadView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('offers the batch upload to a member who can write', async () => {
    const wrapper = await mountView('executor')

    expect(wrapper.text()).toContain('Пакетная загрузка версий')
    expect(wrapper.find('input[type="file"]').exists()).toBe(true)
  })

  it('tells a client they cannot upload', async () => {
    const wrapper = await mountView('client')

    expect(wrapper.find('input[type="file"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('не позволяет загружать версии')
  })

  it('marks a matched file and offers a select for an unmatched one', async () => {
    const wrapper = await mountView('executor')

    await selectFiles(wrapper, [
      new File(['x'], 'PRJ_0010_v01.mp4'),
      new File(['x'], 'OTHER_v01.mp4'),
    ])
    await flushPromises()

    // Alphabetical: OTHER_v01 (unmatched) first, PRJ_0010_v01 (matched) second.
    const rows = wrapper.findAll('[data-test="batch-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].find('[data-test="found"]').exists()).toBe(false)
    expect(rows[0].find('.n-select').exists()).toBe(true)
    expect(rows[1].find('[data-test="found"]').text()).toContain('кадр найден')
  })

  it('uploads only the files that have a shot', async () => {
    vi.mocked(versionsApi.uploadVersion).mockResolvedValue({ id: 1 } as VersionOut)
    const wrapper = await mountView('executor')

    await selectFiles(wrapper, [
      new File(['x'], 'PRJ_0010_v01.mp4'),
      new File(['x'], 'OTHER_v01.mp4'),
    ])
    await flushPromises()

    await wrapper.find('[data-test="submit"]').trigger('click')
    await flushPromises()

    expect(versionsApi.uploadVersion).toHaveBeenCalledTimes(1)
    expect(vi.mocked(versionsApi.uploadVersion).mock.calls[0][0]).toBe(5)
  })
})
