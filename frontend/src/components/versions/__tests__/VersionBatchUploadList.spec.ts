import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { NConfigProvider, NSelect } from 'naive-ui'
import VersionBatchUploadList from '@/components/versions/VersionBatchUploadList.vue'
import { useVersionBatchUploadStore } from '@/stores/versionBatchUpload'
import * as projectsApi from '@/api/projects'
import * as shotsApi from '@/api/shots'
import type { CompanyOut, ProjectOut } from '@/types/api'

vi.mock('@/api/projects')
vi.mock('@/api/shots')

const company = { id: 7, name: 'Acme', slug: 'acme' } as CompanyOut

async function prepareStore() {
  vi.mocked(projectsApi.listProjects).mockResolvedValue({
    items: [{ id: 1, company_id: 7, code: 'PRJ', name: 'Film' } as ProjectOut],
    total: 1,
    page: 1,
    page_size: 1,
  })
  vi.mocked(shotsApi.listShotNames).mockResolvedValue({ items: [{ id: 5, name: 'PRJ_0010' }] })
  const store = useVersionBatchUploadStore()
  await store.open(company, 'PRJ')
  return store
}

function mountList() {
  return mount(
    defineComponent({
      render: () =>
        h(NConfigProvider, null, { default: () => h(VersionBatchUploadList) }),
    }),
  )
}

describe('VersionBatchUploadList', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('shows the green check for a matched file', async () => {
    const store = await prepareStore()
    store.addFiles([new File(['x'], 'PRJ_0010_v01.mp4')])

    const wrapper = mountList()

    expect(wrapper.find('[data-test="found"]').text()).toContain('кадр найден')
    expect(wrapper.findComponent(NSelect).exists()).toBe(false)
  })

  it('offers a select for a file that matched no shot', async () => {
    const store = await prepareStore()
    store.addFiles([new File(['x'], 'OTHER_v01.mp4')])

    const wrapper = mountList()

    expect(wrapper.find('[data-test="found"]').exists()).toBe(false)
    expect(wrapper.findComponent(NSelect).exists()).toBe(true)
  })

  it('offers to cancel a row that has a shot', async () => {
    const store = await prepareStore()
    store.addFiles([new File(['x'], 'PRJ_0010_v01.mp4')])

    const wrapper = mountList()

    expect(wrapper.find('[data-test="cancel-row"]').exists()).toBe(true)
  })
})
