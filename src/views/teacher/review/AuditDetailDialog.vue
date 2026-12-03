<script setup lang="ts">
import type {
  AuditEvidenceFile,
  AuditPendingDetail,
  AuditPendingQuery,
  AuditRejectTemplate,
  AuditTransferCandidate,
} from '@/shared/types/teacher'
import { ElMessage } from 'element-plus'
import { Check } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import {
  approveAuditTask,
  getAuditPendingDetail,
  getAuditRejectTemplates,
  listAuditNextAuditorCandidates,
  listAuditTransferCandidates,
  rejectAuditTask,
  transferAuditTask,
} from '@/shared/api/teacher-api'
import { useTeacherTodoStore } from '@/stores/stores'
import AuditDetailActions from './AuditDetailActions.vue'
import AuditDetailMaterials from './AuditDetailMaterials.vue'
import AuditDetailSummary from './AuditDetailSummary.vue'

const props = defineProps<{
  modelValue: boolean
  taskId: number | null
  query?: AuditPendingQuery
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'processed'): void
  (e: 'openTask', taskId: number): void
}>()

const loading = ref(false)
const detail = ref<AuditPendingDetail | null>(null)
const opLoading = ref(false)
// 审核动作后同步侧栏「材料审核」角标
const todoStore = useTeacherTodoStore()

// ── 预览 ──
const previewVisible = ref(false)
const previewUrl = ref('')
const previewName = ref('')

// ── 退回弹窗 ──
const rejectVisible = ref(false)
const rejectComment = ref('')
const rejectTemplate = ref('')
const rejectTemplates = ref<AuditRejectTemplate[]>([])
const rejectSaving = ref(false)

async function fetchDetail() {
  if (props.taskId == null) return
  loading.value = true
  detail.value = null
  transferCandidates.value = []
  transferCandidatesLoaded.value = false
  nextAuditorCandidates.value = []
  nextAuditorCandidatesLoaded.value = false
  try {
    detail.value = await getAuditPendingDetail(props.taskId, props.query)
  } catch {
    // 拦截器已统一提示；此处保留弹窗以便重试
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.modelValue, props.taskId] as const,
  ([visible, taskId]) => {
    if (visible && taskId != null) {
      void fetchDetail()
    }
  },
  { immediate: true },
)

/** 关闭弹窗 */
function handleClose() {
  rejectVisible.value = false
  emit('update:modelValue', false)
}

