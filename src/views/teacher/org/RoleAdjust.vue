<script setup lang="ts">
/**
 * RoleAdjust - 管理权限 · 职位调整
 *
 * 对接后端：
 *  - GET /admin/users（按 roleCode=teacher 解析 roleId）拉取教师账号列表
 *  - PUT /admin/users/{id}/roles 覆盖式调整角色（roleId 统一从 GET /admin/roles 按 code 解析）
 *
 * 账号类型与后端角色码严格对齐（admin / teacher），前端不再暴露"审核员"开关——
 * 审核能力由管理员在"审批流程 → 步骤配置"里直接选择哪个角色可以审核。
 */
import type { ScopeConfigItem, UserListItem } from '@/shared/types/teacher'
import { ElMessage } from 'element-plus'
import { RefreshCw, Search } from 'lucide-vue-next'
import { onMounted, reactive, ref } from 'vue'
import {
  getUserDetail,
  listAllClasses,
  listAllRoles,
  listColleges,
  listMajors,
  listUsers,
  updateUserRoles,
  updateUserScopes,
} from '@/shared/api/teacher-api'

import { useFirstLoadStagger } from '@/shared/composables/useFirstLoadStagger'

const props = defineProps<{ embed?: boolean }>()

const ROLE_LABELS: Record<string, string> = {
  admin: '管理员',
  teacher: '教师',
}

/** 角色编码 → roleId（来自 GET /admin/roles），避免线上角色 id 与种子不一致 */
const roleIdByCode = ref<Record<string, number>>({})
/** 教师角色 id：教师列表按该 id 查询，未解析成功时不发起查询（避免查出全量用户） */
const teacherRoleId = ref<number | null>(null)

const loading = ref(false)
const users = ref<UserListItem[]>([])
// 首次拿到非空账号后只播一次，翻页 / 筛选改变行数不会重播
const staggerActive = useFirstLoadStagger(() => users.value.length)
const total = ref(0)
const page = ref(1)
const perPage = ref(10)
const search = reactive({ keyword: '' })

async function init() {
  try {
    const roles = await listAllRoles()
    roleIdByCode.value = Object.fromEntries(roles.map((r) => [r.roleCode, r.roleId]))
    teacherRoleId.value = roleIdByCode.value.teacher ?? null
  } catch {
    roleIdByCode.value = {}
    teacherRoleId.value = null
  }
  if (teacherRoleId.value == null) {
    users.value = []
    total.value = 0
    ElMessage.error('未获取到教师角色信息，请刷新后重试')
    return
  }
  await load()
}

