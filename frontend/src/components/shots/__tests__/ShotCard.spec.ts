import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ShotCard from '@/components/shots/ShotCard.vue'
import type { ShotOut, ShotStatusOut } from '@/types/api'

function buildShot(overrides: Partial<ShotOut> = {}): ShotOut {
  return {
    id: 5,
    project_id: 1,
    group_ids: [],
    status_id: 3,
    name: 'PRJ_0010',
    rec_timecode: null,
    duration: null,
    thumb: 'http://localhost/media/PRJ_0010_v02.jpg',
    created_by: null,
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

const status = {
  id: 3,
  company_id: 1,
  name: 'В работе',
  color: '#e8a33d',
  order: 1,
  is_default: false,
} as ShotStatusOut

async function mountCard(
  props: {
    shot?: ShotOut
    status?: ShotStatusOut
    isSelectable?: boolean
    isSelected?: boolean
  } = {},
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { render: () => null } },
      { path: '/shots/:name', name: 'shot', component: { render: () => null } },
    ],
  })
  router.push('/')
  await router.isReady()
  const wrapper = mount(ShotCard, {
    props: {
      shot: buildShot(),
      to: { name: 'shot', params: { name: 'PRJ_0010' } },
      ...props,
    },
    global: { plugins: [router] },
  })
  return { wrapper, router }
}

describe('ShotCard', () => {
  it('links to the shot and shows its name, status and preview', async () => {
    const { wrapper } = await mountCard({ status })

    expect(wrapper.get('a').attributes('href')).toBe('/shots/PRJ_0010')
    expect(wrapper.text()).toContain('PRJ_0010')
    expect(wrapper.text()).toContain('В работе')
    expect(wrapper.get('img').attributes('src')).toBe('http://localhost/media/PRJ_0010_v02.jpg')
  })

  it('shows a placeholder instead of the preview when the shot has none', async () => {
    const { wrapper } = await mountCard({ shot: buildShot({ thumb: null }) })

    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toContain('Нет превью')
  })

  it('shows no status when it is unknown', async () => {
    const { wrapper } = await mountCard({})

    expect(wrapper.text()).not.toContain('В работе')
  })

  describe('selection', () => {
    it('shows no checkbox when the card is not selectable', async () => {
      const { wrapper } = await mountCard()

      expect(wrapper.find('.shot-card__select-zone').exists()).toBe(false)
      expect(wrapper.find('.shot-card__checkbox-wrap').exists()).toBe(false)
    })

    it('reveals the checkbox only while the pointer is in the corner', async () => {
      const { wrapper } = await mountCard({ isSelectable: true })
      const wrap = wrapper.get('.shot-card__checkbox-wrap')

      expect(wrap.classes()).not.toContain('shot-card__checkbox-wrap--visible')

      await wrapper.get('.shot-card__select-zone').trigger('mouseenter')
      expect(wrap.classes()).toContain('shot-card__checkbox-wrap--visible')

      await wrapper.get('.shot-card__select-zone').trigger('mouseleave')
      expect(wrap.classes()).not.toContain('shot-card__checkbox-wrap--visible')
    })

    it('keeps the checkbox visible while the card is ticked', async () => {
      const { wrapper } = await mountCard({ isSelectable: true, isSelected: true })
      const wrap = wrapper.get('.shot-card__checkbox-wrap')

      expect(wrap.classes()).toContain('shot-card__checkbox-wrap--visible')

      await wrapper.get('.shot-card__select-zone').trigger('mouseleave')
      expect(wrap.classes()).toContain('shot-card__checkbox-wrap--visible')
    })

    it('marks a ticked card as selected', async () => {
      const { wrapper } = await mountCard({ isSelectable: true, isSelected: true })

      expect(wrapper.get('a').classes()).toContain('shot-card--selected')
    })

    it('emits toggle-selection once when the checkbox is clicked', async () => {
      const { wrapper } = await mountCard({ isSelectable: true })

      await wrapper.get('.shot-card__select-zone').trigger('mouseenter')
      await wrapper.get('.n-checkbox').trigger('click')

      expect(wrapper.emitted('toggle-selection')).toHaveLength(1)
    })

    it('toggles the selection and does not open the shot when the corner is clicked', async () => {
      const { wrapper, router } = await mountCard({ isSelectable: true })

      await wrapper.get('.shot-card__select-zone').trigger('mouseenter')
      await wrapper.get('.shot-card__select-zone').trigger('click')
      await flushPromises()

      expect(wrapper.emitted('toggle-selection')).toHaveLength(1)
      expect(router.currentRoute.value.path).toBe('/')
    })

    it('does not open the shot when the checkbox is clicked', async () => {
      const { wrapper, router } = await mountCard({ isSelectable: true })

      await wrapper.get('.shot-card__select-zone').trigger('mouseenter')
      await wrapper.get('.n-checkbox').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.path).toBe('/')
    })

    it('still opens the shot when the card itself is clicked', async () => {
      const { wrapper, router } = await mountCard({ isSelectable: true })

      await wrapper.get('a').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.path).toBe('/shots/PRJ_0010')
    })
  })
})
