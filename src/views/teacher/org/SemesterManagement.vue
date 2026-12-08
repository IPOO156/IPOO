<script setup lang="ts">
/**
 * SemesterManagement - 学期管理（教师端）
 * 对接后端 /admin/semesters（列表/创建/更新/设为当前/启停/导入/模板下载）。
 * schoolId 后端强制要求，从 useTeacherMe 自动取登录者所属学校，用户无需手动填写；
 * 列表展示后端返回的 schoolName。
 */

// ── 1. 外部依赖导入 ──
import type { UploadFile, UploadInstance } from 'element-plus'
import type {
  SemesterImportResult,
  SemesterListItem,
  SemesterSavePayload,
} from '@/shared/types/teacher'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  ClipboardCheck,
  Download,
  FileUp,
  History,
  Plus,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-vue-next'

import { computed, onMounted, reactive, ref } from 'vue'
import DateRangePicker from '@/components/ui/DateRangePicker.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import RowActions from '@/components/ui/RowActions.vue'
import {
  createSemester,
  downloadSemesterImportTemplate,
  importSemesters,
  listSemesters,
  setCurrentSemester,
  updateSemester,
  updateSemesterStatus,
  uploadFile,
} from '@/shared/api/teacher-api'
import { useFirstLoadStagger } from '@/shared/composables/useFirstLoadStagger'
import { useTeacherAuthz } from '@/shared/composables/useTeacherAuthz'
import { useTeacherMe } from '@/shared/composables/useTeacherMe'
import { COMMON_STATUS } from '@/shared/constants/dict'
import { formatDateTime } from '@/shared/utils/time'
import SemesterImportRecords from './SemesterImportRecords.vue'

// ── 2. 类型/接口定义 ──
type DateRange = [string, string] | null

// ── 3. Props & Emits（顶层页面，无）──

// ── 4. Store / Composable（直接调用 API，无）──

// ── 4. Store / Composable ──
// 导入/模板下载在后端单独校验 semester:import（SemesterManageService.IMPORT_PERMISSION），
// 与页面入口的 semester:manage 不是同一个码；admin 角色直通。
const { canAccessAny } = useTeacherAuthz()
const canImport = computed(() => canAccessAny(['semester:import']))
const { me } = useTeacherMe()

// ── 5. 响应式数据 ──
const loading = ref(false)
const list = ref<SemesterListItem[]>([])
// 首次拿到非空学期后只播一次，翻页 / 筛选改变行数不会重播
const staggerActive = useFirstLoadStagger(() => list.value.length)
const total = ref(0)
const page = ref(1)
const perPage = ref(20)
const filters = reactive({
  status: undefined as number | undefined,
})

// 新增/编辑学期弹窗
const dialogVisible = ref(false)
const dialogSaving = ref(false)
const isEdit = ref(false)
const editingId = ref<number | null>(null)
const form = reactive({
  name: '',
  dateRange: null as DateRange,
})

// 学期导入
const importDialogVisible = ref(false)
const importing = ref(false)
const importFile = ref<File | null>(null)
const semesterUploadRef = ref<UploadInstance>()
const MAX_IMPORT_SIZE_MB = 10
const importOverwrite = ref(false)
const importResult = ref<SemesterImportResult | null>(null)
const resultDialogVisible = ref(false)
// 学期导入历史（GET /admin/semesters/import-records）
const recordsVisible = ref(false)

// ── 6. Computed ──
const dialogTitle = computed(() => (isEdit.value ? '编辑学期' : '新增学期'))
const statusOptions = computed(() =>
  Object.entries(COMMON_STATUS)
    .map(([value, info]) => ({ value: Number(value), label: info.label }))
    .sort((a, b) => b.value - a.value),
)

// ── 7. Watch（无）──

// ── 8. 生命周期 ──
onMounted(() => void load())

