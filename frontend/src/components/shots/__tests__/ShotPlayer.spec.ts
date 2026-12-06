import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ShotPlayer from '@/components/shots/ShotPlayer.vue'
import type { VersionOut } from '@/types/api'

function buildVersion(overrides: Partial<VersionOut> = {}): VersionOut {
  return {
    id: 1,
    project_id: 1,
    shot_id: 5,
    name: 'PRJ_0010_v01',
    type: 'video',
    source: '/media/source.mp4',
    converted: null,
    thumb: '/media/thumb.jpg',
    width: 1920,
    height: 1080,
    duration: 96,
    fps: 24,
    codec: 'h264',
    file_size: 1000,
    created_by: null,
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function mountPlayer(props: Partial<InstanceType<typeof ShotPlayer>['$props']> = {}) {
  return mount(ShotPlayer, {
    props: { state: 'ready', version: buildVersion(), requestedName: null, ...props },
  })
}

// jsdom has no canvas, so the drawing tests hand the component a stub
// context to check what it draws.
function mockCanvasContext() {
  const ctx = {
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  )
  // jsdom's toBlob never calls back; hand the exporter an empty result.
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(null))
  return ctx
}

describe('ShotPlayer', () => {
  it('plays a video muted, in a loop, with the browser controls and the thumbnail as poster', () => {
    const video = mountPlayer().find('video')

    expect(video.exists()).toBe(true)
    expect(video.attributes('src')).toBe('/media/source.mp4')
    expect(video.attributes('poster')).toBe('/media/thumb.jpg')
    expect(video.attributes('autoplay')).toBeDefined()
    expect(video.attributes('controls')).toBeDefined()
    expect(video.attributes('loop')).toBeDefined()
    expect((video.element as HTMLVideoElement).muted).toBe(true)
  })

  it('prefers the converted file over the source', () => {
    const video = mountPlayer({
      version: buildVersion({ converted: '/media/converted.mp4' }),
    }).find('video')

    expect(video.attributes('src')).toBe('/media/converted.mp4')
  })

  it('shows an image version as a picture', () => {
    const wrapper = mountPlayer({
      version: buildVersion({ type: 'image', source: '/media/frame.png', thumb: null }),
    })

    expect(wrapper.find('video').exists()).toBe(false)
    expect(wrapper.find('img').attributes('src')).toBe('/media/frame.png')
  })

  it('starts a new video element when the version changes', async () => {
    const wrapper = mountPlayer()
    const first = wrapper.find('video').element

    await wrapper.setProps({ version: buildVersion({ id: 2, source: '/media/other.mp4' }) })

    expect(wrapper.find('video').element).not.toBe(first)
  })

  it.each([
    ['loading', 'Загрузка…'],
    ['empty', 'В кадре пока нет версий.'],
    ['error', 'Не удалось загрузить версии.'],
  ] as const)('shows a note in the %s state', (state, text) => {
    const wrapper = mountPlayer({ state, version: null })

    expect(wrapper.text()).toBe(text)
    expect(wrapper.find('video').exists()).toBe(false)
  })

  it('names the version that was not found', () => {
    const wrapper = mountPlayer({
      state: 'not-found',
      version: null,
      requestedName: 'PRJ_0010_v99',
    })

    expect(wrapper.text()).toBe('Версия PRJ_0010_v99 не найдена.')
  })

  afterEach(() => vi.restoreAllMocks())

  it('offers the pencil over the version when the viewer may draw', () => {
    expect(mountPlayer({ canDraw: true }).find('.shot-player__pencil').exists()).toBe(true)
  })

  it('hides the pencil without the drawing permission or a version', () => {
    expect(mountPlayer({ canDraw: false }).find('.shot-player__pencil').exists()).toBe(false)
    expect(
      mountPlayer({ canDraw: true, state: 'empty', version: null })
        .find('.shot-player__pencil')
        .exists(),
    ).toBe(false)
  })

  it('asks the parent to enter drawing mode when the pencil is clicked', async () => {
    const wrapper = mountPlayer({ canDraw: true })

    await wrapper.find('.shot-player__pencil').trigger('click')

    expect(wrapper.emitted('update:drawing')).toEqual([[true]])
  })

  it('shows the canvas and the clear button in drawing mode instead of the pencil', () => {
    const wrapper = mountPlayer({ canDraw: true, drawing: true })

    expect(wrapper.find('canvas').exists()).toBe(true)
    expect(wrapper.find('.shot-player__clear').exists()).toBe(true)
    expect(wrapper.find('.shot-player__pencil').exists()).toBe(false)
  })

  it('draws a stroke on the canvas as the pointer moves', async () => {
    const ctx = mockCanvasContext()
    const wrapper = mountPlayer({ canDraw: true, drawing: true })
    const canvas = wrapper.find('canvas')
    vi.spyOn(canvas.element, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 100,
      height: 50,
      right: 100,
      bottom: 50,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)

    // vt-dom's trigger cannot set `clientX`, so the events are dispatched by hand.
    canvas.element.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10, clientY: 10 }))
    canvas.element.dispatchEvent(new MouseEvent('pointermove', { clientX: 20, clientY: 20 }))

    expect(ctx.arc).toHaveBeenCalled()
    expect(ctx.lineTo).toHaveBeenCalled()
    expect(ctx.stroke).toHaveBeenCalled()
  })

  it('hides the player controls while drawing so they do not cover the canvas', () => {
    expect(
      mountPlayer({ canDraw: true, drawing: true }).find('video').attributes('controls'),
    ).toBeUndefined()
  })

  it('captures nothing when the frame cannot be exported', async () => {
    mockCanvasContext()
    const wrapper = mountPlayer()
    const capture = (wrapper.vm as unknown as { captureImage: () => Promise<File | null> })
      .captureImage

    await expect(capture()).resolves.toBeNull()
  })

  it('captures the frame as a jpg named after the version', async () => {
    mockCanvasContext()
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((callback) =>
      callback(new Blob(['x'], { type: 'image/jpeg' })),
    )
    const wrapper = mountPlayer()
    const capture = (wrapper.vm as unknown as { captureImage: () => Promise<File | null> })
      .captureImage

    const file = await capture()

    expect(file?.name).toBe('PRJ_0010_v01_note.jpg')
    expect(file?.type).toBe('image/jpeg')
  })
})