async function load() {
  if (teacherRoleId.value == null) {
    users.value = []
    total.value = 0
    return
  }
  loading.value = true
  try {
    const res = await listUsers({
      roleId: teacherRoleId.value,
      keyword: search.keyword || undefined,
      page: page.value,
      per_page: perPage.value,
    })
    users.value = res.list
    total.value = res.total
  } catch {
    users.value = []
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
  search.keyword = ''
  page.value = 1
  void load()
}

function handlePageChange(p: number) {
  page.value = p
  void load()
}

function handleSizeChange(size: number) {
  perPage.value = size
  page.value = 1
  void load()
}

/** 从后端 roles 编码推断当前角色（admin 或 teacher） */
function currentRoleOf(row: UserListItem): string {
  if (row.roles?.includes('admin')) return 'admin'
  return 'teacher'
}

/** 根据 roles 组合出展示给用户的职位文本（简化：admin → 管理员，其余 → 教师） */
function displayTitleOf(row: UserListItem): string {
  if (row.roles?.includes('admin')) return '管理员'
  return '教师'
}

// ── 调整职位弹窗 ──
const roleDialogVisible = ref(false)
const roleSaving = ref(false)
const targetRole = ref('teacher')
const currentUser = ref<UserListItem | null>(null)

function openRoleDialog(row: UserListItem) {
  currentUser.value = row
  targetRole.value = currentRoleOf(row)
  roleDialogVisible.value = true
}

async function handleSaveRole() {
  if (!currentUser.value) return
  roleSaving.value = true
  try {
    if (targetRole.value !== currentRoleOf(currentUser.value)) {
      const targetRoleId = roleIdByCode.value[targetRole.value]
      if (targetRoleId == null) {
        ElMessage.error('未获取到角色信息，请刷新后重试')
        return
      }
      await updateUserRoles(currentUser.value.userId, [targetRoleId])
      ElMessage.success(`已将「${currentUser.value.name}」调整为${ROLE_LABELS[targetRole.value]}`)
    } else {
      ElMessage.info('角色未变更')
    }
    roleDialogVisible.value = false
    void load()
  } catch {
    /* 拦截器已提示 */
  } finally {
    roleSaving.value = false
  }
}

// ── 数据范围配置 ──
const scopeDialogVisible = ref(false)
const scopeLoading = ref(false)
const scopeSaving = ref(false)
const scopeUser = ref<UserListItem | null>(null)
const scopeForm = reactive({
  collegeIds: [] as number[],
  majorIds: [] as number[],
  classIds: [] as number[],
})

// 可配置范围来自本校组织架构，而非登录者自身 scopes：
// 管理员默认只有校级 scope，若从 scopes 取值会导致学院/专业/班级下拉全空。
interface ScopeOption {
  scopeId: number
  scopeName: string
}
const collegeOptions = ref<ScopeOption[]>([])
const majorOptions = ref<ScopeOption[]>([])
const classOptions = ref<ScopeOption[]>([])

async function loadScopeOptions() {
  try {
    const colleges = await listColleges()
    collegeOptions.value = colleges.map((c) => ({ scopeId: c.collegeId, scopeName: c.collegeName }))
  } catch {
    collegeOptions.value = []
  }
  try {
    const majors = await listMajors()
    majorOptions.value = majors.map((m) => ({ scopeId: m.majorId, scopeName: m.majorName }))
  } catch {
    majorOptions.value = []
  }
  try {
    const classes = await listAllClasses()
    classOptions.value = classes.map((c) => ({
      scopeId: c.classId,
      scopeName: c.grade ? `${c.grade}级 · ${c.className}` : c.className,
    }))
  } catch {
    classOptions.value = []
  }
}

async function openScopeDialog(row: UserListItem) {
  scopeUser.value = row
  scopeForm.collegeIds = []
  scopeForm.majorIds = []
  scopeForm.classIds = []
  scopeDialogVisible.value = true
  scopeLoading.value = true
  try {
    const detail = await getUserDetail(row.userId)
    scopeForm.collegeIds = (detail.scopes ?? [])
      .filter((s) => s.scopeType === 2)
      .map((s) => s.scopeId)
    scopeForm.majorIds = (detail.scopes ?? [])
      .filter((s) => s.scopeType === 3)
      .map((s) => s.scopeId)
    scopeForm.classIds = (detail.scopes ?? [])
      .filter((s) => s.scopeType === 4)
      .map((s) => s.scopeId)
  } catch {
    /* 拦截器已提示 */
  } finally {
    scopeLoading.value = false
  }
}

async function handleSaveScope() {
  if (!scopeUser.value) return
  const scopes: ScopeConfigItem[] = [
    ...scopeForm.collegeIds.map((id) => ({ scopeType: 2, scopeId: id })),
    ...scopeForm.majorIds.map((id) => ({ scopeType: 3, scopeId: id })),
    ...scopeForm.classIds.map((id) => ({ scopeType: 4, scopeId: id })),
  ]
  scopeSaving.value = true
  try {
    await updateUserScopes(scopeUser.value.userId, scopes)
    ElMessage.success('数据范围已更新')
    scopeDialogVisible.value = false
  } catch {
    /* 拦截器已提示 */
  } finally {
    scopeSaving.value = false
  }
}

onMounted(() => {
  void loadScopeOptions()
  void init()
})
</script>

<template>
  <div class="mc-page" :class="{ 'is-stagger-armed': staggerActive }">
    <div v-if="!props.embed" class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">教师职位调整</h2>
        <p class="mc-page-head__desc">
          将教师角色调整为管理员或教师。审核能力由管理员在"审批流程 → 步骤配置"里
          指定哪个角色可以审核，前端职位调整不暴露独立的审核开关。
        </p>
      </div>
      <div class="mc-page-head__actions">
        <el-button :icon="RefreshCw" :loading="loading" @click="handleReset">刷新</el-button>
      </div>
    </div>

    <div class="mc-filter-bar">
      <el-form inline @submit.prevent="handleSearch">
        <el-form-item label="关键词">
          <el-input
            v-model="search.keyword"
            class="u-w-180"
            placeholder="教师姓名 / 工号"
            clearable
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :icon="Search" :loading="loading" @click="handleSearch">
            查询
          </el-button>
          <el-button @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
    </div>

    <div class="mc-card">
      <div class="mc-card__head">
        <span class="mc-card__title">教师列表</span>
        <span class="role-adjust__total">共 {{ total }} 条</span>
      </div>
      <div class="mc-card__body">
        <el-table v-loading="loading" class="u-w-full" :data="users" max-height="600">
          <el-table-column type="index" label="序号" width="56" align="right" />
          <el-table-column prop="userNo" label="工号" width="128" class-name="col-secondary" />
          <el-table-column label="姓名" width="112" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="col-primary">{{ row.name }}</span>
            </template>
          </el-table-column>
          <el-table-column
            label="当前职位"
            width="170"
            class-name="col-secondary"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ displayTitleOf(row as UserListItem) }}</template>
          </el-table-column>
          <el-table-column
            label="所属学院"
            min-width="160"
            show-overflow-tooltip
            class-name="col-secondary"
          >
            <template #default="{ row }">{{ row.departmentPath ?? '-' }}</template>
          </el-table-column>
          <el-table-column label="状态" width="88">
            <template #default="{ row }">
              <el-tag :type="row.status === 1 ? 'success' : 'danger'" size="small">
                {{ row.statusLabel }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="176" align="right" fixed="right">
            <template #default="{ row }">
              <el-button
                text
                type="primary"
                size="small"
                @click="openRoleDialog(row as UserListItem)"
              >
                调整职位
              </el-button>
              <el-button
                text
                type="primary"
                size="small"
                @click="openScopeDialog(row as UserListItem)"
              >
                配置范围
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="role-adjust__pagination">
          <el-pagination
            :current-page="page"
            :page-size="perPage"
            :total="total"
            :page-sizes="[10, 20, 50]"
            layout="total, sizes, prev, pager, next"
            @current-change="handlePageChange"
            @size-change="handleSizeChange"
          />
        </div>
      </div>
    </div>

    <el-dialog
      v-model="roleDialogVisible"
      title="调整职位"
      width="420px"
      @close="currentUser = null"
    >
      <el-form label-width="80px">
        <el-form-item label="教师">
          <span>{{ currentUser?.name }}（{{ currentUser?.userNo }}）</span>
        </el-form-item>
        <el-form-item label="角色" required>
          <el-radio-group v-model="targetRole">
            <el-radio value="admin">管理员</el-radio>
            <el-radio value="teacher">教师</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="roleDialogVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="roleSaving"
          :disabled="roleSaving"
          @click="handleSaveRole"
        >
          确认调整
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="scopeDialogVisible"
      title="配置数据范围"
      width="520px"
      @close="scopeUser = null"
    >
      <el-form v-loading="scopeLoading" label-width="80px">
        <el-form-item label="教师">
          <span>{{ scopeUser?.name }}（{{ scopeUser?.userNo }}）</span>
        </el-form-item>
        <el-form-item label="学院">
          <el-select
            v-model="scopeForm.collegeIds"
            class="u-w-full"
            multiple
            filterable
            collapse-tags
            placeholder="选择学院"
          >
            <el-option
              v-for="c in collegeOptions"
              :key="c.scopeId"
              :label="c.scopeName ?? `学院 ${c.scopeId}`"
              :value="c.scopeId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="专业">
          <el-select
            v-model="scopeForm.majorIds"
            class="u-w-full"
            multiple
            filterable
            collapse-tags
            placeholder="选择专业"
          >
            <el-option
              v-for="m in majorOptions"
              :key="m.scopeId"
              :label="m.scopeName ?? `专业 ${m.scopeId}`"
              :value="m.scopeId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="班级">
          <el-select
            v-model="scopeForm.classIds"
            class="u-w-full"
            multiple
            filterable
            collapse-tags
            placeholder="选择班级"
          >
            <el-option
              v-for="cl in classOptions"
              :key="cl.scopeId"
              :label="cl.scopeName ?? `班级 ${cl.scopeId}`"
              :value="cl.scopeId"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="scopeDialogVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="scopeSaving"
          :disabled="scopeSaving"
          @click="handleSaveScope"
        >
          保存
        </el-button>
      </template>
    </el-dialog>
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

.role-adjust {
  &__total {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  &__pagination {
    margin-top: $spacing-lg;
    display: flex;
    justify-content: flex-end;
  }
}
</style>
