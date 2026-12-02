<script setup lang="ts">
import type { ColumnDef, TypeColumnConfig } from './reviewColumns'
import type { ReviewRecord, SubmissionRecordType } from '@/shared/types/types'
import { computed, reactive, ref, watch } from 'vue'
import StatusTag from '@/components/ui/StatusTag.vue'
import { getActivityDetail } from '@/shared/api/activities'
import { activityCategoryOf } from '@/shared/api/submission'
import { formatDateTime } from '@/shared/utils/time'
import { asArray, asNumber, asText } from '@/shared/utils/unknown'
import { useReviewStore } from '@/stores/stores'
import { REVIEW_COLUMNS } from './reviewColumns'

interface Props {
  modelValue: boolean
  record: ReviewRecord | null
  mode: 'view' | 'edit'
}

const props = defineProps<Props>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [id: string]
}>()

const reviewStore = useReviewStore()

const editForm = reactive<Record<string, string | number>>({})
const saving = ref(false)

function getConfigForType(type: string): TypeColumnConfig | null {
  return REVIEW_COLUMNS[type] || null
}

const detailFields = computed(() => {
  const record = props.record
  if (!record) return []
  const config = getConfigForType(record.type)
  if (!config) return []

  return config.columns.map((c: ColumnDef) => {
    let value = record[c.prop]
    if (c.dictOptions && typeof value === 'string') {
      const options = c.displayOptions ?? c.dictOptions
      const opt = options.find((o) => o.value === value)
      value = opt ? opt.label : value
    }
    if (c.type === 'status' || c.prop === 'status') {
      value = record.status
    }
    return { label: c.label, prop: c.prop, value: value ?? '-', type: c.type }
  })
})

const editColumns = computed(() => {
  const record = props.record
  if (!record) return []
  const config = getConfigForType(record.type)
  if (!config) return []
  return config.columns.filter((c) => c.type !== 'status' && c.prop !== 'status')
})

/* ── 审批进度（查看模式） ── */
interface ApprovalHistoryNode {
  stepNo?: number
  stepName?: string
  auditorName?: string
  action?: number
  actionLabel?: string
  comment?: string
  completedAt?: string
}

const approvalHistory = ref<ApprovalHistoryNode[]>([])
const historyLoading = ref(false)

async function loadApprovalHistory(record: ReviewRecord | null) {
  approvalHistory.value = []
  if (!record || !/^\d+$/.test(String(record.id))) return
  historyLoading.value = true
  try {
    const detail = await getActivityDetail(
      Number(record.id),
      activityCategoryOf(record.type as SubmissionRecordType),
    )
    approvalHistory.value = asArray<Record<string, unknown>>(detail.approval_history).map((obj) => {
      const stepNo = asNumber(obj.step_no, Number.NaN)
      const action = asNumber(obj.action, Number.NaN)
      return {
        stepNo: Number.isNaN(stepNo) ? undefined : stepNo,
        stepName: asText(obj.step_name) || undefined,
        auditorName: asText(obj.auditor_name) || undefined,
        action: Number.isNaN(action) ? undefined : action,
        actionLabel: asText(obj.action_label) || undefined,
        comment: asText(obj.comment) || undefined,
        completedAt: asText(obj.completed_at) || undefined,
      }
    })
  } catch {
    approvalHistory.value = []
  } finally {
    historyLoading.value = false
  }
}

watch(
  () => [props.record, props.mode] as const,
  ([record, mode]) => {
    if (record && mode === 'edit') {
      Object.keys(editForm).forEach((k) => delete editForm[k])
      const config = getConfigForType(record.type)
      if (config) {
        for (const c of config.columns) {
          const value = record[c.prop]
          if (c.prop !== 'status' && value !== undefined && value !== null) {
            editForm[c.prop] = typeof value === 'number' ? value : asText(value)
          }
        }
      }
    }
    if (record && mode === 'view') {
      void loadApprovalHistory(record)
    } else {
      approvalHistory.value = []
    }
  },
  { immediate: true },
)

async function handleSave() {
  if (!props.record) return
  saving.value = true
  try {
    await reviewStore.resubmit(props.record.id, editForm)
    emit('saved', props.record.id)
    emit('update:modelValue', false)
  } catch {
    /* 拦截器已提示 */
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="mode === 'edit' ? '编辑申报信息' : '申报详情'"
    width="640px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <!-- 查看模式 -->
    <template v-if="record && mode === 'view'">
      <el-descriptions :column="1" border>
        <el-descriptions-item v-for="f in detailFields" :key="f.prop" :label="f.label">
          <template v-if="f.type === 'status'">
            <StatusTag :status="record.status" size="small" />
          </template>
          <span v-else>{{ f.value }}</span>
        </el-descriptions-item>
      </el-descriptions>

      <el-divider content-position="left">审批进度</el-divider>
      <div v-if="historyLoading" v-loading="true" class="review-history__loading" />
      <el-timeline v-else-if="approvalHistory.length" class="review-history">
        <el-timeline-item
          v-for="(node, index) in approvalHistory"
          :key="`${node.stepNo ?? ''}-${index}`"
          :timestamp="node.completedAt ? formatDateTime(node.completedAt) : ''"
          placement="top"
        >
          <div class="review-history__head">
            <span class="review-history__step">
              {{ node.stepName || (node.stepNo != null ? `第 ${node.stepNo} 步` : '审批节点') }}
            </span>
            <el-tag
              size="small"
              effect="plain"
              :type="node.action === 2 ? 'danger' : node.action === 1 ? 'success' : 'info'"
            >
              {{ node.actionLabel || '已处理' }}
            </el-tag>
            <span v-if="node.auditorName" class="review-history__auditor">
              {{ node.auditorName }}
            </span>
          </div>
          <p v-if="node.comment" class="review-history__comment">{{ node.comment }}</p>
        </el-timeline-item>
      </el-timeline>
      <p v-else class="review-history__empty">暂无审批记录</p>
    </template>

    <!-- 编辑模式 -->
    <template v-if="record && mode === 'edit'">
      <el-alert title="编辑说明" type="warning" :closable="false" show-icon class="mb-16">
        <p>修改后提交将进入待审核状态，请确保信息准确。</p>
      </el-alert>
      <el-form :model="editForm" label-width="120px">
        <el-form-item v-for="col in editColumns" :key="col.prop" :label="col.label">
          <el-select
            v-if="col.dictOptions"
            v-model="editForm[col.prop]"
            placeholder="请选择"
            class="form-control"
          >
            <el-option
              v-for="opt in col.dictOptions"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
          <el-date-picker
            v-else-if="col.type === 'date'"
            v-model="editForm[col.prop]"
            type="month"
            placeholder="选择年月"
            class="form-control"
          />
          <el-input
            v-else
            v-model="editForm[col.prop]"
            :placeholder="`请输入${col.label}`"
            class="form-control"
          />
        </el-form-item>
      </el-form>
    </template>

    <template #footer>
      <el-button @click="emit('update:modelValue', false)">关闭</el-button>
      <el-button v-if="mode === 'edit'" type="primary" :loading="saving" @click="handleSave">
        保存修改
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.form-control {
  width: 360px;
}
:deep(.mb-16) {
  margin-bottom: 16px;
}

.review-history {
  padding-left: 4px;
}

.review-history__loading {
  min-height: 60px;
}

.review-history__head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.review-history__step {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.review-history__auditor {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.review-history__comment {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--el-text-color-regular);
  white-space: pre-wrap;
}

.review-history__empty {
  margin: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
</style>
