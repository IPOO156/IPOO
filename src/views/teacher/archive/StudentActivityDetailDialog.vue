<script setup lang="ts">
import type { TeacherActivityDetail } from '@/shared/types/teacher'
import { ElMessage } from 'element-plus'
import { Download, ExternalLink, FileText, ImageIcon } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'

import {
  downloadFile,
  getFilePreview,
  getTeacherStudentActivityDetail,
} from '@/shared/api/teacher-api'
import { getAuditHistorySnapshot } from '@/shared/api/teacher-audit-task'
import { buildArchiveDetailEntries, formatArchiveValue } from '@/shared/utils/archiveDetailDisplay'
import { formatDateTime } from '@/shared/utils/time'
import { asArray, asText } from '@/shared/utils/unknown'
import { statusLabel, statusTagType } from './archiveStatus'
import CareerPlanBody from './CareerPlanBody.vue'

/**
 * StudentActivityDetailDialog - 学生申报/奖项详情（教师端）
 *
 * 数据来源：GET /teacher/students/{studentId}/activities/{type}/{activityId}
 * 主要服务「奖项报名」Tab（档案走 ArchiveDetailDrawer，职业规划走 CareerPlanDialog）。
 */
const props = defineProps<{
  modelValue: boolean
  studentId: number
  activityId: number | null
  type: 'award' | 'archive' | 'career_plan'
  /** 审核记录 ID；提供时优先展示审核当时的快照 */
  auditId?: number | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})

const loading = ref(false)
const detail = ref<TeacherActivityDetail | null>(null)
/** history=审核时快照；current=快照缺失回退到最新版本；null=普通详情 */
const snapshotMode = ref<'history' | 'current' | null>(null)
const snapshotAt = ref<string | null>(null)

const isCareerPlan = computed(() => props.type === 'career_plan')

const careerGoals = computed(() => asArray(detail.value?.detail?.goals))
const careerReflections = computed(() => asArray(detail.value?.detail?.reflections))

/**
 * 职业规划的 goals/reflections 是结构化对象数组，通用表格会退化成 JSON 文本；
 * 这里交给 CareerPlanBody 渲染「目标→行动→里程碑/反思」，表格仅保留其余字段。
 */
const detailEntries = computed(() =>
  buildArchiveDetailEntries(
    detail.value?.detail,
    isCareerPlan.value ? ['goals', 'reflections'] : [],
  ),
)

const typeLabel = computed(() => {
  const map = detail.value?.detail ?? {}
  return (
    asText(map.awardTypeLabel) ||
    asText(map.archiveTypeLabel) ||
    detail.value?.archive_type_label ||
    '申报'
  )
})

const evidenceFiles = computed(() =>
  (detail.value?.evidence_files ?? []).map((file) => ({
    fileId: file.file_id,
    fileName: file.file_name,
    fileUrl: file.file_url,
  })),
)

async function fetchDetail() {
  if (props.activityId == null || !props.studentId) return
  loading.value = true
  detail.value = null
  snapshotMode.value = null
  snapshotAt.value = null
  try {
    if (props.auditId != null) {
      const snapshot = await getAuditHistorySnapshot(props.auditId)
      if (snapshot.snapshotAvailable && snapshot.detail) {
        detail.value = snapshot.detail
        snapshotMode.value = 'history'
        snapshotAt.value = snapshot.snapshotAt ?? null
        return
      }
      snapshotMode.value = 'current'
    }
    detail.value = await getTeacherStudentActivityDetail(
      props.studentId,
      props.type,
      props.activityId,
    )
  } catch {
    detail.value = null
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.modelValue, props.activityId, props.auditId] as const,
  ([show, id]) => {
    if (show && id != null) void fetchDetail()
  },
  { immediate: true },
)

// ── 预览 / 下载 ──
const previewVisible = ref(false)
const previewName = ref('')
const previewUrl = ref('')
const previewLoading = ref(false)

