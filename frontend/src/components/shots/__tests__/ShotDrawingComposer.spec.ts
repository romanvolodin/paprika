import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, type PropType } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { NMessageProvider } from 'naive-ui'
import ShotDrawingComposer from '@/components/shots/ShotDrawingComposer.vue'
import { useChatStore } from '@/stores/chat'
import * as chatApi from '@/api/chat'
import type { AttachmentOut } from '@/types/api'

vi.mock('@/api/chat')

function buildAttachment(overrides: Partial<AttachmentOut> = {}): AttachmentOut {
  return {
    id: 7,
    url: '/media/note.png',
    filename: 'note.png',
    size: 100,
    content_type: 'image/png',
    ...overrides,
  }
}

// The composer needs naive-ui's message provider for its notices.
const Host = defineComponent({
  props: {
    shotId: { type: Number, required: true },
    versionId: { type: Number, required: true },
    capture: { type: Function as PropType<() => Promise<File | null>>, required: true },
  },
  emits: ['close'],
  setup(props, { emit }) {
    return () =>
      h(NMessageProvider, null, {
        default: () =>
          h(ShotDrawingComposer, {
            shotId: props.shotId,
            versionId: props.versionId,
            capture: props.capture,
            onClose: () => emit('close'),
          }),
      })
  },
})

function mountComposer(capture: () => Promise<File | null>) {
  return mount(Host, { props: { shotId: 10, versionId: 3, capture } })
}

async function clickButton(wrapper: VueWrapper, label: string) {
  const button = wrapper.findAll('button').find((item) => item.text() === label)
  if (!button) throw new Error(`Кнопка «${label}» не найдена`)
  await button.trigger('click')
  await flushPromises()
}

describe('ShotDrawingComposer', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('uploads the drawn frame and sends it linked to the version', async () => {
    const file = new File(['x'], 'note.png', { type: 'image/png' })
    const capture = vi.fn().mockResolvedValue(file)
    vi.mocked(chatApi.uploadChatAttachment).mockResolvedValue(buildAttachment())
    const send = vi.spyOn(useChatStore(), 'send').mockResolvedValue(undefined)
    const wrapper = mountComposer(capture)

    await wrapper.find('textarea').setValue('Комментарий')
    await clickButton(wrapper, 'Отправить')

    expect(chatApi.uploadChatAttachment).toHaveBeenCalledWith(10, file)
    expect(send).toHaveBeenCalledWith('Комментарий', { attachmentIds: [7], versionIds: [3] })
    expect(wrapper.emitted('close')).toBeTruthy()
  })

  it('sends the frame with an empty comment too', async () => {
    const capture = vi.fn().mockResolvedValue(new File(['x'], 'note.png', { type: 'image/png' }))
    vi.mocked(chatApi.uploadChatAttachment).mockResolvedValue(buildAttachment())
    const send = vi.spyOn(useChatStore(), 'send').mockResolvedValue(undefined)
    const wrapper = mountComposer(capture)

    await clickButton(wrapper, 'Отправить')

    expect(send).toHaveBeenCalledWith('', { attachmentIds: [7], versionIds: [3] })
  })

  it('says nothing and sends nothing when the frame cannot be captured', async () => {
    const capture = vi.fn().mockResolvedValue(null)
    const send = vi.spyOn(useChatStore(), 'send').mockResolvedValue(undefined)
    const wrapper = mountComposer(capture)

    await clickButton(wrapper, 'Отправить')

    expect(chatApi.uploadChatAttachment).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    expect(wrapper.emitted('close')).toBeFalsy()
  })

  it('keeps the composer open when the upload fails', async () => {
    const capture = vi.fn().mockResolvedValue(new File(['x'], 'note.png', { type: 'image/png' }))
    vi.mocked(chatApi.uploadChatAttachment).mockRejectedValue(new Error('boom'))
    const send = vi.spyOn(useChatStore(), 'send').mockResolvedValue(undefined)
    const wrapper = mountComposer(capture)

    await clickButton(wrapper, 'Отправить')

    expect(send).not.toHaveBeenCalled()
    expect(wrapper.emitted('close')).toBeFalsy()
  })

  it('closes without sending when cancelled', async () => {
    const capture = vi.fn()
    const wrapper = mountComposer(capture)

    await clickButton(wrapper, 'Отмена')

    expect(capture).not.toHaveBeenCalled()
    expect(wrapper.emitted('close')).toBeTruthy()
  })
})
