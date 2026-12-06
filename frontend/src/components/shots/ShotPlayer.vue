<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { NButton, NIcon } from 'naive-ui'
import { PencilOutline } from '@vicons/ionicons5'
import type { ShotReviewState } from '@/stores/shotReview'
import type { VersionOut } from '@/types/api'

const props = withDefaults(
  defineProps<{
    state: ShotReviewState
    version: VersionOut | null
    // The version name asked for in the address, to name it in the
    // "not found" note.
    requestedName: string | null
    // Drawing mode is owned by the parent (the composer lives under the
    // player), the player only renders and captures the picture.
    drawing?: boolean
    canDraw?: boolean
  }>(),
  { drawing: false, canDraw: false },
)

const emit = defineEmits<{ (event: 'update:drawing', value: boolean): void }>()

const mediaUrl = computed(() => props.version?.converted ?? props.version?.source ?? '')

const note = computed(() => {
  switch (props.state) {
    case 'loading':
      return 'Загрузка…'
    case 'empty':
      return 'В кадре пока нет версий.'
    case 'not-found':
      return `Версия ${props.requestedName ?? ''} не найдена.`
    case 'error':
      return 'Не удалось загрузить версии.'
    default:
      return null
  }
})

const canShowPencil = computed(
  () => props.canDraw && props.state === 'ready' && props.version !== null,
)

// The frame keeps the version's aspect ratio, so the drawing canvas lies
// exactly over the picture (and not over the letterboxing).
const stageStyle = computed(() => {
  const width = props.version?.width ?? 0
  const height = props.version?.height ?? 0
  return width > 0 && height > 0 ? { aspectRatio: `${width} / ${height}` } : {}
})

// --- Drawing ---------------------------------------------------------------

// A single pen: red, with a width relative to the frame, so a line looks
// the same on a 720p and a 4K version.
const PEN_COLOR = '#ff3b30'
const mediaEl = ref<HTMLVideoElement | HTMLImageElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
let stroking = false
let lastPoint: { x: number; y: number } | null = null

function frameSize(): { width: number; height: number } {
  const el = mediaEl.value
  if (el instanceof HTMLVideoElement && el.videoWidth > 0) {
    return { width: el.videoWidth, height: el.videoHeight }
  }
  if (el instanceof HTMLImageElement && el.naturalWidth > 0) {
    return { width: el.naturalWidth, height: el.naturalHeight }
  }
  return { width: props.version?.width ?? 0, height: props.version?.height ?? 0 }
}

function penWidth(width: number): number {
  return Math.max(2, Math.round(width / 400))
}

function toFramePoint(event: PointerEvent): { x: number; y: number } | null {
  const canvas = canvasEl.value
  if (!canvas) return null
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return null
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  }
}

function startStroke(event: PointerEvent) {
  const canvas = canvasEl.value
  const point = toFramePoint(event)
  if (!canvas || !point) return
  canvas.setPointerCapture?.(event.pointerId)
  stroking = true
  lastPoint = point
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  // A tap leaves a dot, not nothing.
  const radius = penWidth(canvas.width) / 2
  ctx.beginPath()
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
  ctx.fillStyle = PEN_COLOR
  ctx.fill()
}

function moveStroke(event: PointerEvent) {
  if (!stroking) return
  const canvas = canvasEl.value
  const point = toFramePoint(event)
  if (!canvas || !point || !lastPoint) return
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.beginPath()
    ctx.moveTo(lastPoint.x, lastPoint.y)
    ctx.lineTo(point.x, point.y)
    ctx.strokeStyle = PEN_COLOR
    ctx.lineWidth = penWidth(canvas.width)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.stroke()
  }
  lastPoint = point
}

function endStroke(event: PointerEvent) {
  canvasEl.value?.releasePointerCapture?.(event.pointerId)
  stroking = false
  lastPoint = null
}

function clearStrokes() {
  const canvas = canvasEl.value
  const ctx = canvas?.getContext('2d')
  if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
}

