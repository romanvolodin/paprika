<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NButton, NIcon, NSpin, useMessage } from 'naive-ui'
import { CloudUploadOutline } from '@vicons/ionicons5'
import { storeToRefs } from 'pinia'
import VersionBatchUploadList from '@/components/versions/VersionBatchUploadList.vue'
import { useProjectPermissions } from '@/composables/useProjectPermissions'
import { PERMISSION } from '@/constants/permissions'
import { useCurrentCompanyStore } from '@/stores/currentCompany'
import { useVersionBatchUploadStore } from '@/stores/versionBatchUpload'

const props = defineProps<{ companySlug: string; projectCode: string }>()

const message = useMessage()
const currentCompany = useCurrentCompanyStore()
const store = useVersionBatchUploadStore()
const { project } = storeToRefs(store)
const { can } = useProjectPermissions(project)
const canUpload = computed(() => can(PERMISSION.versionUpload))

const fileInput = ref<HTMLInputElement | null>(null)

// The URL decides which company and project the page is for - same rule
// as on the shot list and the shot import.
watch(
  () => [props.companySlug, props.projectCode] as const,
  ([companySlug, projectCode]) => {
    const company = currentCompany.companies.find(
      (candidate) => candidate.slug === companySlug,
    )
    if (!company) {
      store.state = 'not-found'
      return
    }
    if (currentCompany.currentCompanyId !== company.id) {
      currentCompany.selectCompany(company.id)
    }
    store.open(company, projectCode)
  },
  { immediate: true },
)

function pickFiles() {
  fileInput.value?.click()
}

function handleFiles(files: readonly File[]) {
  if (files.length === 0) return
  const { added, rejected } = store.addFiles(files)
  if (rejected > 0) {
    message.warning(`Пропущено файлов с неподдерживаемым форматом: ${rejected}.`)
  }
  if (added === 0 && rejected === 0) {
    message.info('Файлы не выбраны.')
  }
}

function handleFileInput(event: Event) {
  const input = event.target as HTMLInputElement
  handleFiles(Array.from(input.files ?? []))
  input.value = ''
}

function handleDrop(event: DragEvent) {
  handleFiles(Array.from(event.dataTransfer?.files ?? []))
}

async function handleSubmit() {
  await store.startUpload()
  const done = store.rows.filter((row) => row.status === 'done').length
  const failed = store.rows.filter((row) => row.status === 'error').length
  if (done > 0 && failed === 0) {
    message.success(`Загружено версий: ${done}.`)
  } else if (done > 0) {
    message.warning(`Загружено: ${done}, с ошибкой: ${failed}.`)
  } else if (failed > 0) {
    message.error('Не удалось загрузить версии.')
  }
}
</script>

<template>
  <div class="batch-upload">
    <p v-if="store.state === 'not-found'" class="batch-upload__message">
      Проект не найден или у вас нет к нему доступа.
    </p>

    <p v-else-if="store.state === 'error'" class="batch-upload__message">
      Не удалось загрузить проект. Попробуйте обновить страницу.
    </p>

    <n-spin v-else-if="store.state === 'loading'" class="batch-upload__spin" />

    <template v-else-if="store.project">
      <div class="batch-upload__heading-row">
        <h1 class="batch-upload__title">Пакетная загрузка версий</h1>
        <span class="mono batch-upload__code">{{ store.project.code }}</span>
      </div>

      <p v-if="!canUpload" class="batch-upload__message">
        Ваша роль в этом проекте не позволяет загружать версии.
      </p>

      <template v-else>
        <div class="batch-upload__drop" @dragover.prevent @drop.prevent="handleDrop">
          <n-icon :component="CloudUploadOutline" size="28" />
          <p>
            Перетащите файлы сюда или выберите их. Поддерживаются mp4 (h264), jpg и png.
          </p>
          <n-button type="primary" :disabled="store.isUploading" @click="pickFiles">
            Выбрать файлы
          </n-button>
          <input
            ref="fileInput"
            class="batch-upload__input"
            type="file"
            multiple
            accept=".mp4,.jpg,.jpeg,.png,video/mp4,image/jpeg,image/png"
            data-test="file-input"
            @change="handleFileInput"
          />
        </div>

        <version-batch-upload-list v-if="store.hasRows" />

        <div v-if="store.hasRows" class="batch-upload__footer">
          <n-button
            type="primary"
            :loading="store.isUploading"
            :disabled="!store.canUpload"
            data-test="submit"
            @click="handleSubmit"
          >
            Отправить
          </n-button>
          <n-button
            :disabled="!store.isUploading && store.uploadableRows.length === 0"
            data-test="cancel-all"
            @click="store.cancelAll()"
          >
            Отменить все
          </n-button>
          <n-button :disabled="store.isUploading" data-test="clear" @click="store.clearRows()">
            Очистить список
          </n-button>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.batch-upload {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.batch-upload__message {
  color: var(--color-text-secondary);
}

.batch-upload__spin {
  align-self: flex-start;
}

.batch-upload__heading-row {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
}

.batch-upload__title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 600;
}

.batch-upload__code {
  color: var(--color-text-secondary);
  font-size: var(--text-sm, 13px);
}

.batch-upload__drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  max-width: 640px;
  padding: var(--space-5);
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
  text-align: center;
}

.batch-upload__drop p {
  margin: 0;
}

.batch-upload__input {
  display: none;
}

.batch-upload__footer {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
