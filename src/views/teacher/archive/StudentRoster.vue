<script setup lang="ts">
import type { SemesterItem, TeacherStudentListItem } from '@/shared/types/teacher'
import { RefreshCw, Search, UserRound } from 'lucide-vue-next'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import { getSemesters, listTeacherStudents } from '@/shared/api/teacher-api'
import { scopeCascade, useScopeFilter } from '@/shared/composables/useScopeFilter'

/**
 * StudentRoster - 学生花名册（教师端）
 *
 * 数据来源：GET /teacher/students（按 role_scopes 限制范围）。
 * 与「学生档案」页的区别：档案页以“档案记录”为中心，只有提交过档案的学生才会出现；
 * 本页以“学生”为中心，未提交任何档案的学生也能被教师看到，并显示当前 GPA 与档案计数。
 */
defineOptions({ name: 'StudentRoster' })

const router = useRouter()
const { colleges, majors, classes } = useScopeFilter()

const semesters = ref<SemesterItem[]>([])
const loadingSemesters = ref(false)

const DIMENSION_ORG_TYPE: Record<string, number | undefined> = {
  全部: undefined,
  学院: 2,
  专业: 3,
  班级: 4,
}

const dimension = ref('全部')
const cascade = computed(() => scopeCascade(DIMENSION_ORG_TYPE[dimension.value]))

const filters = reactive({
  semesterId: undefined as number | undefined,
  collegeId: undefined as number | undefined,
  majorId: undefined as number | undefined,
  classId: undefined as number | undefined,
  grade: '',
  keyword: '',
})

const loading = ref(false)
const list = ref<TeacherStudentListItem[]>([])
const total = ref(0)
const page = ref(1)
const perPage = ref(20)

function buildScopeParams(): { scopeType?: number; scopeId?: number } {
  if (dimension.value === '学院') {
    return filters.collegeId ? { scopeType: 2, scopeId: filters.collegeId } : {}
  }
  if (dimension.value === '专业') {
    return filters.majorId ? { scopeType: 3, scopeId: filters.majorId } : {}
  }
  if (dimension.value === '班级') {
    return filters.classId ? { scopeType: 4, scopeId: filters.classId } : {}
  }
  return {}
}