function isImage(name: string | undefined): boolean {
  return /\.(?:jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(name ?? '')
}

function previewFile(file: AuditEvidenceFile) {
  previewUrl.value = file.previewUrl || file.fileUrl
  previewName.value = file.fileName
  previewVisible.value = true
}

// ── 审批人候选 ──
// 转交：候选人须能接手「当前」节点，按当前节点角色/范围解析；
// 指定下一审批人：须匹配「下一步骤」角色/范围，两个候选集合不能混用。
const transferCandidates = ref<AuditTransferCandidate[]>([])
const transferCandidatesLoaded = ref(false)
const transferCandidatesLoading = ref(false)

async function ensureTransferCandidates() {
  if (!detail.value || transferCandidatesLoaded.value || transferCandidatesLoading.value) return
  transferCandidatesLoading.value = true
  try {
    transferCandidates.value = (await listAuditTransferCandidates(detail.value.taskId)) ?? []
    transferCandidatesLoaded.value = true
  } catch {
    transferCandidates.value = []
  } finally {
    transferCandidatesLoading.value = false
  }
}

const nextAuditorCandidates = ref<AuditTransferCandidate[]>([])
const nextAuditorCandidatesLoaded = ref(false)
const nextAuditorCandidatesLoading = ref(false)

async function ensureNextAuditorCandidates() {
  if (!detail.value || nextAuditorCandidatesLoaded.value || nextAuditorCandidatesLoading.value)
    return
  nextAuditorCandidatesLoading.value = true
  try {
    nextAuditorCandidates.value = (await listAuditNextAuditorCandidates(detail.value.taskId)) ?? []
    nextAuditorCandidatesLoaded.value = true
  } catch {
    nextAuditorCandidates.value = []
  } finally {
    nextAuditorCandidatesLoading.value = false
  }
}

// ── 审核通过 ──
const approveVisible = ref(false)
const approveComment = ref('')
const nextAuditorId = ref<number | undefined>(undefined)
const approveSaving = ref(false)

function openApprove() {
  approveVisible.value = true
  approveComment.value = ''
  nextAuditorId.value = undefined
  void ensureNextAuditorCandidates()
}

async function handleApprove() {
  if (!detail.value || approveSaving.value) return
  approveSaving.value = true
  opLoading.value = true
  try {
    await approveAuditTask(detail.value.taskId, {
      comment: approveComment.value.trim() || undefined,
      nextAuditorId: nextAuditorId.value,
    })
    ElMessage.success('已审核通过')
    void todoStore.refresh(true)
    approveVisible.value = false
    // 评分重算由后端在最后一步通过时异步触发（接口文档 4.3），前端不再重复调用：
    // 审核教师通常没有 score:recalculate 权限，主动调用只会弹「重算失败」误导用户。
    handleClose()
    emit('processed')
  } catch {
    /* 拦截器已提示 */
  } finally {
    approveSaving.value = false
    opLoading.value = false
  }
}

// ── 转交 ──
const transferVisible = ref(false)
const transferTargetId = ref<number | undefined>(undefined)
const transferComment = ref('')
const transferSaving = ref(false)

function openTransfer() {
  transferVisible.value = true
  transferTargetId.value = undefined
  transferComment.value = ''
  void ensureTransferCandidates()
}

async function handleTransfer() {
  if (!detail.value || transferSaving.value) return
  if (!transferTargetId.value) {
    ElMessage.warning('请选择转交对象')
    return
  }
  transferSaving.value = true
  opLoading.value = true
  try {
    await transferAuditTask(detail.value.taskId, {
      targetAuditorId: transferTargetId.value,
      comment: transferComment.value.trim() || undefined,
    })
    ElMessage.success('已转交，目标审批人将收到提醒')
    void todoStore.refresh(true)
    transferVisible.value = false
    handleClose()
    emit('processed')
  } catch {
    /* 拦截器已提示 */
  } finally {
    transferSaving.value = false
    opLoading.value = false
  }
}

// ── 审核退回 ──
function openReject() {
  if (!detail.value) return
  rejectVisible.value = true
  rejectComment.value = ''
  rejectTemplate.value = ''
  if (rejectTemplates.value.length === 0) {
    void getAuditRejectTemplates()
      .then((list) => {
        rejectTemplates.value = list ?? []
      })
      .catch(() => undefined)
  }
}

async function handleReject() {
  const comment = rejectComment.value.trim()
  if (!comment) {
    ElMessage.warning('请填写退回原因')
    return
  }
  if (!detail.value) return
  rejectSaving.value = true
  try {
    await rejectAuditTask(detail.value.taskId, {
      comment,
      templateCode: rejectTemplate.value || undefined,
    })
    ElMessage.success('已退回，学生将收到修改通知')
    void todoStore.refresh(true)
    rejectVisible.value = false
    handleClose()
    emit('processed')
  } catch {
    /* 拦截器已提示 */
  } finally {
    rejectSaving.value = false
  }
}

function useTemplate(code: string) {
  rejectTemplate.value = code
  const tpl = rejectTemplates.value.find((t) => t.templateCode === code)
  if (tpl) {
    rejectComment.value = tpl.templateContent
  }
}

// ── 上一条 / 下一条 ──
const canPrev = computed(() => detail.value?.cursor?.prevTaskId != null)
const canNext = computed(() => detail.value?.cursor?.nextTaskId != null)
function goPrev() {
  const id = detail.value?.cursor?.prevTaskId
  if (id != null) emit('openTask', id)
}
function goNext() {
  const id = detail.value?.cursor?.nextTaskId
  if (id != null) emit('openTask', id)
}

function updateVisible(value: boolean) {
  if (!value) {
    rejectVisible.value = false
    previewVisible.value = false
    approveVisible.value = false
    transferVisible.value = false
  }
  emit('update:modelValue', value)
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="审核详情"
    width="760px"
    top="6vh"
    :close-on-click-modal="false"
    :destroy-on-close="false"
    class="audit-detail"
    @update:model-value="updateVisible"
  >
    <div v-loading="loading" class="audit-detail__wrap">
      <template v-if="detail">
        <AuditDetailSummary :detail="detail" />
        <AuditDetailMaterials :detail="detail" @preview="previewFile" />
      </template>
      <el-empty v-else-if="!loading" description="未加载到详情" />
    </div>

    <template #footer>
      <AuditDetailActions
        :can-prev="canPrev"
        :can-next="canNext"
        :has-detail="!!detail"
        :op-loading="opLoading"
        @prev="goPrev"
        @next="goNext"
        @transfer="openTransfer"
        @reject="openReject"
        @approve="openApprove"
      />
    </template>
  </el-dialog>

  <!-- 文件预览 -->
  <el-dialog v-model="previewVisible" :title="previewName" width="720px" top="6vh">
    <div class="audit-detail__preview">
      <img v-if="isImage(previewName)" :src="previewUrl" alt="佐证材料预览" />
      <iframe v-else :src="previewUrl" />
    </div>
    <template #footer>
      <el-button type="primary" @click="previewVisible = false">关闭</el-button>
    </template>
  </el-dialog>

  <!-- 退回原因 -->
  <el-dialog v-model="rejectVisible" title="退回原因" width="460px" append-to-body>
    <el-form label-position="top">
      <el-form-item label="选择常用模板">
        <el-select
          v-model="rejectTemplate"
          class="u-w-full"
          placeholder="选择常用退回原因模板"
          clearable
          @change="useTemplate"
        >
          <el-option
            v-for="tpl in rejectTemplates"
            :key="tpl.templateCode"
            :label="tpl.templateContent"
            :value="tpl.templateCode"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="退回原因" required>
        <el-input
          v-model="rejectComment"
          type="textarea"
          :rows="3"
          maxlength="200"
          show-word-limit
          placeholder="请填写退回原因，学生将据此修改后重新提交"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="rejectVisible = false">取消</el-button>
      <el-button type="danger" :icon="Check" :loading="rejectSaving" @click="handleReject">
        确认退回
      </el-button>
    </template>
  </el-dialog>

  <!-- 审核通过（可指定下一审批人） -->
  <el-dialog v-model="approveVisible" title="审核通过" width="480px" append-to-body>
    <el-form label-position="top">
      <el-form-item label="审批备注">
        <el-input
          v-model="approveComment"
          type="textarea"
          :rows="3"
          maxlength="200"
          show-word-limit
          placeholder="选填，将记录在审批历史中"
        />
      </el-form-item>
      <el-form-item label="下一审批人">
        <el-select
          v-model="nextAuditorId"
          filterable
          clearable
          class="u-w-full"
          :loading="nextAuditorCandidatesLoading"
          :disabled="!nextAuditorCandidatesLoading && nextAuditorCandidates.length === 0"
          placeholder="不指定则由系统自动分配"
        >
          <el-option
            v-for="candidate in nextAuditorCandidates"
            :key="candidate.userId"
            :label="`${candidate.name ?? '未命名'}${candidate.userNo ? `（${candidate.userNo}）` : ''}`"
            :value="candidate.userId"
          />
        </el-select>
        <p class="audit-detail__hint">
          仅多级审批且当前步骤允许指定下一审批人时可指定；无可选候选人时由系统自动分配。
        </p>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="approveVisible = false">取消</el-button>
      <el-button type="primary" :loading="approveSaving" @click="handleApprove">
        确认通过
      </el-button>
    </template>
  </el-dialog>

  <!-- 转交待审核任务 -->
  <el-dialog v-model="transferVisible" title="转交待审核任务" width="480px" append-to-body>
    <el-form label-position="top">
      <el-form-item label="转交给" required>
        <el-select
          v-model="transferTargetId"
          filterable
          class="u-w-full"
          :loading="transferCandidatesLoading"
          placeholder="选择本校具备审批权限的教师"
        >
          <el-option
            v-for="candidate in transferCandidates"
            :key="candidate.userId"
            :label="`${candidate.name ?? '未命名'}${candidate.userNo ? `（${candidate.userNo}）` : ''}`"
            :value="candidate.userId"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="转交说明">
        <el-input
          v-model="transferComment"
          type="textarea"
          :rows="3"
          maxlength="200"
          show-word-limit
          placeholder="选填，将记录在审核记录中"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="transferVisible = false">取消</el-button>
      <el-button type="primary" :loading="transferSaving" @click="handleTransfer">
        确认转交
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
.audit-detail {
  &__hint {
    margin: 6px 0 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
  }

  &__wrap {
    min-height: 240px;
    max-height: 68vh;
    overflow-y: auto;
    padding-right: 4px;
  }

  &__preview {
    display: flex;
    justify-content: center;
    background: var(--el-fill-color-light);
    border-radius: $radius-base;
    overflow: hidden;
    min-height: 60vh;
    max-height: 76vh;

    img {
      max-width: 100%;
      object-fit: contain;
    }

    iframe {
      width: 100%;
      min-height: 60vh;
      border: none;
    }
  }
}

:deep(.el-dialog__body) {
  padding-top: $spacing-sm;
}
</style>
