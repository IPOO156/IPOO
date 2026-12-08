<script setup lang="ts">
/**
 * OrgOverview - 统计组织下钻（数据中心 → 统计下钻）
 *
 * 对接 GET /admin/statistics/overview：按学院 → 专业 → 班级逐级下钻，
 * 展示各下级组织的学生数、档案数、获奖数、平均绩点与实践档案数。
 * 点击行进入下一级，面包屑可回到任一层级。
 */
import type { OrgOverviewRow, OrgOverviewStatistics, SemesterItem } from '@/shared/types/teacher'
import { ChevronRight, RefreshCw } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { getAdminStatisticsOverview, getSemesters } from '@/shared/api/teacher-api'
import { useFirstLoadStagger } from '@/shared/composables/useFirstLoadStagger'

interface DrillCrumb {
  /** 请求参数：本层展示的组织维度（后端按此决定返回哪一级） */
  scopeType: number
  scopeId?: number
  /** 本层表格实际展示的子级维度，用于标题与是否可继续下钻 */
  rowType: number
  name: string
}

const SCOPE_LABELS: Record<number, string> = {
  1: '学校',
  2: '学院',
  3: '专业',
  4: '班级',
  6: '年级',
}
/**
 * 后端约定：scopeType 是本层要展示的组织维度，scopeId 非空时返回该节点的下一级。
 * 因此各层级请求参数为：
 *   全校   { scopeType: 2 }           → 学院列表
 *   学院 X { scopeType: 2, scopeId: X } → 专业列表
 *   专业 Y { scopeType: 3, scopeId: Y } → 班级列表
 *   班级 Z { scopeType: 4, scopeId: Z } → 该班自身
 * 不能直接把「下一级类型」当 scopeType，否则会跳过专业层级。
 */
const ORG_CLASS = 4

const semesters = ref<SemesterItem[]>([])
const semesterId = ref<number | undefined>(undefined)
const loading = ref(false)
const data = ref<OrgOverviewStatistics | null>(null)
const crumbs = ref<DrillCrumb[]>([{ scopeType: 2, rowType: 2, name: '全校' }])
const staggerActive = useFirstLoadStagger(() => data.value?.rows.length ?? 0)

const current = computed(() => crumbs.value[crumbs.value.length - 1])
const canDrill = computed(() => current.value.rowType < ORG_CLASS)
const rows = computed(() => data.value?.rows ?? [])

async function loadSemesters() {
  try {
    semesters.value = await getSemesters()
    if (semesterId.value == null) {
      semesterId.value = semesters.value.find((s) => s.isCurrent === 1)?.value
    }
  } catch {
    semesters.value = []
  }
}

