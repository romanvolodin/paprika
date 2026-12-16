<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import {
  NButton,
  NForm,
  NFormItem,
  NIcon,
  NInput,
  NInputNumber,
  NModal,
  NSelect,
  NSpin,
  useDialog,
  useMessage,
  type SelectOption,
} from 'naive-ui'
import { AddOutline, CloseOutline } from '@vicons/ionicons5'
import * as tasksApi from '@/api/tasks'
import { useRemoteSearchOptions } from '@/composables/useRemoteSearchOptions'
import { useShotTasksBulkStore } from '@/stores/shotTasksBulk'
import { describeShotTaskError } from '@/utils/apiError'
import type { ProjectMemberOut, ShotTaskBulkCreateOut, TaskOut } from '@/types/api'

const props = defineProps<{
  show: boolean
  shotIds: number[]
  shotNames: Record<number, string>
  projectId: number
  companyId: number
  members: ProjectMemberOut[]
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  submitted: [result: ShotTaskBulkCreateOut]
}>()

const store = useShotTasksBulkStore()
const message = useMessage()
const dialog = useDialog()

const {
  types,
  statuses,
  isSubmitting,
  existingTaskIds,
  newTasks,
  statusId,
  assigneeId,
  estimatedHours,
  canSubmit,
} = storeToRefs(store)

const {
  options: searchOptions,
  loading: isSearching,
  search: searchTasks,
  loadInitial: loadInitialTasks,
} = useRemoteSearchOptions(
  (query: string) =>
    tasksApi
      .listTasks(props.projectId, { search: query || undefined, page_size: 20 })
      .then((result) => result.items),
  (task: TaskOut) => ({ value: task.id, label: `${task.code} ${task.name}` }),
)

// Подписи выбранных задач запоминаем, иначе при новом поиске (remote)
// они пропали бы из поля, и вместо названия остался бы только id.
const selectedLabels = ref(new Map<number, string>())
watch(
  searchOptions,
  (options) => {
    for (const option of options) {
      selectedLabels.value.set(Number(option.value), String(option.label))
    }
  },
  { deep: true },
)

const taskOptions = computed<SelectOption[]>(() => {
  const byId = new Map<number, SelectOption>()
  for (const id of existingTaskIds.value) {
    const label = selectedLabels.value.get(id)
    if (label) byId.set(id, { value: id, label })
  }
  for (const option of searchOptions.value) {
    byId.set(Number(option.value), option)
  }
  return [...byId.values()]
})

const typeOptions = computed(() =>
  types.value.map((type) => ({ label: `${type.name} (${type.abbreviation})`, value: type.id })),
)

// Статусы основного процесса сначала (по порядку), побочные — после.
const statusOptions = computed(() =>
  [...statuses.value]
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
    .map((status) => ({ label: status.name, value: status.id })),
)

const assigneeOptions = computed(() =>
  props.members.map((member) => ({
    label: `${member.first_name} ${member.last_name}`.trim(),
    value: member.user_id,
  })),
)

watch(
  () => props.show,
  async (visible) => {
    if (!visible) return
    searchOptions.value = []
    selectedLabels.value = new Map()
    try {
      await store.open(props.companyId)
    } catch {
      message.error('Не удалось загрузить типы и статусы задач.')
    }
  },
  { immediate: true },
)

function close() {
  emit('update:show', false)
}

function summaryText(result: ShotTaskBulkCreateOut): string {
  const parts = [`Добавлено задач: ${result.shot_tasks_created}`]
  if (result.tasks_created > 0) parts.push(`создано новых: ${result.tasks_created}`)
  if (result.skipped.length > 0) parts.push(`пропущено: ${result.skipped.length}`)
  return parts.join(', ') + '.'
}

function skippedLines(result: ShotTaskBulkCreateOut): string {
  return result.skipped
    .map((item) => {
      const shot = props.shotNames[item.shot_id] ?? `#${item.shot_id}`
      return `${item.task_code} ${item.task_name} — кадр ${shot}`
    })
    .join('\n')
}

