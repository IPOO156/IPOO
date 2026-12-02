<script setup lang="ts">
import type { TeacherSuggestionItem } from '@/shared/api/student'
import { MessageSquare } from 'lucide-vue-next'
import { onMounted, ref } from 'vue'
import { getMyImprovementSuggestions } from '@/shared/api/student'
import { formatDateTime } from '@/shared/utils/time'

const items = ref<TeacherSuggestionItem[]>([])
const loading = ref(false)
const failed = ref(false)

async function load() {
  loading.value = true
  failed.value = false
  try {
    items.value = (await getMyImprovementSuggestions()) ?? []
  } catch {
    failed.value = true
    items.value = []
  } finally {
    loading.value = false
  }
}

onMounted(() => void load())
</script>

<template>
  <el-card v-if="loading || failed || items.length" class="section-card" shadow="never">
    <template #header>
      <div class="section-head">
        <span class="section-head__title"><MessageSquare :size="15" /> 教师建议</span>
        <el-button v-if="failed" link type="primary" size="small" @click="load">重试</el-button>
      </div>
    </template>

    <el-skeleton v-if="loading" :rows="3" animated />

    <el-empty v-else-if="!items.length" description="暂无教师建议" :image-size="72" />

    <div v-else class="teacher-suggestions">
      <article v-for="item in items" :key="item.id" class="teacher-suggestions__item">
        <div class="teacher-suggestions__meta">
          <el-tag size="small" effect="plain">{{ item.sourceLabel ?? '教师建议' }}</el-tag>
          <el-tag v-if="item.weaknessType" size="small" type="warning" effect="plain">
            {{ item.weaknessType }}
          </el-tag>
          <el-tag v-if="item.isImplemented === 1" size="small" type="success" effect="plain">
            已落实
          </el-tag>
          <span class="teacher-suggestions__teacher">{{ item.teacherName ?? '教师' }}</span>
          <span v-if="item.createdAt" class="teacher-suggestions__time">
            {{ formatDateTime(item.createdAt) }}
          </span>
        </div>
        <p class="teacher-suggestions__content">{{ item.content }}</p>
        <p v-if="item.weaknessDesc" class="teacher-suggestions__weakness">
          针对短板：{{ item.weaknessDesc }}
        </p>
      </article>
    </div>
  </el-card>
</template>

<style scoped lang="scss">
.section-card {
  border: 1px solid #f1f5f9;
  border-radius: 10px;

  :deep(.el-card__body) {
    padding: 16px 20px;
  }
}

.section-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.section-head__title {
  font-size: 15px;
  font-weight: 600;
  color: #1e293b;
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
}

.teacher-suggestions {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.teacher-suggestions__item {
  padding: 12px;
  border-radius: 8px;
  border: 1px solid #f1f5f9;
  background: #f8fafc;
}

.teacher-suggestions__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 6px;
}

.teacher-suggestions__teacher {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}

.teacher-suggestions__time {
  font-size: 12px;
  color: #94a3b8;
}

.teacher-suggestions__content {
  margin: 0 0 4px;
  font-size: 14px;
  line-height: 1.6;
  color: #334155;
  white-space: pre-wrap;
}

.teacher-suggestions__weakness {
  margin: 0;
  font-size: 12px;
  color: #64748b;
}

html.dark {
  .section-card {
    border-color: #334155;
  }

  .section-head__title {
    color: #f1f5f9;
  }

  .teacher-suggestions__item {
    background: #1e293b;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .teacher-suggestions__teacher {
    color: #f1f5f9;
  }

  .teacher-suggestions__content {
    color: #cbd5e1;
  }

  .teacher-suggestions__weakness {
    color: #94a3b8;
  }
}
</style>
