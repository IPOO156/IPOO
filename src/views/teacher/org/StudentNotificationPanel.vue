<script setup lang="ts">
/**
 * StudentNotificationPanel - 班级批量通知（教师端「通知公告 → 学生通知」页签）
 *
 * 数据来源：
 *   GET  /teacher/students/notification-classes  授权范围内的班级（含人数）
 *   POST /teacher/students/notifications/batch   按班级批量发送站内通知
 * 后端按 role_scopes 限定班级范围，单次上限 300 人；发送前二次确认展示收件人数。
 */
import type {
  TeacherNotificationClassItem,
  TeacherNotificationRecordItem,
} from '@/shared/types/teacher'
import { ElMessage, ElMessageBox } from 'element-plus'
import { RefreshCw, Send, Users } from 'lucide-vue-next'
import { computed, onMounted, reactive, ref } from 'vue'

import {
  listTeacherNotificationClasses,
  listTeacherNotificationRecords,
  sendTeacherBatchNotification,
} from '@/shared/api/teacher-student-profile'

/** 与后端 TeacherStudentService.MAX_BATCH_RECIPIENTS 保持一致 */
const MAX_BATCH_RECIPIENTS = 300

const loading = ref(false)
const sending = ref(false)
const classes = ref<TeacherNotificationClassItem[]>([])

const recordLoading = ref(false)
const records = ref<TeacherNotificationRecordItem[]>([])
const recordTotal = ref(0)
const recordPage = ref(1)
const recordPerPage = ref(10)

const form = reactive({
  classId: undefined as number | undefined,
  title: '',
  content: '',
})

const selectedClass = computed(
  () => classes.value.find((item) => item.classId === form.classId) ?? null,
)
const recipientCount = computed(() => selectedClass.value?.studentCount ?? 0)
const overLimit = computed(() => recipientCount.value > MAX_BATCH_RECIPIENTS)
const canSubmit = computed(
  () =>
    !sending.value &&
    !!selectedClass.value &&
    recipientCount.value > 0 &&
    !overLimit.value &&
    form.title.trim().length > 0 &&
    form.content.trim().length > 0,
)

function classLabel(item: TeacherNotificationClassItem): string {
  const scope = [item.grade, item.majorName].filter(Boolean).join(' · ')
  const name = item.className ?? '未命名班级'
  return scope
    ? `${scope} · ${name}（${item.studentCount} 人）`
    : `${name}（${item.studentCount} 人）`
}

async function loadClasses() {
  loading.value = true
  try {
    classes.value = (await listTeacherNotificationClasses()) ?? []
  } catch {
    classes.value = []
  } finally {
    loading.value = false
  }
}

async function loadRecords() {
  recordLoading.value = true
  try {
    const page = await listTeacherNotificationRecords({
      page: recordPage.value,
      per_page: recordPerPage.value,
    })
    records.value = page?.list ?? []
    recordTotal.value = page?.total ?? 0
  } catch {
    records.value = []
    recordTotal.value = 0
  } finally {
    recordLoading.value = false
  }
}

async function handleSend() {
  if (!canSubmit.value || !selectedClass.value) return
  try {
    await ElMessageBox.confirm(
      `将向「${selectedClass.value.className}」的 ${recipientCount.value} 名学生发送站内通知，发送后不可撤回。`,
      '确认发送班级通知',
      { confirmButtonText: '确认发送', cancelButtonText: '再想想', type: 'warning' },
    )
  } catch {
    return
  }
  sending.value = true
  try {
    const result = await sendTeacherBatchNotification({
      classId: form.classId as number,
      title: form.title.trim(),
      content: form.content.trim(),
    })
    ElMessage.success(`通知已发送给 ${result?.recipientCount ?? recipientCount.value} 名学生`)
    form.title = ''
    form.content = ''
    recordPage.value = 1
    await loadRecords()
  } catch {
    /* 拦截器已提示 */
  } finally {
    sending.value = false
  }
}

onMounted(() => {
  void loadClasses()
  void loadRecords()
})
</script>