function isImage(name: string): boolean {
  return /\.(?:jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(name)
}

async function previewFile(file: { fileId: number; fileName: string; fileUrl: string | null }) {
  previewVisible.value = true
  previewName.value = file.fileName
  previewUrl.value = file.fileUrl ?? ''
  if (previewUrl.value) return
  previewLoading.value = true
  try {
    const res = await getFilePreview(file.fileId)
    previewUrl.value = res.previewUrl ?? res.fileUrl
  } catch {
    previewUrl.value = ''
  } finally {
    previewLoading.value = false
  }
}

async function downloadEvidence(file: { fileId: number; fileName: string }) {
  try {
    await downloadFile(file.fileId, file.fileName)
  } catch {
    ElMessage.error('文件下载失败，请稍后重试')
  }
}
</script>

<template>
  <el-dialog v-model="visible" title="申报详情" width="760px" top="6vh" :destroy-on-close="true">
    <div v-loading="loading" class="sad">
      <template v-if="detail">
        <el-alert
          v-if="snapshotMode === 'history'"
          type="info"
          :closable="false"
          show-icon
          class="sad__snapshot"
          :title="
            snapshotAt
              ? `以下为 ${formatDateTime(snapshotAt)} 审核时的申报快照`
              : '以下为审核时的申报快照'
          "
        />
        <el-alert
          v-else-if="snapshotMode === 'current'"
          type="warning"
          :closable="false"
          show-icon
          class="sad__snapshot"
          title="该审核记录暂无快照（产生于快照功能上线前），当前展示最新版本"
        />

        <div class="sad__head">
          <div class="sad__title-row">
            <span class="sad__type">{{ typeLabel }}</span>
            <el-tag :type="statusTagType(detail.status)" size="small" effect="light">
              {{ detail.status_label ?? statusLabel(detail.status) }}
            </el-tag>
          </div>
          <h3 class="sad__title">{{ detail.title }}</h3>
          <div class="sad__meta">
            <span v-if="detail.semester_name">学期：{{ detail.semester_name }}</span>
            <span v-if="detail.submit_time">提交：{{ formatDateTime(detail.submit_time) }}</span>
            <span v-if="detail.current_version">版本：V{{ detail.current_version }}</span>
          </div>
        </div>

        <el-alert
          v-if="detail.rejected_reason"
          type="error"
          :closable="false"
          show-icon
          class="sad__alert"
          :title="`退回原因：${detail.rejected_reason}`"
        />

        <el-alert
          v-if="detail.correction_reason"
          type="warning"
          :closable="false"
          show-icon
          class="sad__alert"
          :title="`更正原因：${detail.correction_reason}`"
        />

        <div
          v-if="isCareerPlan && (careerGoals.length || careerReflections.length)"
          class="sad__section"
        >
          <p class="sad__section-title">职业规划</p>
          <CareerPlanBody :goals="careerGoals" :reflections="careerReflections" />
        </div>

        <div v-if="detailEntries.length" class="sad__section">
          <p class="sad__section-title">填报内容</p>
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item v-for="item in detailEntries" :key="item.key" :label="item.label">
              {{ formatArchiveValue(item.key, item.value) }}
            </el-descriptions-item>
          </el-descriptions>
        </div>

        <div class="sad__section">
          <p class="sad__section-title">佐证材料</p>
          <div v-if="evidenceFiles.length" class="sad__files">
            <div v-for="file in evidenceFiles" :key="file.fileId" class="sad__file">
              <component
                :is="isImage(file.fileName) ? ImageIcon : FileText"
                :size="20"
                class="sad__file-icon"
              />
              <span class="sad__file-name" :title="file.fileName">{{ file.fileName }}</span>
              <el-button
                text
                type="primary"
                size="small"
                :icon="ExternalLink"
                @click="previewFile(file)"
              >
                预览
              </el-button>
              <el-button text size="small" :icon="Download" @click="downloadEvidence(file)">
                下载
              </el-button>
            </div>
          </div>
          <el-empty v-else description="暂无佐证材料" :image-size="64" />
        </div>
      </template>
      <el-empty v-else-if="!loading" description="未加载到详情" :image-size="72" />
    </div>

    <el-dialog v-model="previewVisible" :title="previewName" width="720px" top="6vh" append-to-body>
      <div v-loading="previewLoading" class="sad__preview">
        <img v-if="previewUrl && isImage(previewName)" :src="previewUrl" :alt="previewName" />
        <iframe v-else-if="previewUrl" :src="previewUrl" :title="previewName" />
        <el-empty v-else description="该文件暂不支持在线预览，请下载后查看" :image-size="72" />
      </div>
      <template #footer>
        <el-button @click="previewVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </el-dialog>
</template>

<style scoped lang="scss">
.sad {
  &__snapshot {
    margin-bottom: 12px;
  }

  &__head {
    padding-bottom: $spacing-md;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  &__title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }

  &__type {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-color-primary);
  }

  &__title {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-md;
    margin-top: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__alert {
    margin-top: $spacing-md;
  }

  &__section {
    margin-top: $spacing-lg;
  }

  &__section-title {
    margin: 0 0 $spacing-sm;
    padding-left: 8px;
    border-left: 3px solid $color-accent;
    font-size: 14px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__files {
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
  }

  &__file {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border: 1px solid var(--el-border-color-light);
    border-radius: $radius-base;
    background: var(--el-fill-color-lighter);

    &-icon {
      flex-shrink: 0;
      color: $color-primary-lighter;
    }

    &-name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 13px;
      color: var(--el-text-color-primary);
    }
  }

  &__preview {
    min-height: 320px;
    display: flex;
    align-items: center;
    justify-content: center;

    img {
      max-width: 100%;
      max-height: 70vh;
      object-fit: contain;
    }

    iframe {
      width: 100%;
      height: 70vh;
      border: 0;
    }
  }
}
</style>
