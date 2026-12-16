import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import * as tasksApi from '@/api/tasks'
import type {
  ShotTaskBulkCreateIn,
  ShotTaskBulkCreateOut,
  TaskStatusOut,
  TaskTypeOut,
} from '@/types/api'

export interface NewTaskDraft {
  id: number
  name: string
  type_id: number | null
}

/**
 * Состояние окна «Добавить задачи» на странице кадров: выбранные
 * существующие задачи, черновики новых задач и общие поля (исполнитель,
 * статус, плановые часы), которые применяются ко всем постановкам.
 */
export const useShotTasksBulkStore = defineStore('shotTasksBulk', () => {
  const types = ref<TaskTypeOut[]>([])
  const statuses = ref<TaskStatusOut[]>([])
  const isLoadingOptions = ref(false)
  const isSubmitting = ref(false)

  const existingTaskIds = ref<number[]>([])
  const newTasks = ref<NewTaskDraft[]>([])
  const statusId = ref<number | null>(null)
  const assigneeId = ref<number | null>(null)
  const estimatedHours = ref<number | null>(null)

  // Типы и статусы принадлежат компании: перезагружаем их, только если
  // компания сменилась.
  let loadedCompanyId: number | null = null
  let nextDraftId = 1

  function defaultStatusId(): number | null {
    return statuses.value.find((status) => status.is_default)?.id ?? null
  }

  function reset() {
    existingTaskIds.value = []
    newTasks.value = []
    nextDraftId = 1
    statusId.value = defaultStatusId()
    assigneeId.value = null
    estimatedHours.value = null
  }

  async function loadOptions(companyId: number) {
    isLoadingOptions.value = true
    try {
      const [typeList, statusList] = await Promise.all([
        tasksApi.listTaskTypes(companyId),
        tasksApi.listTaskStatuses(companyId),
      ])
      types.value = typeList.items
      statuses.value = statusList.items
      loadedCompanyId = companyId
    } finally {
      isLoadingOptions.value = false
    }
  }

  async function open(companyId: number) {
    if (loadedCompanyId !== companyId) {
      await loadOptions(companyId)
    }
    reset()
  }

  function addNewTask() {
    newTasks.value = [...newTasks.value, { id: nextDraftId++, name: '', type_id: null }]
  }

  function removeNewTask(id: number) {
    newTasks.value = newTasks.value.filter((task) => task.id !== id)
  }

  // Незаполненная новая задача блокирует отправку, чтобы пустая строка
  // не превратилась в задачу без имени или типа.
  const hasIncompleteNewTask = computed(() =>
    newTasks.value.some((task) => task.name.trim() === '' || task.type_id === null),
  )

  const canSubmit = computed(
    () =>
      !hasIncompleteNewTask.value &&
      (existingTaskIds.value.length > 0 || newTasks.value.length > 0),
  )

  async function submit(
    projectId: number,
    shotIds: number[],
  ): Promise<ShotTaskBulkCreateOut> {
    const input: ShotTaskBulkCreateIn = {
      shot_ids: [...shotIds],
      tasks: [
        ...existingTaskIds.value.map((task_id) => ({ task_id })),
        ...newTasks.value.map((task) => ({ name: task.name.trim(), type_id: task.type_id })),
      ],
      status_id: statusId.value,
      assignee_id: assigneeId.value,
      estimated_hours: estimatedHours.value,
    }
    isSubmitting.value = true
    try {
      return await tasksApi.bulkCreateShotTasks(projectId, input)
    } finally {
      isSubmitting.value = false
    }
  }

  return {
    types,
    statuses,
    isLoadingOptions,
    isSubmitting,
    existingTaskIds,
    newTasks,
    statusId,
    assigneeId,
    estimatedHours,
    hasIncompleteNewTask,
    canSubmit,
    open,
    addNewTask,
    removeNewTask,
    submit,
    reset,
  }
})