<template>
  <div class="student-notice">
    <el-alert
      class="student-notice__hint"
      type="info"
      :closable="false"
      show-icon
      title="班级通知会以站内消息发送给所选班级中在校且账号正常的学生（不含已毕业/停用账号），仅能触达你授权范围内的班级；发送后不可撤回，请确认收件人数。"
    />

    <div class="mc-card">
      <div class="mc-card__head">
        <span class="mc-card__title"><Users :size="16" /> 班级批量通知</span>
        <el-button
          :icon="Send"
          type="primary"
          :loading="sending"
          :disabled="!canSubmit"
          @click="handleSend"
        >
          发送通知
        </el-button>
      </div>
      <div v-loading="loading" class="mc-card__body">
        <el-form label-width="90px" @submit.prevent>
          <el-form-item label="目标班级" required>
            <el-select
              v-model="form.classId"
              class="u-w-full"
              filterable
              placeholder="请选择班级"
              :no-data-text="loading ? '加载中…' : '暂无授权班级'"
            >
              <el-option
                v-for="item in classes"
                :key="item.classId"
                :label="classLabel(item)"
                :value="item.classId"
              />
            </el-select>
          </el-form-item>
          <el-form-item v-if="selectedClass" label="收件人数">
            <span class="student-notice__count" :class="{ 'is-danger': overLimit }">
              {{ recipientCount }} 人
            </span>
            <span v-if="recipientCount === 0" class="student-notice__tip">
              该班级暂无学生，无法发送
            </span>
            <span v-else-if="overLimit" class="student-notice__tip is-danger">
              超过单次上限 {{ MAX_BATCH_RECIPIENTS }} 人，请拆分后发送
            </span>
            <span v-else class="student-notice__tip">发出前会再次确认</span>
          </el-form-item>
          <el-form-item label="通知标题" required>
            <el-input
              v-model="form.title"
              maxlength="100"
              show-word-limit
              placeholder="例如：本周五班会通知"
            />
          </el-form-item>
          <el-form-item label="通知内容" required>
            <el-input
              v-model="form.content"
              type="textarea"
              :rows="6"
              maxlength="2000"
              show-word-limit
              placeholder="请输入通知内容"
            />
          </el-form-item>
        </el-form>
        <el-empty
          v-if="!loading && !classes.length"
          description="当前账号没有可发送通知的班级"
          :image-size="72"
        />
      </div>
    </div>

    <div class="mc-card">
      <div class="mc-card__head">
        <span class="mc-card__title">发送记录</span>
        <el-button :icon="RefreshCw" :loading="recordLoading" @click="loadRecords">刷新</el-button>
      </div>
      <div class="mc-card__body">
        <el-table v-loading="recordLoading" :data="records" stripe>
          <el-table-column label="发送时间" width="180">
            <template #default="{ row }">{{ row.createdAt ?? '-' }}</template>
          </el-table-column>
          <el-table-column label="班级" min-width="140" show-overflow-tooltip>
            <template #default="{ row }">{{ row.className ?? '-' }}</template>
          </el-table-column>
          <el-table-column prop="title" label="标题" min-width="160" show-overflow-tooltip />
          <el-table-column prop="content" label="内容" min-width="220" show-overflow-tooltip />
          <el-table-column label="收件人数" width="100" align="center">
            <template #default="{ row }">{{ row.recipientCount }} 人</template>
          </el-table-column>
        </el-table>
        <div class="student-notice__pagination">
          <el-pagination
            v-model:current-page="recordPage"
            v-model:page-size="recordPerPage"
            :total="recordTotal"
            :page-sizes="[10, 20, 50]"
            layout="total, sizes, prev, pager, next"
            background
            @current-change="loadRecords"
            @size-change="loadRecords"
          />
        </div>
        <el-empty
          v-if="!recordLoading && !records.length"
          description="暂无发送记录"
          :image-size="72"
        />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.student-notice {
  display: flex;
  flex-direction: column;
  gap: 16px;

  &__hint {
    border-radius: 10px;
  }

  &__count {
    font-size: 16px;
    font-weight: 600;
    color: var(--el-color-primary);

    &.is-danger {
      color: var(--el-color-danger);
    }
  }

  &__tip {
    margin-left: 10px;
    font-size: 12px;
    color: var(--el-text-color-secondary);

    &.is-danger {
      color: var(--el-color-danger);
    }
  }

  &__pagination {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
  }
}
</style>