async function load() {
  loading.value = true
  try {
    data.value = await getAdminStatisticsOverview({
      semesterId: semesterId.value,
      scopeType: current.value.scopeType,
      scopeId: current.value.scopeId,
    })
  } catch {
    data.value = null
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  // 切换学期后回到全校层级，避免停留在上一学期的组织节点
  crumbs.value = [{ scopeType: 2, rowType: 2, name: '全校' }]
  void load()
}

function drillInto(row: OrgOverviewRow) {
  const { rowType } = current.value
  // 班级列表已是最后一层，不再下钻（避免点出只含自身一行的重复列表）
  if (rowType >= ORG_CLASS) return
  // 当前行就是下一级的组织：用「本层维度 + 该行 id」请求其子级
  crumbs.value.push({
    scopeType: rowType,
    scopeId: row.orgId,
    rowType: rowType + 1,
    name: row.orgName,
  })
  void load()
}

function handleRowClick(row: OrgOverviewRow) {
  if (canDrill.value) drillInto(row)
}

function goCrumb(index: number) {
  if (index === crumbs.value.length - 1) return
  crumbs.value = crumbs.value.slice(0, index + 1)
  void load()
}

function fmt(value: number | null | undefined, digits = 2): string {
  if (value == null) return '-'
  return Number(value).toFixed(digits)
}

/** 计数列：null 显示为 -，避免把「无数据」误示为 0 */
function fmtCount(value: number | null | undefined): string {
  return value == null ? '-' : String(value)
}

onMounted(async () => {
  await loadSemesters()
  void load()
})
</script>

<template>
  <div class="mc-page org-overview page-enter" :class="{ 'is-stagger-armed': staggerActive }">
    <div class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">统计下钻</h2>
        <p class="mc-page-head__desc">
          按学院、专业、班级逐级查看档案与成果汇总，点击组织行可继续下钻。
        </p>
      </div>
      <div class="mc-page-head__actions">
        <el-button :icon="RefreshCw" :loading="loading" @click="load">刷新</el-button>
      </div>
    </div>

    <div class="mc-filter-bar">
      <el-form inline @submit.prevent="handleSearch">
        <el-form-item label="学期">
          <el-select v-model="semesterId" class="u-w-200" clearable placeholder="当前学期">
            <el-option v-for="s in semesters" :key="s.value" :label="s.label" :value="s.value" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="handleSearch">查询</el-button>
        </el-form-item>
      </el-form>
    </div>

    <div class="org-overview__crumbs">
      <template v-for="(crumb, index) in crumbs" :key="`${crumb.scopeType}-${crumb.scopeId ?? 0}`">
        <el-button
          v-if="index < crumbs.length - 1"
          text
          type="primary"
          size="small"
          @click="goCrumb(index)"
        >
          {{ crumb.name }}
        </el-button>
        <span v-else class="org-overview__crumb-current">{{ crumb.name }}</span>
        <ChevronRight v-if="index < crumbs.length - 1" :size="14" class="org-overview__crumb-sep" />
      </template>
      <el-tag v-if="data?.cacheHit === true" size="small" type="info" class="org-overview__cache">
        缓存数据
      </el-tag>
    </div>

    <div class="mc-card">
      <div class="mc-card__head">
        <span class="mc-card__title">{{ SCOPE_LABELS[current.rowType] ?? '组织' }}汇总</span>
        <span v-if="canDrill" class="org-overview__hint">点击组织行可下钻</span>
      </div>
      <div class="mc-card__body">
        <el-table
          v-loading="loading"
          class="u-w-full"
          :data="rows"
          stripe
          :row-class-name="() => (canDrill ? 'org-overview__row-clickable' : '')"
          @row-click="handleRowClick"
        >
          <el-table-column prop="orgName" label="组织" min-width="160" fixed />
          <el-table-column label="学生数" width="100" align="center">
            <template #default="{ row }">{{ fmtCount(row.studentCount) }}</template>
          </el-table-column>
          <el-table-column label="档案数" width="100" align="center">
            <template #default="{ row }">{{ fmtCount(row.archiveCount) }}</template>
          </el-table-column>
          <el-table-column label="获奖数" width="100" align="center">
            <template #default="{ row }">{{ fmtCount(row.awardCount) }}</template>
          </el-table-column>
          <el-table-column label="实践档案" width="110" align="center">
            <template #default="{ row }">{{ fmtCount(row.practiceCount) }}</template>
          </el-table-column>
          <el-table-column label="平均绩点" width="110" align="center">
            <template #default="{ row }">{{ fmt(row.avgGpa) }}</template>
          </el-table-column>
          <el-table-column label="平均分" width="110" align="center">
            <template #default="{ row }">{{ fmt(row.avgScore, 1) }}</template>
          </el-table-column>
          <el-table-column label="热门兴趣" min-width="220">
            <template #default="{ row }">
              <template v-if="row.topInterests?.length">
                <el-tag
                  v-for="tag in row.topInterests"
                  :key="tag"
                  size="small"
                  type="info"
                  class="org-overview__interest"
                >
                  {{ tag }}
                </el-tag>
              </template>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <template #empty>
            <el-empty description="当前范围暂无可下钻的组织数据" :image-size="72" />
          </template>
        </el-table>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.is-stagger-armed {
  :deep(.el-table) {
    --mc-row-duration: 0.32s;
    --mc-row-delay: 0.04s;
    --mc-row-offset: 60px;
    --mc-row-easing: #{$ease-out-cubic};
  }

  @include table-row-staggered(20);
}

.org-overview {
  &__crumbs {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-bottom: $spacing-sm;
  }

  &__crumb-current {
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__crumb-sep {
    color: var(--el-text-color-placeholder);
  }

  &__cache {
    margin-left: $spacing-sm;
  }

  &__hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__interest {
    margin-right: 4px;
  }
}

:deep(.org-overview__row-clickable) {
  cursor: pointer;
}
</style>