// The canvas is created by `v-if` when drawing turns on; give it the
// frame's own resolution once it exists.
watch(
  () => props.drawing,
  async (drawing) => {
    if (!drawing) return
    await nextTick()
    const canvas = canvasEl.value
    if (!canvas) return
    const size = frameSize()
    canvas.width = size.width || 1
    canvas.height = size.height || 1
  },
)

function startDrawing() {
  // Freeze the picture: the captured frame must be what is on screen now.
  if (mediaEl.value instanceof HTMLVideoElement) mediaEl.value.pause()
  emit('update:drawing', true)
}

/**
 * The frame with the strokes on top, as a JPEG ready to be uploaded.
 * Returns null when the frame can't be captured (not loaded yet, or a
 * cross-origin file the canvas refuses to read).
 */
async function captureImage(): Promise<File | null> {
  const version = props.version
  const media = mediaEl.value
  const size = frameSize()
  if (!version || !media || !size.width || !size.height) return null

  const output = document.createElement('canvas')
  output.width = size.width
  output.height = size.height
  const ctx = output.getContext('2d')
  if (!ctx) return null

  try {
    ctx.drawImage(media, 0, 0, size.width, size.height)
    if (canvasEl.value) ctx.drawImage(canvasEl.value, 0, 0, size.width, size.height)
  } catch {
    return null
  }

  if (typeof output.toBlob !== 'function') return null
  // JPEG keeps the annotated frame small enough for the chat.
  const blob = await new Promise<Blob | null>((resolve) =>
    output.toBlob((result) => resolve(result), 'image/jpeg', 0.85),
  )
  if (!blob) return null
  return new File([blob], `${version.name}_note.jpg`, { type: 'image/jpeg' })
}

defineExpose({ captureImage })
</script>

<template>
  <div class="shot-player">
    <p v-if="note" class="shot-player__note">{{ note }}</p>

    <div v-else-if="version" class="shot-player__stage" :style="stageStyle">
      <!-- Browsers only allow autoplay without sound, hence `muted`. The
           key makes a new element (and a new autoplay) per version. -->
      <video
        v-if="version.type === 'video'"
        :key="`video-${version.id}`"
        ref="mediaEl"
        class="shot-player__media"
        :src="mediaUrl"
        :poster="version.thumb ?? undefined"
        crossorigin="anonymous"
        :controls="!drawing"
        autoplay
        muted
        loop
        playsinline
      />

      <img
        v-else
        :key="`image-${version.id}`"
        ref="mediaEl"
        class="shot-player__media"
        :src="mediaUrl"
        :alt="version.name"
        crossorigin="anonymous"
      />

      <canvas
        v-if="drawing"
        ref="canvasEl"
        class="shot-player__canvas"
        @pointerdown="startStroke"
        @pointermove="moveStroke"
        @pointerup="endStroke"
        @pointercancel="endStroke"
        @pointerleave="endStroke"
      />

      <n-button
        v-if="canShowPencil && !drawing"
        class="shot-player__pencil"
        quaternary
        circle
        size="small"
        aria-label="Рисовать по кадру"
        @click="startDrawing"
      >
        <template #icon><n-icon :component="PencilOutline" /></template>
      </n-button>

      <n-button v-if="drawing" class="shot-player__clear" size="tiny" @click="clearStrokes">
        Очистить
      </n-button>
    </div>
  </div>
</template>

<style scoped>
.shot-player {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-height: 0;
  border-radius: var(--radius-sm);
  background: #000;
}

.shot-player__note {
  margin: 0;
  color: var(--color-text-secondary);
}

.shot-player__stage {
  position: relative;
  max-width: 100%;
  max-height: 100%;
}

.shot-player__media {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.shot-player__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
}

.shot-player__pencil,
.shot-player__clear {
  position: absolute;
  top: var(--space-2);
  z-index: 1;
}

.shot-player__pencil {
  right: var(--space-2);
}

.shot-player__clear {
  left: var(--space-2);
}
</style>
