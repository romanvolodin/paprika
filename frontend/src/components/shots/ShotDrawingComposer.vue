<script setup lang="ts">
import { ref } from 'vue'
import { NButton, NInput, useMessage } from 'naive-ui'
import * as chatApi from '@/api/chat'
import { useChatStore } from '@/stores/chat'
import { describeChatAttachmentError } from '@/utils/apiError'

const props = defineProps<{
  shotId: number
  // The version the drawn frame belongs to; the message links to it so the
  // chat shows which version the comment is about.
  versionId: number
  // Composes the frame and the strokes into a PNG (owned by the player).
  capture: () => Promise<File | null>
}>()

const emit = defineEmits<{ (event: 'close'): void }>()

const chat = useChatStore()
const message = useMessage()

const comment = ref('')
const isSending = ref(false)

async function submit() {
  if (isSending.value) return
  isSending.value = true
  try {
    const file = await props.capture()
    if (!file) {
      message.error('Не удалось сохранить кадр. Попробуйте ещё раз.')
      return
    }

    let attachmentId: number
    try {
      const attachment = await chatApi.uploadChatAttachment(props.shotId, file)
      attachmentId = attachment.id
    } catch (error) {
      message.error(describeChatAttachmentError(error))
      return
    }

    try {
      await chat.send(comment.value.trim(), {
        attachmentIds: [attachmentId],
        versionIds: [props.versionId],
      })
    } catch {
      message.error('Не удалось отправить сообщение.')
      return
    }

    emit('close')
  } finally {
    isSending.value = false
  }
}
</script>

<template>
  <div class="shot-drawing" data-test="drawing-composer">
    <n-input
      v-model:value="comment"
      type="textarea"
      placeholder="Комментарий…"
      :autosize="{ minRows: 1, maxRows: 4 }"
      :disabled="isSending"
    />
    <div class="shot-drawing__actions">
      <n-button size="small" :disabled="isSending" @click="emit('close')">Отмена</n-button>
      <n-button size="small" type="primary" :loading="isSending" @click="submit">
        Отправить
      </n-button>
    </div>
  </div>
</template>

<style scoped>
.shot-drawing {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.shot-drawing__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
</style>
