<script setup lang="ts">
/**
 * RoleAdd - 管理权限 · 新增账号
 *
 * 对接后端 POST /admin/users 创建管理员 / 教师 / 学生账号。
 *
 * 账号类型 radio 与后端角色码严格对齐（admin / teacher / student 三种）；
 * 后端角色表里没有"审核员"这个角色码——审核能力由审批流程节点配置里决定
 * 哪个角色可以审核（见"审批流程"页的步骤配置）。前端不再暴露审核相关开关。
 *
 * schoolId 取登录者 /auth/me 的 schoolId；学院下拉取本校组织架构（GET /admin/colleges），
 * 不再依赖登录者自身的授权范围，否则只有校级 scope 的管理员无法选择学院。
 * 学生需指定班级（后端 UserManageService.createUser：roleCodes 含 student 时
 * classId 必填，缺则报「学生角色必须指定班级ID」）。
 *
 * roleIds 按**角色编码**解析（GET /admin/roles），后端按角色码判定身份。
 * 任一编码在 /admin/roles 里找不到即视为解析失败，直接提示刷新，不再猜测 id。
 */
import { ElMessage } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'

import { createUser, listAllClasses, listAllRoles, listColleges } from '@/shared/api/teacher-api'
import { useTeacherMe } from '@/shared/composables/useTeacherMe'

const props = defineProps<{ embed?: boolean }>()

const { me } = useTeacherMe()

/** 账号类型 → 后端角色编码（与 /admin/roles 下发的 roleCode 严格对齐） */
const ROLE_CODES: Record<string, string[]> = {
  admin: ['admin'],
  teacher: ['teacher'],
  student: ['student'],
}

const ROLE_LABELS: Record<string, string> = {
  admin: '管理员',
  teacher: '教师',
  student: '学生',
}

/** 角色编码 → roleId（来自 GET /admin/roles） */
const roleIdByCode = ref<Record<string, number>>({})

/** 班级列表（学生账号必选；classId 写入 student_profiles.class_id） */
const classes = ref<{ classId: number; className: string; grade: string }[]>([])

const form = reactive({
  userNo: '',
  name: '',
  password: '',
  confirmPassword: '',
  role: 'admin' as string,
  collegeId: undefined as number | undefined,
  classId: undefined as number | undefined,
  email: '',
  phone: '',
})

/** 学院下拉：取本校全部学院，管理员即使只有校级 scope 也能创建教师账号 */
const colleges = ref<{ id: number; name: string }[]>([])

const submitting = ref(false)

/** 班级下拉展示：带年级便于同名班级区分（如「2024级 · 计科2401班」） */
function classLabel(row: { className: string; grade: string }): string {
  return row.grade ? `${row.grade}级 · ${row.className}` : row.className
}

/** 按角色编码解析 roleIds；任一编码在 /admin/roles 里找不到即视为解析失败 */
function resolveRoleIds(role: string): number[] | null {
  const codes = ROLE_CODES[role] ?? []
  const ids = codes.map((code) => roleIdByCode.value[code]).filter((id) => id != null)
  return ids.length === codes.length ? ids : null
}

onMounted(async () => {
  try {
    const roles = await listAllRoles()
    roleIdByCode.value = Object.fromEntries(roles.map((r) => [r.roleCode, r.roleId]))
  } catch {
    roleIdByCode.value = {}
  }
  try {
    const list = await listColleges()
    colleges.value = list.map((c) => ({ id: c.collegeId, name: c.collegeName }))
  } catch {
    colleges.value = []
  }
  try {
    const list = await listAllClasses()
    classes.value = list.map((c) => ({
      classId: c.classId,
      className: c.className,
      grade: c.grade ?? '',
    }))
  } catch {
    classes.value = []
  }
})

