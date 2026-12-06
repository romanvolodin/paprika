<script setup lang="ts">
import { computed } from 'vue'
import { NButton, NIcon, NProgress, NSelect } from 'naive-ui'
import { CheckmarkCircleOutline, CloseOutline } from '@vicons/ionicons5'
import { useVersionBatchUploadStore } from '@/stores/versionBatchUpload'
import { formatFileSize } from '@/utils/format'
import type { BatchUploadRow } from '@/stores/versionBatchUpload'

const store = useVersionBatchUploadStore()

const shotOptions = computed(() =>
  store.shots.map((shot) => ({ label: shot.name, value: shot.id })),
)

function shotName(shotId: number | null): string {
  return store.shots.find((shot) => shot.id === shotId)?.name ?? ''
}

// A row is worth cancelling only once it has somewhere to go and hasn't
// finished; otherwise the only useful action is to remove it.
function canCancel(row: BatchUploadRow): boolean {
  return (
    row.shotId !== null && row.status !== 'done' && row.status !== 'cancelled'
  )
}

function isUploadingRow(row: BatchUploadRow): boolean {
  return row.status === 'uploading' || row.status === 'processing'
}
</script>

<template>
  <ul class="batch-list" data-test="batch-list">
    <li
      v-for="row in store.rows"
      :key="row.id"
      class="batch-list__row"
      data-test="batch-row"
    >
      <div class="batch-list__file">
        <span class="batch-list__name mono">{{ row.file.name }}</span>
        <span class="batch-list__size">{{ formatFileSize(row.size) }}</span>
      </div>

      <div class="batch-list__shot">
        <template v-if="row.shotId !== null">
          <n-icon class="batch-list__check" :component="CheckmarkCircleOutline" />
          <span v-if="row.auto" class="batch-list__found" data-test="found">
            кадр найден
          </span>
          <span class="batch-list__shot-name">{{ shotName(row.shotId) }}</span>
        </template>
        <n-select
          v-else
          class="batch-list__select"
          size="small"
          filterable
          placeholder="Выберите кадр"
          :options="shotOptions"
          :disabled="store.isUploading"
          :value="row.shotId"
          data-test="shot-select"
          @update:value="(value: number | null) => store.setShot(row.id, value)"
        />
      </div>

      <div class="batch-list__status">
        <n-progress
          v-if="isUploadingRow(row)"
          type="line"
          :percentage="row.progress"
          :height="10"
        />
        <span v-else-if="row.status === 'done'" class="batch-list__done" data-test="done">
          Загружено
        </span>
        <span
          v-else-if="row.status === 'error'"
          class="batch-list__error"
          role="alert"
          data-test="error"
        >
          {{ row.error }}
        </span>
        <span v-else-if="row.status === 'cancelled'" class="batch-list__muted">
          Отменено
        </span>
      </div>

      <div class="batch-list__actions">
        <n-button
          v-if="canCancel(row)"
          quaternary
          size="small"
          data-test="cancel-row"
          @click="store.cancelRow(row.id)"
        >
          Отменить
        </n-button>
        <n-button
          v-else
          quaternary
          circle
          size="small"
          :disabled="store.isUploading"
          aria-label="Убрать файл"
          data-test="remove-row"
          @click="store.removeRow(row.id)"
        >
          <template #icon><n-icon :component="CloseOutline" /></template>
        </n-button>
      </div>
    </li>
  </ul>
</template>

<style scoped>
.batch-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.batch-list__row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1.4fr) minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
}

.batch-list__file {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.batch-list__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.batch-list__size,
.batch-list__muted {
  color: var(--color-text-secondary);
  font-size: var(--text-sm, 13px);
}

.batch-list__shot {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.batch-list__check {
  color: var(--color-success, #18a058);
  font-size: 18px;
}

.batch-list__found {
  color: var(--color-success, #18a058);
  font-size: var(--text-sm, 13px);
}

.batch-list__shot-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.batch-list__select {
  width: 100%;
}

.batch-list__status {
  min-width: 0;
}

.batch-list__done {
  color: var(--color-success, #18a058);
  font-size: var(--text-sm, 13px);
}

.batch-list__error {
  color: var(--color-error, #d03050);
  font-size: var(--text-sm, 13px);
}

.batch-list__actions {
  display: flex;
  justify-content: flex-end;
}

/* On a narrow screen the columns stack. */
@media (max-width: 900px) {
  .batch-list__row {
    grid-template-columns: minmax(0, 1fr);
  }

  .batch-list__actions {
    justify-content: flex-start;
  }
}
</style>