async function handleSubmit() {
  if (!canSubmit.value) return
  try {
    const result = await store.submit(props.projectId, props.shotIds)
    emit('submitted', result)
    close()
    message.success(summaryText(result))
    if (result.skipped.length > 0) {
      dialog.warning({
        title: 'Часть задач пропущена',
        content: `Эти задачи уже стоят на кадрах, поэтому повторно добавлены не были:\n${skippedLines(result)}`,
        positiveText: 'Понятно',
      })
    }
  } catch (error) {
    message.error(describeShotTaskError(error, 'Не удалось добавить задачи.'))
  }
}
</script>

<template>
  <n-modal
    :show="show"
    preset="card"
    title="Добавить задачи на кадры"
    style="max-width: 620px"
    :mask-closable="!isSubmitting"
    @update:show="(value: boolean) => emit('update:show', value)"
  >
    <n-spin :show="isSubmitting">
      <p class="bulk-tasks__hint">Выбрано кадров: {{ shotIds.length }}</p>

      <n-form label-placement="top" @submit.prevent="handleSubmit">
        <n-form-item label="Существующие задачи">
          <n-select
            v-model:value="existingTaskIds"
            multiple
            filterable
            remote
            clearable
            placeholder="Код или название"
            :options="taskOptions"
            :loading="isSearching"
            :disabled="isSubmitting"
            @search="searchTasks"
            @focus="loadInitialTasks"
          />
        </n-form-item>

        <n-form-item label="Новые задачи">
          <div class="bulk-tasks__new-list">
            <div v-for="task in newTasks" :key="task.id" class="bulk-tasks__new-row">
              <n-input
                v-model:value="task.name"
                placeholder="Например, Замена неба"
                :disabled="isSubmitting"
              />
              <n-select
                v-model:value="task.type_id"
                placeholder="Тип"
                :options="typeOptions"
                :disabled="isSubmitting"
              />
              <n-button quaternary :disabled="isSubmitting" @click="store.removeNewTask(task.id)">
                <template #icon><n-icon :component="CloseOutline" /></template>
              </n-button>
            </div>
            <n-button quaternary :disabled="isSubmitting" @click="store.addNewTask">
              <template #icon><n-icon :component="AddOutline" /></template>
              Ещё задача
            </n-button>
          </div>
        </n-form-item>

        <n-form-item label="Исполнитель">
          <n-select
            v-model:value="assigneeId"
            clearable
            placeholder="Не назначен"
            :options="assigneeOptions"
            :disabled="isSubmitting"
          />
        </n-form-item>

        <n-form-item label="Статус задачи">
          <n-select
            v-model:value="statusId"
            placeholder="По умолчанию"
            :options="statusOptions"
            :disabled="isSubmitting"
          />
        </n-form-item>

        <n-form-item label="Плановые часы">
          <n-input-number
            v-model:value="estimatedHours"
            :min="0"
            :precision="2"
            clearable
            :disabled="isSubmitting"
          />
        </n-form-item>
      </n-form>
    </n-spin>

    <template #footer>
      <div class="bulk-tasks__actions">
        <n-button :disabled="isSubmitting" @click="close">Отмена</n-button>
        <n-button
          type="primary"
          :disabled="!canSubmit"
          :loading="isSubmitting"
          @click="handleSubmit"
        >
          Добавить
        </n-button>
      </div>
    </template>
  </n-modal>
</template>

<style scoped>
.bulk-tasks__hint {
  margin: 0 0 var(--space-3);
  color: var(--color-text-secondary);
  font-size: 0.875rem;
}

.bulk-tasks__new-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: 100%;
}

.bulk-tasks__new-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.bulk-tasks__new-row > :first-child {
  flex: 1;
}

.bulk-tasks__new-row > :nth-child(2) {
  flex: 0 0 160px;
}

.bulk-tasks__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
</style>
