<script setup lang="ts">
import type { AuditHistoryItem, AuditHistoryQuery } from '@/shared/types/teacher'
import { ElMessage, ElMessageBox } from 'element-plus'
import { RefreshCw, Search } from 'lucide-vue-next'
import { computed, onMounted, reactive, ref } from 'vue'
import DateRangePicker from '@/components/ui/DateRangePicker.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { listAuditHistory, revokeAuditTask } from '@/shared/api/teacher-api'
import { useFirstLoadStagger } from '@/shared/composables/useFirstLoadStagger'
import { useTeacherAuthz } from '@/shared/composables/useTeacherAuthz'
import { AUDIT_ACTIONS, AUDIT_BUSINESS_TYPES } from '@/shared/constants/dict'
import { formatDateTime } from '@/shared/utils/time'
import StudentActivityDetailDialog from '@/views/teacher/archive/StudentActivityDetailDialog.vue'

/**
 * 材料审核 - 我的审核记录（教师端）
 * 数据来源：GET /teacher/audits/history
 * 返回当前教师在 audit_logs 中的操作记录（通过/退回/撤回/转交），标题与学生信息按业务主数据反解。
 */

const actionOptions = [
  { value: '', label: '全部动作' },
  ...Object.entries(AUDIT_ACTIONS).map(([value, meta]) => ({
    value: Number(value),
    label: meta.label,
  })),
]

const typeOptions = computed(() => [
  { value: '', label: '全部业务' },
  ...Object.entries(AUDIT_BUSINESS_TYPES).map(([value, label]) => ({ value, label })),
])

const { isAdmin } = useTeacherAuthz()

const filters = reactive({
  type: '' as string,
  action: '' as number | '',
  dateRange: null as [string, string] | null,
  keyword: '',
})

const loading = ref(false)
/** 加载失败：与「确实没有审核记录」区分开 */
const loadError = ref(false)
const list = ref<AuditHistoryItem[]>([])
// 首次拿到非空审核记录后只播一次，翻页 / 筛选改变行数不会重播
const staggerActive = useFirstLoadStagger(() => list.value.length)
const total = ref(0)
const page = ref(1)
const perPage = ref(20)

function buildQuery(): AuditHistoryQuery {
  return {
    type: filters.type || undefined,
    action: filters.action || undefined,
    startDate: filters.dateRange?.[0] ?? undefined,
    endDate: filters.dateRange?.[1] ?? undefined,
    keyword: filters.keyword.trim() || undefined,
    page: page.value,
    per_page: perPage.value,
  }
}

