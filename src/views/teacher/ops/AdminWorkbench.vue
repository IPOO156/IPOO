<script setup lang="ts">
import type {
  DashboardStatistics,
  SemesterItem,
  TeacherDashboardOverview,
} from '@/shared/types/teacher'
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Download,
  Info,
  Users,
} from 'lucide-vue-next'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import bannerImage from '@/assets/images/admin-workbench-banner.jpg'

/**
 * AdminWorkbench - 管理员端工作台
 *
 * 按设计稿一比一复刻：欢迎横幅、四张待办卡、优先处理事项、本学期审核进度、
 * 最近审核动态与快捷入口。数据全部取真实接口，无数据时展示 0 或空态，不注入示例数据。
 */
interface Props {
  userName: string
  overview: TeacherDashboardOverview | null
  statistics: DashboardStatistics | null
  semesters: SemesterItem[]
  semesterId?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (event: 'update:semesterId', value: number | undefined): void
}>()

const router = useRouter()

const greeting = computed(() => {
  const hour = new Date().getHours()
  const time =
    hour < 6
      ? '凌晨好'
      : hour < 12
        ? '上午好'
        : hour < 14
          ? '中午好'
          : hour < 18
            ? '下午好'
            : '晚上好'
  return `${time}，${props.userName || '老师'}`
})