// ── 9. 方法函数 ──
async function load() {
  loading.value = true
  try {
    const res = await listSemesters({
      status: filters.status,
      page: page.value,
      per_page: perPage.value,
    })
    list.value = res.list
    total.value = res.total
  } catch {
    list.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  page.value = 1
  void load()
}

function handleReset() {
  filters.status = undefined
  page.value = 1
  void load()
}

function handlePageChange(p: number) {
  page.value = p
  void load()
}

function statusInfo(status: number | null): { label: string; tag: 'success' | 'danger' } | null {
  if (status == null) return null
  return COMMON_STATUS[status] ?? null
}

function dateRangeText(row: SemesterListItem) {
  if (!row.startDate && !row.endDate) return '-'
  return `${row.startDate ?? ''} ~ ${row.endDate ?? ''}`
}

function rowClassName({ row }: { row: SemesterListItem }) {
  return row.isCurrent === 1 ? 'semester-management__row-current' : ''
}

// 新增/编辑
function openCreate() {
  isEdit.value = false
  editingId.value = null
  form.name = ''
  form.dateRange = null
  dialogVisible.value = true
}

function openEdit(row: SemesterListItem) {
  isEdit.value = true
  editingId.value = row.semesterId
  form.name = row.name
  form.dateRange = row.startDate && row.endDate ? [row.startDate, row.endDate] : null
  dialogVisible.value = true
}

async function handleSave() {
  if (!form.name.trim()) {
    ElMessage.warning('请填写学期名称')
    return
  }
  const range = form.dateRange
  if (!range || range.length !== 2) {
    ElMessage.warning('请选择起止日期')
    return
  }
  const schoolId = me.value?.schoolId
  if (!schoolId) {
    ElMessage.warning('未获取到学校信息，请重新登录')
    return
  }
  const payload: SemesterSavePayload = {
    schoolId,
    name: form.name.trim(),
    startDate: range[0],
    endDate: range[1],
  }
  dialogSaving.value = true
  try {
    if (isEdit.value && editingId.value != null) {
      await updateSemester(editingId.value, payload)
      ElMessage.success('更新成功')
    } else {
      await createSemester(payload)
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    void load()
  } catch {
    /* 拦截器已提示 */
  } finally {
    dialogSaving.value = false
  }
}

// 设为当前学期
async function handleSetCurrent(row: SemesterListItem) {
  try {
    await ElMessageBox.confirm(`确定将学期「${row.name}」设为当前学期吗？`, '提示', {
      type: 'warning',
    })
  } catch {
    return
  }
  try {
    await setCurrentSemester(row.semesterId)
    ElMessage.success('已设为当前学期')
    void load()
  } catch {
    /* 拦截器已提示 */
  }
}

// 启用/禁用
async function handleToggleStatus(row: SemesterListItem) {
  const next = row.status === 1 ? 0 : 1
  const action = next === 1 ? '启用' : '禁用'
  try {
    await updateSemesterStatus(row.semesterId, next)
    ElMessage.success(`已${action}`)
    void load()
  } catch {
    /* 拦截器已提示 */
  }
}

// 导入
async function handleTemplateDownload() {
  try {
    await downloadSemesterImportTemplate()
  } catch {
    ElMessage.error('模板下载失败')
  }
}

function handleFileChange(file: UploadFile) {
  // accept 只过滤选择器，拖拽仍可能带入非 xlsx / 超大文件，选完即校验避免提交后才失败
  const raw = file.raw
  if (!raw) {
    importFile.value = null
    return
  }
  if (!/\.xlsx$/i.test(raw.name)) {
    ElMessage.warning('仅支持 .xlsx 格式的学期导入文件')
    semesterUploadRef.value?.clearFiles()
    importFile.value = null
    return
  }
  if (raw.size > MAX_IMPORT_SIZE_MB * 1024 * 1024) {
    ElMessage.warning(`文件不能超过 ${MAX_IMPORT_SIZE_MB}MB`)
    semesterUploadRef.value?.clearFiles()
    importFile.value = null
    return
  }
  importFile.value = raw
}

function handleFileRemove() {
  importFile.value = null
}

async function handleSubmitImport() {
  if (!importFile.value) {
    ElMessage.warning('请先选择要导入的学期文件')
    return
  }
  const schoolId = me.value?.schoolId
  if (!schoolId) {
    ElMessage.warning('未获取到学校信息，请重新登录')
    return
  }
  importing.value = true
  try {
    const fileResult = await uploadFile(importFile.value, 'excel', 'semester')
    const res = await importSemesters({
      schoolId,
      fileId: fileResult.fileId,
      overwrite: importOverwrite.value,
    })
    importResult.value = res
    importDialogVisible.value = false
    importFile.value = null
    importOverwrite.value = false
    resultDialogVisible.value = true
    ElMessage.success(`导入完成：成功 ${res.successCount} 条，失败 ${res.failCount} 条`)
    void load()
  } catch {
    /* 拦截器已提示 */
  } finally {
    importing.value = false
  }
}

// 查看本次会话最近一次批量导入的结果（无结果时按钮已置灰，此处为兜底守卫）
function openImportResult() {
  if (!importResult.value) {
    ElMessage.info('本次会话尚无导入结果，请先导入学期')
    return
  }
  resultDialogVisible.value = true
}
</script>

<template>
  <div class="mc-page semester-management" :class="{ 'is-stagger-armed': staggerActive }">
    <div class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">学期管理</h2>
        <p class="mc-page-head__desc">
          维护学期名称和起止日期，指定当前学期，也可以通过 Excel 批量导入。
        </p>
      </div>
      <div class="mc-page-head__actions">
        <el-button :icon="RefreshCw" :loading="loading" @click="load">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新增学期</el-button>
        <el-button v-if="canImport" plain :icon="FileUp" @click="importDialogVisible = true"
          >导入学期</el-button
        >
        <!--
          「本次导入结果」是**页面级**的（本次会话最近一次批量导入的统计），不是某一行的属性，
          原先挂在每行操作列会让人以为是该行的导入结果（点击后提示「请先执行导入」）。
          历史批次改由「导入记录」查询（GET /admin/semesters/import-records）；
          本次结果按钮在无结果时置灰，不再给出点了必然提示的入口。
        -->
        <el-button
          v-if="canImport"
          :icon="ClipboardCheck"
          :disabled="!importResult"
          @click="openImportResult"
        >
          本次导入结果
        </el-button>
        <el-button v-if="canImport" :icon="History" @click="recordsVisible = true">
          导入记录
        </el-button>
      </div>
    </div>

    <div class="mc-filter-bar">
      <el-form inline @submit.prevent="handleSearch">
        <el-form-item label="状态">
          <el-select v-model="filters.status" class="u-w-140" placeholder="全部状态" clearable>
            <el-option
              v-for="opt in statusOptions"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :icon="Search" :loading="loading" @click="handleSearch">
            查询
          </el-button>
          <el-button @click="handleReset">重置筛选</el-button>
        </el-form-item>
      </el-form>
    </div>

    <div class="mc-card">
      <div class="mc-card__head">
        <span class="mc-card__title">学期列表</span>
        <span class="semester-management__total">共 {{ total }} 条</span>
      </div>
      <div class="mc-card__body">
        <el-table
          v-loading="loading"
          class="u-w-full"
          :data="list"
          :row-class-name="rowClassName"
          stripe
        >
          <el-table-column prop="name" label="学期名称" min-width="120" />
          <el-table-column label="所属学校" min-width="110">
            <template #default="{ row }">{{ row.schoolName ?? '-' }}</template>
          </el-table-column>
          <el-table-column label="起止日期" width="200">
            <template #default="{ row }">
              <span class="semester-management__date-range">{{
                dateRangeText(row as SemesterListItem)
              }}</span>
            </template>
          </el-table-column>
          <!-- 4 个汉字 + 单元格内边距需要 84px，72px 会在 1024 宽下折成「当前学 / 期」 -->
          <el-table-column label="当前学期" width="84" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.isCurrent === 1" type="success" size="small">当前</el-tag>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="72" align="center">
            <template #default="{ row }">
              <el-tag :type="statusInfo(row.status)?.tag ?? 'info'" size="small">
                {{ statusInfo(row.status)?.label ?? row.statusLabel ?? '-' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="创建时间" width="145">
            <template #default="{ row }">
              {{ row.createdAt ? formatDateTime(row.createdAt) : '-' }}
            </template>
          </el-table-column>
          <el-table-column label="操作" width="240" align="center" fixed="right">
            <template #default="{ row }">
              <RowActions>
                <el-button
                  v-if="row.isCurrent !== 1"
                  text
                  type="primary"
                  size="small"
                  @click="handleSetCurrent(row as SemesterListItem)"
                >
                  设为当前
                </el-button>
                <el-button
                  text
                  type="primary"
                  size="small"
                  @click="openEdit(row as SemesterListItem)"
                >
                  编辑
                </el-button>
                <el-button
                  text
                  type="primary"
                  size="small"
                  @click="handleToggleStatus(row as SemesterListItem)"
                >
                  {{ row.status === 1 ? '禁用' : '启用' }}
                </el-button>
              </RowActions>
            </template>
          </el-table-column>
          <template #empty>
            <EmptyState text="暂无学期数据" compact />
          </template>
        </el-table>

        <div class="semester-management__pagination">
          <el-pagination
            :current-page="page"
            :page-size="perPage"
            :total="total"
            layout="total, prev, pager, next"
            @current-change="handlePageChange"
          />
        </div>
      </div>
    </div>

    <!-- 新增/编辑学期弹窗 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px">
      <el-form label-width="90px">
        <el-form-item label="学期名称" required>
          <el-input
            v-model="form.name"
            placeholder="如 2025-2026 第一学期"
            maxlength="50"
            show-word-limit
          />
        </el-form-item>
        <el-form-item label="起止日期" required>
          <DateRangePicker
            v-model="form.dateRange"
            class="u-w-full"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="dialogSaving" @click="dialogVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="dialogSaving"
          :disabled="dialogSaving"
          @click="handleSave"
        >
          保存
        </el-button>
      </template>
    </el-dialog>

    <!-- 导入学期弹窗 -->
    <el-dialog v-model="importDialogVisible" title="导入学期" width="480px">
      <el-form label-width="90px">
        <el-form-item label="导入模板">
          <el-button :icon="Download" plain @click="handleTemplateDownload">下载模板</el-button>
        </el-form-item>
        <el-form-item label="学期文件" required>
          <el-upload
            ref="semesterUploadRef"
            class="u-w-full"
            drag
            :auto-upload="false"
            :limit="1"
            :on-change="handleFileChange"
            :on-remove="handleFileRemove"
            accept=".xlsx"
          >
            <div class="semester-management__upload">
              <Upload :size="32" class="semester-management__upload-icon" />
              <p class="semester-management__upload-title">拖拽文件到此处，或点击选择</p>
              <p class="semester-management__upload-desc">仅支持 .xlsx 格式</p>
            </div>
          </el-upload>
        </el-form-item>
        <el-form-item label="覆盖已存在">
          <el-switch v-model="importOverwrite" />
          <span class="semester-management__hint">开启后已存在的同名学期将被覆盖</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="importing" @click="importDialogVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="importing"
          :disabled="importing"
          @click="handleSubmitImport"
        >
          开始导入
        </el-button>
      </template>
    </el-dialog>

    <!-- 导入结果弹窗 -->
    <el-dialog v-model="resultDialogVisible" title="本次导入结果" width="640px">
      <template v-if="importResult">
        <el-descriptions :column="3" border>
          <el-descriptions-item label="总记录">{{ importResult.totalCount }}</el-descriptions-item>
          <el-descriptions-item label="成功">{{ importResult.successCount }}</el-descriptions-item>
          <el-descriptions-item label="失败">{{ importResult.failCount }}</el-descriptions-item>
        </el-descriptions>
        <div class="semester-management__result-section">
          <p class="semester-management__result-title">
            失败明细（{{ importResult.failures.length }} 条）
          </p>
          <el-table
            v-if="importResult.failures.length"
            class="u-w-full"
            :data="importResult.failures"
            stripe
            max-height="360"
          >
            <el-table-column prop="row" label="行号" width="90" align="center" />
            <el-table-column prop="name" label="名称" min-width="140" show-overflow-tooltip />
            <el-table-column prop="reason" label="失败原因" min-width="240" show-overflow-tooltip />
          </el-table>
          <el-empty v-else description="无失败明细" :image-size="72" />
        </div>
      </template>
      <el-empty v-else description="暂无导入结果" :image-size="72" />
    </el-dialog>

    <!-- 学期导入历史（按批次查询，可查看失败明细） -->
    <SemesterImportRecords v-model="recordsVisible" />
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

.semester-management {
  &__date-range {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  &__total {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  &__pagination {
    margin-top: $spacing-lg;
    display: flex;
    justify-content: flex-end;
  }

  &__result-section {
    margin-top: $spacing-md;
  }

  &__result-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    margin: 0 0 $spacing-sm;
  }

  &__upload {
    padding: $spacing-lg;
    text-align: center;

    &-icon {
      color: var(--el-color-primary);
      margin-bottom: 8px;
    }

    &-title {
      font-size: 14px;
      color: var(--el-text-color-primary);
      margin-bottom: 4px;
    }

    &-desc {
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }

  &__hint {
    margin-left: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}

:deep(.semester-management__row-current) {
  background-color: var(--el-color-primary-light-9);
}
</style>