async function loadList() {
  loading.value = true
  try {
    const res = await listAuditHistory(buildQuery())
    list.value = res?.list ?? []
    total.value = res?.pagination?.total ?? list.value.length
    loadError.value = false
    // 当前页被清空（如筛选后条数变少）时回退一页，避免停留在空页
    if (page.value > 1 && list.value.length === 0) {
      page.value -= 1
      void loadList()
    }
  } catch {
    // 失败与空列表要区分：保留错误标记，由表格空态区渲染可重试提示
    list.value = []
    total.value = 0
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  page.value = 1
  void loadList()
}

function handleReset() {
  filters.type = ''
  filters.action = ''
  filters.dateRange = null
  filters.keyword = ''
  handleSearch()
}

function businessLabel(row: AuditHistoryItem): string {
  if (row.type && AUDIT_BUSINESS_TYPES[row.type]) {
    return AUDIT_BUSINESS_TYPES[row.type]
  }
  return row.archiveType || row.type || '-'
}

function actionTag(action: number) {
  return AUDIT_ACTIONS[action]?.tag ?? 'info'
}

function actionLabel(row: AuditHistoryItem): string {
  return row.actionLabel || AUDIT_ACTIONS[row.action]?.label || String(row.action)
}

/** 管理员撤销已通过的审核记录（普通教师不显示入口） */ async function handleRevoke(
  row: AuditHistoryItem,
) {
  if (!row.taskId) {
    ElMessage.warning('该记录缺少待办任务 ID，无法撤销')
    return
  }
  try {
    const { value } = await ElMessageBox.prompt(
      `确认撤销「${row.title ?? '该记录'}」的审核通过结果？撤销后学生需重新提交。`,
      '撤销审核',
      {
        confirmButtonText: '确认撤销',
        cancelButtonText: '取消',
        inputType: 'textarea',
        inputPlaceholder: '填写撤销原因（选填）',
        inputValidator: (val) => (val && val.length > 200 ? '撤销原因不能超过 200 字' : true),
      },
    )
    await revokeAuditTask(row.taskId, { revokeReason: value?.trim() || undefined })
    ElMessage.success('已撤销')
    void loadList()
  } catch {
    /* 用户取消或接口已提示 */
  }
}

/* ── 查看申报详情 ── */
type ActivityDetailType = 'archive' | 'award' | 'career_plan'

function isActivityDetailType(type: string | null | undefined): type is ActivityDetailType {
  return type === 'archive' || type === 'award' || type === 'career_plan'
}

/** 历史项需带学生与申报主键才能打开详情；退回记录同样满足 */
function canViewDetail(row: AuditHistoryItem): boolean {
  return row.studentId != null && row.approvableId != null && isActivityDetailType(row.type)
}

const detailVisible = ref(false)
const detailStudentId = ref(0)
const detailActivityId = ref<number | null>(null)
const detailType = ref<ActivityDetailType>('archive')
const detailAuditId = ref<number | null>(null)

function openDetail(row: AuditHistoryItem) {
  if (!canViewDetail(row)) return
  detailStudentId.value = row.studentId as number
  detailActivityId.value = row.approvableId as number
  detailType.value = row.type as ActivityDetailType
  detailAuditId.value = row.auditId
  detailVisible.value = true
}

onMounted(() => void loadList())
</script>

<template>
  <div class="mc-page" :class="{ 'is-stagger-armed': staggerActive }">
    <div class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">审核记录</h2>
        <p class="mc-page-head__desc">
          查看本人处理过的全部审核记录，含通过、退回与撤销操作，便于回溯处理结果。
        </p>
      </div>
    </div>

    <div class="mc-filter-bar">
      <el-form inline @submit.prevent>
        <el-form-item label="业务类型">
          <el-select v-model="filters.type" class="u-w-140" clearable>
            <el-option
              v-for="opt in typeOptions"
              :key="String(opt.value)"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="审核动作">
          <el-select v-model="filters.action" class="u-w-120" clearable>
            <el-option
              v-for="opt in actionOptions"
              :key="String(opt.value)"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="处理时间">
          <DateRangePicker
            v-model="filters.dateRange"
            class="u-w-240"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
          />
        </el-form-item>
        <el-form-item label="关键词">
          <el-input
            v-model="filters.keyword"
            class="u-w-200"
            placeholder="标题 / 姓名 / 学号"
            clearable
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :icon="Search" @click="handleSearch">查询</el-button>
          <el-button :icon="RefreshCw" @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
    </div>

    <div class="mc-card">
      <div class="mc-card__head">
        <span class="mc-card__title">审核记录列表</span>
        <span class="history-count">{{ total }} 条</span>
      </div>
      <div class="mc-card__body">
        <el-table v-loading="loading" :data="list" stripe>
          <el-table-column label="业务类型" width="130">
            <template #default="{ row }">
              <el-tag type="info" size="small" effect="plain">
                {{ businessLabel(row as AuditHistoryItem) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="申报标题" min-width="220">
            <template #default="{ row }">
              <!-- 主数据反解为空 = 原申报已被删除，用「已删除」替代「-」以免记录不可辨识 -->
              <el-tag
                v-if="!(row as AuditHistoryItem).title"
                type="info"
                size="small"
                effect="plain"
              >
                已删除
              </el-tag>
              <span v-else>{{ (row as AuditHistoryItem).title }}</span>
            </template>
          </el-table-column>
          <el-table-column label="学生" width="150">
            <template #default="{ row }">
              <div class="history-student">
                <template v-if="(row as AuditHistoryItem).studentName">
                  <span>{{ (row as AuditHistoryItem).studentName }}</span>
                  <span class="history-student__no">{{ (row as AuditHistoryItem).studentNo }}</span>
                </template>
                <!-- studentName 反解为空 = 该学生账号已删除 -->
                <el-tag v-else type="info" size="small" effect="plain">已删除</el-tag>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="动作" width="90" align="center">
            <template #default="{ row }">
              <el-tag :type="actionTag((row as AuditHistoryItem).action)" size="small">
                {{ actionLabel(row as AuditHistoryItem) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="备注" min-width="200">
            <template #default="{ row }">
              <span class="history-comment" :title="(row as AuditHistoryItem).comment ?? ''">
                {{ (row as AuditHistoryItem).comment ?? '-' }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="处理时间" width="160">
            <template #default="{ row }">
              {{ formatDateTime((row as AuditHistoryItem).auditedAt) }}
            </template>
          </el-table-column>
          <el-table-column label="操作" width="120" align="right" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="canViewDetail(row as AuditHistoryItem)"
                text
                type="primary"
                size="small"
                @click="openDetail(row as AuditHistoryItem)"
              >
                查看
              </el-button>
              <el-button
                v-if="
                  isAdmin &&
                  (row as AuditHistoryItem).action === 1 &&
                  (row as AuditHistoryItem).taskId
                "
                text
                type="danger"
                size="small"
                @click="handleRevoke(row as AuditHistoryItem)"
              >
                撤销
              </el-button>
            </template>
          </el-table-column>
          <template #empty>
            <EmptyState v-if="loadError" text="审核记录加载失败" compact>
              <el-button type="primary" size="small" :icon="RefreshCw" @click="loadList">
                重新加载
              </el-button>
            </EmptyState>
            <EmptyState v-else text="暂无审核记录" compact />
          </template>
        </el-table>

        <div class="history-pagination">
          <el-pagination
            v-model:current-page="page"
            v-model:page-size="perPage"
            :total="total"
            :page-sizes="[10, 20, 50]"
            layout="total, sizes, prev, pager, next, jumper"
            background
            @current-change="loadList"
            @size-change="handleSearch"
          />
        </div>
      </div>
    </div>

    <StudentActivityDetailDialog
      v-model="detailVisible"
      :student-id="detailStudentId"
      :activity-id="detailActivityId"
      :type="detailType"
      :audit-id="detailAuditId"
    />
  </div>
</template>

<style scoped lang="scss">
// 表格刷入：右→左 / 0.32s / 40ms 递进 / 仅首次加载（筛选 / 翻页 / 轮询不重播）
.is-stagger-armed {
  :deep(.el-table) {
    --mc-row-duration: 0.32s;
    --mc-row-delay: 0.04s;
    --mc-row-offset: 60px;
    --mc-row-easing: #{$ease-out-cubic};
  }

  @include table-row-staggered(20);
}

.history-count {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.history-student {
  display: flex;
  flex-direction: column;
  line-height: 1.5;

  &__no {
    font-size: 12px;
    color: var(--el-text-color-placeholder);
  }
}

.history-comment {
  display: block;
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-pagination {
  display: flex;
  justify-content: flex-end;
  padding-top: $spacing-lg;
}
</style>