async function loadList() {
  loading.value = true
  try {
    const res = await listTeacherStudents({
      ...buildScopeParams(),
      semesterId: filters.semesterId,
      grade: filters.grade.trim() || undefined,
      keyword: filters.keyword.trim() || undefined,
      page: page.value,
      per_page: perPage.value,
    })
    list.value = res.list ?? []
    total.value = res.total ?? list.value.length
  } catch {
    list.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  page.value = 1
  void loadList()
}

function handleReset() {
  dimension.value = '全部'
  filters.semesterId = undefined
  filters.collegeId = undefined
  filters.majorId = undefined
  filters.classId = undefined
  filters.grade = ''
  filters.keyword = ''
  page.value = 1
  void loadList()
}

function handleDimensionChange() {
  filters.collegeId = undefined
  filters.majorId = undefined
  filters.classId = undefined
}

function handlePageChange(next: number) {
  page.value = next
  void loadList()
}

function handleSizeChange(size: number) {
  perPage.value = size
  page.value = 1
  void loadList()
}

function openStudentArchive(row: TeacherStudentListItem) {
  void router.push(`/teacher/student-detail/${row.userId}`)
}

function formatGpa(value: number | null | undefined): string {
  return typeof value === 'number' ? value.toFixed(2) : '-'
}

onMounted(async () => {
  loadingSemesters.value = true
  try {
    semesters.value = await getSemesters()
    filters.semesterId = semesters.value.find((s) => s.isCurrent === 1)?.value
  } catch {
    semesters.value = []
  } finally {
    loadingSemesters.value = false
  }
  void loadList()
})
</script>

<template>
  <div class="mc-page student-roster page-enter">
    <header class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">学生花名册</h2>
        <p class="mc-page-head__desc">
          按授权范围查看全部学生，未提交档案的学生同样可见；点击行内按钮进入学生成长档案。
        </p>
      </div>
    </header>

    <section class="mc-card student-roster__filters">
      <div class="mc-card__body">
        <el-form inline class="student-roster__form" @submit.prevent="handleSearch">
          <el-form-item label="范围">
            <el-select v-model="dimension" class="u-w-110" @change="handleDimensionChange">
              <el-option label="全部" value="全部" />
              <el-option label="学院" value="学院" />
              <el-option label="专业" value="专业" />
              <el-option label="班级" value="班级" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="cascade.college" label="学院">
            <el-select v-model="filters.collegeId" clearable placeholder="全部学院" class="u-w-170">
              <el-option v-for="c in colleges" :key="c.id" :label="c.name" :value="c.id" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="cascade.major" label="专业">
            <el-select v-model="filters.majorId" clearable placeholder="全部专业" class="u-w-170">
              <el-option v-for="m in majors" :key="m.id" :label="m.name" :value="m.id" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="cascade.class" label="班级">
            <el-select v-model="filters.classId" clearable placeholder="全部班级" class="u-w-170">
              <el-option v-for="c in classes" :key="c.id" :label="c.name" :value="c.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="学期">
            <el-select
              v-model="filters.semesterId"
              clearable
              placeholder="全部学期"
              class="u-w-180"
              :loading="loadingSemesters"
            >
              <el-option v-for="s in semesters" :key="s.value" :label="s.label" :value="s.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="年级">
            <el-input v-model="filters.grade" clearable placeholder="如 2023级" class="u-w-130" />
          </el-form-item>
          <el-form-item label="关键词">
            <el-input v-model="filters.keyword" clearable placeholder="姓名 / 学号" class="u-w-180">
              <template #prefix><Search :size="16" /></template>
            </el-input>
          </el-form-item>
          <el-form-item>
            <el-button type="primary" :icon="Search" @click="handleSearch">查询</el-button>
            <el-button :icon="RefreshCw" @click="handleReset">重置</el-button>
          </el-form-item>
        </el-form>
      </div>
    </section>

    <section class="mc-card student-roster__table">
      <div class="mc-card__head">
        <span class="mc-card__title">
          <UserRound :size="16" />
          学生名单
        </span>
        <span class="student-roster__count">{{ total }} 人</span>
      </div>
      <div class="mc-card__body">
        <el-table v-loading="loading" class="u-w-full" :data="list" max-height="640">
          <el-table-column type="index" label="序号" width="56" align="right" />
          <el-table-column label="学生 / 学号" min-width="170">
            <template #default="{ row }">
              <div class="student-roster__student">
                <span class="student-roster__name">{{ row.name ?? '-' }}</span>
                <span class="student-roster__no">{{ row.studentNo ?? '-' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="性别" width="70">
            <template #default="{ row }">{{ row.genderLabel ?? '-' }}</template>
          </el-table-column>
          <el-table-column prop="collegeName" label="学院" min-width="140">
            <template #default="{ row }">{{ row.collegeName ?? '-' }}</template>
          </el-table-column>
          <el-table-column prop="majorName" label="专业" min-width="140">
            <template #default="{ row }">{{ row.majorName ?? '-' }}</template>
          </el-table-column>
          <el-table-column prop="className" label="班级" min-width="130">
            <template #default="{ row }">{{ row.className ?? '-' }}</template>
          </el-table-column>
          <el-table-column prop="grade" label="年级" width="90">
            <template #default="{ row }">{{ row.grade ?? '-' }}</template>
          </el-table-column>
          <el-table-column label="当前 GPA" width="100" align="right">
            <template #default="{ row }">
              <span class="mc-num">{{ formatGpa(row.currentGpa) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="已通过档案" width="100" align="right">
            <template #default="{ row }">
              <span class="mc-num">{{ row.approvedArchiveCount ?? 0 }}</span>
            </template>
          </el-table-column>
          <el-table-column label="待审批" width="90" align="right">
            <template #default="{ row }">
              <span class="mc-num">{{ row.pendingArchiveCount ?? 0 }}</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="110" align="right" fixed="right">
            <template #default="{ row }">
              <el-button
                text
                type="primary"
                size="small"
                @click="openStudentArchive(row as TeacherStudentListItem)"
              >
                查看档案
              </el-button>
            </template>
          </el-table-column>
          <template #empty>
            <el-empty description="当前筛选条件下没有学生" :image-size="72" />
          </template>
        </el-table>
        <div class="student-roster__pagination">
          <el-pagination
            :current-page="page"
            :page-size="perPage"
            :page-sizes="[10, 20, 50]"
            :total="total"
            layout="total, sizes, prev, pager, next"
            @current-change="handlePageChange"
            @size-change="handleSizeChange"
          />
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.student-roster {
  &__form {
    :deep(.el-form-item) {
      margin-bottom: 0;
    }
  }

  &__count {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  &__student {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__name {
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__no {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__pagination {
    display: flex;
    justify-content: flex-end;
    margin-top: 16px;
  }
}
</style>
