<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { NCheckbox } from 'naive-ui'
import ShotStatusTag from '@/components/shots/ShotStatusTag.vue'
import type { ShotOut, ShotStatusOut } from '@/types/api'

defineProps<{
  shot: ShotOut
  status?: ShotStatusOut
  to: RouteLocationRaw
  isSelectable?: boolean
  isSelected?: boolean
}>()

const emit = defineEmits<{ 'toggle-selection': [] }>()

// The checkbox only appears while the pointer is in the top-left
// corner, or while the card is ticked.
const isSelectZoneHovered = ref(false)
</script>

<template>
  <RouterLink class="shot-card" :class="{ 'shot-card--selected': isSelected }" :to="to">
    <shot-status-tag class="status" v-if="status" :status="status" />

    <div
      v-if="isSelectable"
      class="shot-card__select-zone"
      @click.stop.prevent="emit('toggle-selection')"
      @mouseenter="isSelectZoneHovered = true"
      @mouseleave="isSelectZoneHovered = false"
    >
      <span
        class="shot-card__checkbox-wrap"
        :class="{ 'shot-card__checkbox-wrap--visible': isSelectZoneHovered || isSelected }"
        @click.stop.prevent
      >
        <n-checkbox
          class="shot-card__checkbox"
          :checked="isSelected"
          aria-label="Выбрать кадр"
          @update:checked="emit('toggle-selection')"
        />
      </span>
    </div>

    <div class="shot-card__preview">
      <img v-if="shot.thumb" :src="shot.thumb" :alt="shot.name" loading="lazy" />
      <span v-else class="shot-card__no-preview">Нет превью</span>
    </div>

    <div class="shot-card__info">
      <div class="shot-card__heading">
        <span class="shot-card__name mono">{{ shot.name }}</span>
      </div>
    </div>
  </RouterLink>
</template>

<style scoped>
.shot-card {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-elevated);
  color: var(--color-text);
  text-decoration: none;
  overflow: hidden;
  transition: var(--transition-theme);
}

.shot-card:hover {
  border-color: var(--color-border-strong);
  background: var(--color-bg-hover);
}

.shot-card--selected {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 1px var(--color-accent);
}

.status {
  position: absolute;
  top: 5px;
  right: 5px;
  background-color: #00000055;
  backdrop-filter: blur(100px);
}

.shot-card__select-zone {
  position: absolute;
  top: 0;
  left: 0;
  width: 33%;
  height: 50%;
  z-index: 1;
  padding: var(--space-1);
}

.shot-card__checkbox-wrap {
  display: inline-flex;
  visibility: hidden;
  pointer-events: none;
}

.shot-card__checkbox-wrap--visible {
  visibility: visible;
  pointer-events: auto;
}

.shot-card__preview {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 16 / 9;
  background: var(--color-border);
}

.shot-card__preview img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.shot-card__no-preview {
  color: var(--color-text-tertiary);
  font-size: var(--text-sm, 13px);
}

.shot-card__info {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-1);
  padding-left: var(--space-2);
}

.shot-card__heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.shot-card__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