const todayText = computed(() => {
  const date = new Date()
  const week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][date.getDay()]
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${week}`
})

const bannerStyle = computed(() => ({
  backgroundImage: `
    linear-gradient(
      90deg,
      rgba(236, 243, 255, 0.99) 0%,
      rgba(238, 245, 255, 0.96) 22%,
      rgba(240, 247, 255, 0.9) 30%,
      rgba(242, 248, 255, 0.78) 38%,
      rgba(245, 250, 255, 0.6) 48%,
      rgba(248, 251, 255, 0.38) 58%,
      rgba(251, 253, 255, 0.16) 68%,
      rgba(255, 255, 255, 0.03) 78%,
      rgba(255, 255, 255, 0) 86%
    ),
    linear-gradient(
      90deg,
      rgba(214, 232, 255, 0) 26%,
      rgba(214, 232, 255, 0.34) 46%,
      rgba(214, 232, 255, 0.14) 64%,
      rgba(214, 232, 255, 0) 80%
    ),
    linear-gradient(
      90deg,
      rgba(236, 243, 255, 0) 52%,
      rgba(236, 243, 255, 0.2) 70%,
      rgba(236, 243, 255, 0.36) 86%,
      rgba(236, 243, 255, 0.48) 100%
    ),
    url(${bannerImage})
  `,
}))

function formatNumber(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(value)
}

function go(path: string) {
  if (router.currentRoute.value.fullPath === path) return
  void router.push(path)
}

/* ── 四张待办卡 ── */
const stats = computed(() => {
  const pending = props.overview?.pendingStats
  return {
    total: pending?.totalPending ?? 0,
    archive: pending?.archivePending ?? 0,
    award: pending?.awardPending ?? 0,
    plan: pending?.careerPlanPending ?? 0,
  }
})

const statCards = computed(() => [
  {
    key: 'pending',
    label: '待我处理',
    value: stats.value.total,
    tone: 'blue',
    path: '/teacher/material-review',
    arrow: true,
  },
  {
    key: 'archive',
    label: '材料审核',
    value: stats.value.archive,
    tone: 'blue',
    path: '/teacher/material-review?tab=pending',
    arrow: false,
  },
  {
    key: 'award',
    label: '获奖审核',
    value: stats.value.award,
    tone: 'green',
    path: '/teacher/material-review?tab=pending',
    arrow: false,
  },
  {
    key: 'plan',
    label: '规划审核',
    value: stats.value.plan,
    tone: 'orange',
    path: '/teacher/material-review?tab=pending',
    arrow: false,
  },
])

/* ── 优先处理事项 ── */
const priorityItems = computed(() => [
  {
    key: 'urgent',
    badge: '紧急',
    tone: 'danger',
    icon: AlertCircle,
    title: '即将超期的审核',
    desc: '请优先处理临期审核任务',
    path: '/teacher/material-review?tab=pending',
  },
  {
    key: 'waiting',
    badge: '提醒',
    tone: 'warning',
    icon: Clock3,
    title: '等待审核的材料',
    desc: `共 ${stats.value.archive} 项材料待审核`,
    path: '/teacher/material-review?tab=pending',
  },
  {
    key: 'new',
    badge: '提示',
    tone: 'info',
    icon: Info,
    title: '今日新增提交',
    desc: '今日新增提交见待审核列表',
    path: '/teacher/material-review?tab=pending',
  },
])

/* ── 本学期审核进度 ── */
const progress = computed(() => {
  const approved = props.statistics?.approvedCount ?? 0
  const total = props.statistics?.archiveCount ?? 0
  if (!total) {
    return { percent: 0, approved, total }
  }
  const percent = Math.max(0, Math.min(100, Math.round((approved / total) * 100)))
  return { percent, approved, total }
})

const ringLength = 2 * Math.PI * 52
const ringOffset = computed(() => ringLength * (1 - progress.value.percent / 100))

const semesterLabel = computed(
  () =>
    props.semesters.find((semester) => semester.value === props.semesterId)?.label ?? '未选择学期',
)

function selectSemester(value: number) {
  emit('update:semesterId', value)
}

/* ── 最近审核动态 ── */
const BUSINESS_NOUN: Record<string, string> = {
  archive: '材料',
  award: '奖项',
  career_plan: '规划材料',
}

const BUSINESS_LABEL: Record<string, string> = {
  archive: '材料审核',
  award: '获奖审核',
  career_plan: '规划审核',
}

interface RecentRow {
  text: string
  meta: string
  tag: string
  tone: 'success' | 'warning' | 'info'
  path: string
}

function actionTag(action: number): { text: string; tone: RecentRow['tone'] } {
  if (action === 1) return { text: '已通过', tone: 'success' }
  if (action === 2) return { text: '已退回', tone: 'warning' }
  if (action === 3) return { text: '已撤回', tone: 'info' }
  if (action === 4) return { text: '已转交', tone: 'info' }
  return { text: '待审核', tone: 'info' }
}

const recentRows = computed<RecentRow[]>(() => {
  const list = props.overview?.recentAudits ?? []
  if (!list.length) return []
  return list.slice(0, 3).map((audit) => {
    const noun = BUSINESS_NOUN[audit.type] ?? '材料'
    const label = BUSINESS_LABEL[audit.type] ?? '材料审核'
    const tag = actionTag(audit.action)
    let text: string
    if (audit.action === 1) text = `${audit.studentName}提交的${noun}已通过`
    else if (audit.action === 2) text = `${audit.studentName}提交的${noun}已退回修改`
    else if (audit.action === 3) text = `${audit.studentName}提交的${noun}已撤回`
    else if (audit.action === 4) text = `${audit.studentName}提交的${noun}已转交`
    else text = `${audit.studentName}提交了新的${noun}`
    return {
      text,
      meta: `${audit.auditedAt ? audit.auditedAt.slice(11, 16) : '—'} · ${label}`,
      tag: tag.text,
      tone: tag.tone,
      path: '/teacher/material-review?tab=history',
    }
  })
})

/* ── 快捷入口 ── */
const quickLinks = [
  { label: '材料审核', icon: ClipboardCheck, path: '/teacher/material-review' },
  { label: '学生档案', icon: Users, path: '/teacher/archive-view' },
  { label: '档案导出', icon: Download, path: '/teacher/export-center' },
]

const moreLinks = [
  { label: '成果热力图', path: '/teacher/heat-map' },
  { label: '账号与角色', path: '/teacher/account-role' },
  { label: '组织架构', path: '/teacher/org-management' },
  { label: '通知公告', path: '/teacher/announcements' },
  { label: '系统设置', path: '/teacher/system-settings' },
]
</script>

<template>
  <div class="admin-workbench page-enter">
    <!-- 欢迎横幅：校园图 + 左侧白色渐隐 -->
    <section class="aw-banner" :style="bannerStyle">
      <div class="aw-banner__content">
        <h1 class="aw-banner__title">{{ greeting }}</h1>
        <p class="aw-banner__subtitle">今天也辛苦了，以下是你当前需要处理的工作。</p>
        <p class="aw-banner__date">
          <Calendar :size="15" />
          <span>{{ todayText }}</span>
        </p>
      </div>
    </section>

    <!-- 四张待办卡 -->
    <section class="aw-stats" aria-label="待办统计">
      <button
        v-for="card in statCards"
        :key="card.key"
        type="button"
        class="aw-stat"
        :class="`aw-stat--${card.tone}`"
        @click="go(card.path)"
      >
        <span class="aw-stat__label">{{ card.label }}</span>
        <span class="aw-stat__value"> {{ formatNumber(card.value) }}<small>项</small> </span>
        <span v-if="card.arrow" class="aw-stat__arrow" aria-hidden="true">
          <ChevronRight :size="16" />
        </span>
      </button>
    </section>

    <!-- 优先处理事项 + 本学期审核进度 -->
    <section class="aw-grid">
      <article class="aw-panel aw-panel--priority">
        <header class="aw-panel__head">
          <h2 class="aw-panel__title">优先处理事项</h2>
          <button type="button" class="aw-panel__more" @click="go('/teacher/material-review')">
            全部待办
            <ChevronRight :size="14" />
          </button>
        </header>
        <div class="aw-priority">
          <button
            v-for="item in priorityItems"
            :key="item.key"
            type="button"
            class="aw-priority__item"
            @click="go(item.path)"
          >
            <span class="aw-badge" :class="`aw-badge--${item.tone}`">
              <component :is="item.icon" :size="12" />
              {{ item.badge }}
            </span>
            <span class="aw-priority__title">{{ item.title }}</span>
            <span class="aw-priority__desc">{{ item.desc }}</span>
            <ChevronRight :size="16" class="aw-priority__arrow" />
          </button>
        </div>
      </article>

      <article class="aw-panel aw-panel--progress">
        <header class="aw-panel__head">
          <h2 class="aw-panel__title">本学期审核进度</h2>
          <el-dropdown trigger="click" @command="selectSemester">
            <button type="button" class="aw-semester">
              {{ semesterLabel }}
              <ChevronDown :size="14" />
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-for="semester in semesters"
                  :key="semester.value"
                  :command="semester.value"
                >
                  {{ semester.label }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </header>

        <div class="aw-progress">
          <div class="aw-donut">
            <svg viewBox="0 0 120 120" role="img" :aria-label="`审核完成度 ${progress.percent}%`">
              <circle cx="60" cy="60" r="52" fill="none" stroke="#e9eef8" stroke-width="10" />
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="#3b82f6"
                stroke-width="10"
                stroke-linecap="round"
                :stroke-dasharray="ringLength"
                :stroke-dashoffset="ringOffset"
                transform="rotate(-90 60 60)"
              />
            </svg>
            <strong class="aw-donut__value">{{ progress.percent }}%</strong>
          </div>

          <ul class="aw-legend">
            <li>
              <i class="aw-dot aw-dot--blue" />
              已完成
              <b>{{ formatNumber(progress.approved) }}</b>
              项
            </li>
            <li>
              <i class="aw-dot aw-dot--gray" />
              总任务
              <b>{{ formatNumber(progress.total) }}</b>
              项
            </li>
          </ul>
        </div>

        <div class="aw-progress__tip">
          <Info :size="14" />
          {{ progress.total ? '审核进度良好，继续加油！' : '本学期暂无审核数据' }}
        </div>
      </article>
    </section>

    <!-- 最近审核动态 + 快捷入口 -->
    <section class="aw-grid">
      <article class="aw-panel aw-panel--recent">
        <header class="aw-panel__head">
          <h2 class="aw-panel__title">最近审核动态</h2>
          <button
            type="button"
            class="aw-panel__more"
            @click="go('/teacher/material-review?tab=history')"
          >
            查看更多
            <ChevronRight :size="14" />
          </button>
        </header>
        <div class="aw-recent">
          <p v-if="!recentRows.length" class="aw-recent__empty">暂无审核记录</p>
          <button
            v-for="row in recentRows"
            :key="row.text"
            type="button"
            class="aw-recent__item"
            @click="go(row.path)"
          >
            <span class="aw-recent__text">{{ row.text }}</span>
            <span class="aw-recent__meta">{{ row.meta }}</span>
            <span class="aw-tag" :class="`aw-tag--${row.tone}`">{{ row.tag }}</span>
          </button>
        </div>
      </article>

      <article class="aw-panel aw-panel--quick">
        <header class="aw-panel__head">
          <h2 class="aw-panel__title">快捷入口</h2>
          <el-dropdown trigger="click" @command="go">
            <button type="button" class="aw-panel__more">
              更多功能
              <ChevronRight :size="14" />
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="link in moreLinks" :key="link.path" :command="link.path">
                  {{ link.label }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </header>
        <div class="aw-quick">
          <button
            v-for="link in quickLinks"
            :key="link.path"
            type="button"
            class="aw-quick__item"
            @click="go(link.path)"
          >
            <component :is="link.icon" :size="20" class="aw-quick__icon" />
            <span>{{ link.label }}</span>
          </button>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped lang="scss" src="./AdminWorkbench.scss"></style>