async function handleAdd() {
  if (!form.userNo.trim() || !form.name.trim()) {
    ElMessage.warning('请填写学号/工号和真实姓名')
    return
  }
  if (!form.password) {
    ElMessage.warning('请填写密码')
    return
  }
  if (form.password.length < 6) {
    ElMessage.warning('密码长度至少 6 位')
    return
  }
  if (form.password !== form.confirmPassword) {
    ElMessage.warning('两次输入的密码不一致')
    return
  }
  if (form.role === 'teacher' && !form.collegeId) {
    ElMessage.warning('教师账号需选择所属学院')
    return
  }
  // 后端对含 student 编码的角色强制要求 classId（写入 student_profiles.class_id）
  if (form.role === 'student' && !form.classId) {
    ElMessage.warning('学生账号需选择所属班级')
    return
  }
  const roleIds = resolveRoleIds(form.role)
  if (!roleIds) {
    ElMessage.error('未获取到角色信息，请刷新后重试')
    return
  }
  const schoolId = me.value?.schoolId
  if (!schoolId) {
    ElMessage.warning('未获取到学校信息，请重新登录')
    return
  }

  submitting.value = true
  try {
    await createUser({
      userNo: form.userNo.trim(),
      name: form.name.trim(),
      password: form.password,
      email: form.email || undefined,
      phone: form.phone || undefined,
      schoolId,
      roleIds,
      collegeId: form.collegeId,
      classId: form.role === 'student' ? form.classId : undefined,
    })
    ElMessage.success(`已创建${ROLE_LABELS[form.role]}账号「${form.name.trim()}」`)
    form.userNo = ''
    form.name = ''
    form.password = ''
    form.confirmPassword = ''
    form.collegeId = undefined
    form.classId = undefined
    form.email = ''
    form.phone = ''
  } catch {
    /* 拦截器已提示 */
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="mc-page">
    <div v-if="!props.embed" class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">新增账号</h2>
        <p class="mc-page-head__desc">
          添加管理员、教师、学生账号，数据写入后端 /admin/users。 账号类型严格对齐后端角色码（admin
          / teacher / student）。 审核能力由管理员在"审批流程 → 步骤配置"里指定哪个角色可以审核，
          创建账号页不暴露独立的审核开关。学生账号需选择所属班级。
        </p>
      </div>
    </div>

    <div class="mc-card">
      <div class="mc-card__head">
        <span class="mc-card__title">账号创建</span>
      </div>
      <div class="mc-card__body">
        <el-form :model="form" label-width="100px" class="role-add__form">
          <el-row :gutter="16">
            <el-col :span="12">
              <el-form-item label="学号 / 工号" required>
                <el-input
                  v-model="form.userNo"
                  maxlength="20"
                  show-word-limit
                  placeholder="学号（学生）或工号（教师/管理员）"
                />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="真实姓名" required>
                <el-input
                  v-model="form.name"
                  maxlength="50"
                  show-word-limit
                  placeholder="真实姓名"
                />
              </el-form-item>
            </el-col>
          </el-row>
          <el-row :gutter="16">
            <el-col :span="12">
              <el-form-item label="密码" required>
                <el-input
                  v-model="form.password"
                  type="password"
                  show-password
                  maxlength="32"
                  placeholder="6-32 位"
                />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="确认密码" required>
                <el-input
                  v-model="form.confirmPassword"
                  type="password"
                  show-password
                  maxlength="32"
                />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item label="账号类型" required>
            <el-radio-group v-model="form.role">
              <el-radio value="admin">管理员</el-radio>
              <el-radio value="teacher">教师</el-radio>
              <el-radio value="student">学生</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item v-if="form.role === 'teacher'" label="所属学院" required>
            <el-select v-model="form.collegeId" class="u-w-full" placeholder="选择学院" clearable>
              <el-option v-for="c in colleges" :key="c.id" :label="c.name" :value="c.id" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="form.role === 'student'" label="所属班级" required>
            <el-select
              v-model="form.classId"
              class="u-w-full"
              placeholder="选择班级"
              filterable
              clearable
            >
              <el-option
                v-for="c in classes"
                :key="c.classId"
                :label="classLabel(c)"
                :value="c.classId"
              />
            </el-select>
            <span class="role-add__hint">
              学生账号必须指定班级：后端会把该班级写入学生档案归属，未选班级无法创建。
            </span>
          </el-form-item>
          <el-row :gutter="16">
            <el-col :span="12">
              <el-form-item label="邮箱">
                <el-input v-model="form.email" maxlength="254" placeholder="邮箱地址" />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="手机">
                <el-input v-model="form.phone" maxlength="11" placeholder="手机号码" />
              </el-form-item>
            </el-col>
          </el-row>
        </el-form>

        <div class="role-add__foot">
          <el-button type="primary" :loading="submitting" @click="handleAdd">提交创建</el-button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.role-add {
  &__form {
    max-width: 720px;
  }
  &__foot {
    margin-top: $spacing-lg;
  }

  &__hint {
    margin-left: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
</style>
