<script setup lang="ts">
import type { ActivityListItem } from '@/shared/api/activities'
import type {
  ArchiveAdminDetail,
  TeacherCareerPlanDetail,
  TeacherGrowthTimeline,
  TeacherPersonalAwardItem,
  TeacherSemesterGradeItem,
  TeacherStudentProfile,
  TeacherTimelineItem,
  TeacherWeaknessItem,
} from '@/shared/types/teacher'
/**
 * StudentDetail - 学生成长档案详情（教师端）
 * 数据来源（均为教师端真实接口）：
 *   - GET /teacher/students/{userId}/profile           学生基本信息 + 能力画像 + 成绩 + 奖项汇总
 *   - GET /teacher/students/{userId}/growth-timeline   成长时间轴
 *   - GET /teacher/students/{userId}/weaknesses        短板分析
 *   - GET /teacher/students/{userId}/activities        申报 / 奖项 / 职业规划记录
 *   - GET /teacher/students/{userId}/career-plans/{id} 职业规划详情
 * 教师反馈与改进建议通过弹窗组件提交。
 */
import { ElMessage } from 'element-plus'
import {
  ArrowLeft,
  Award,
  BookOpen,
  ClipboardList,
  FileText,
  GraduationCap,
  Lightbulb,
  ListChecks,
  Send,
  Target,
  UserRound,
} from 'lucide-vue-next'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import {
  exportTeacherStudentResume,
  getArchiveDetail,
  getTeacherStudentCareerPlan,
  getTeacherStudentProfile,
  getTeacherStudentTimeline,
  getTeacherStudentWeaknesses,
  listTeacherStudentActivities,
  sendTeacherStudentNotification,
} from '@/shared/api/teacher-api'
import { useFirstLoadStagger } from '@/shared/composables/useFirstLoadStagger'
import { TEACHER_EVENT_TYPE_OPTIONS } from '@/shared/constants/dict'
import { formatDateTime } from '@/shared/utils/time'
import ArchiveDetailDrawer from './ArchiveDetailDrawer.vue'
import { statusLabel, statusTagType } from './archiveStatus'
import CareerPlanDialog from './CareerPlanDialog.vue'
import StudentActivityDetailDialog from './StudentActivityDetailDialog.vue'
import SuggestionDialog from './SuggestionDialog.vue'

const route = useRoute()
const router = useRouter()
const userId = Number(route.params.userId)

const loading = ref(false)
const profile = ref<TeacherStudentProfile | null>(null)
const timeline = ref<TeacherGrowthTimeline | null>(null)
const weaknesses = ref<TeacherWeaknessItem[]>([])
// 首次拿到非空短板列表后只播一次，重新加载改变行数不会重播
const staggerActive = useFirstLoadStagger(() => weaknesses.value.length)

type DetailTab = 'overview' | 'timeline' | 'records' | 'awards' | 'career' | 'grades'
const activeTab = ref<DetailTab>('overview')

// ── 成长时间轴 ──
const eventTypeFilter = ref<number | ''>('')
const filteredTimeline = computed(() => {
  const list = timeline.value?.timeline ?? []
  if (!eventTypeFilter.value) return list
  return list.filter((t) => t.eventType === eventTypeFilter.value)
})

const summaryItems = computed(() => {
  const s = timeline.value?.summary
  return [
    { label: '经历数量', value: s?.experiences ?? '—' },
    { label: '技能掌握', value: s?.skills ?? '—' },
    { label: '平均成长', value: s?.averageGrowth ?? '—' },
    { label: '成长潜力', value: s?.potential ?? '—' },
  ]
})

/** 个人兴趣：后端返回 InterestItem 对象数组；兼容旧数据的纯字符串，统一为对象后展示 */
const interestItems = computed(() => {
  const list = profile.value?.interests ?? []
  return list
    .map((i) =>
      typeof i === 'string' ? { tagName: i, detailContent: null, proficiencyLabel: null } : i,
    )
    .filter((i) => Boolean(i?.tagName))
})

/* ===================== 申报记录 / 奖项报名 / 职业规划列表 ===================== */

type ActivityKind = 'archive' | 'award' | 'career_plan'

interface ActivityState {
  list: ActivityListItem[]
  total: number
  page: number
  loading: boolean
}

const activityState = reactive<Record<ActivityKind, ActivityState>>({
  archive: { list: [], total: 0, page: 1, loading: false },
  award: { list: [], total: 0, page: 1, loading: false },
  career_plan: { list: [], total: 0, page: 1, loading: false },
})

const ACTIVITY_PAGE_SIZE = 20

async function loadActivities(kind: ActivityKind, page = 1) {
  if (!userId) return
  const state = activityState[kind]
  state.loading = true
  try {
    const res = await listTeacherStudentActivities(userId, {
      type: kind,
      page,
      per_page: ACTIVITY_PAGE_SIZE,
    })
    state.list = res.list ?? []
    state.total = res.total ?? state.list.length
    state.page = page
  } catch {
    state.list = []
    state.total = 0
  } finally {
    state.loading = false
  }
}

function activityTypeLabel(item: ActivityListItem): string {
  return item.archive_type_label ?? item.archiveTypeLabel ?? '申报'
}

function activitySemester(item: ActivityListItem): string {
  return item.semester_name ?? item.semesterName ?? '-'
}

function activitySubmitTime(item: ActivityListItem): string {
  return formatDateTime(item.submit_time ?? item.submitTime)
}

function activityStatusText(item: ActivityListItem): string {
  return item.status_label ?? statusLabel(item.status)
}

function handleArchivePage(page: number) {
  void loadActivities('archive', page)
}

function handleAwardPage(page: number) {
  void loadActivities('award', page)
}

function handleCareerPage(page: number) {
  void loadActivities('career_plan', page)
}

/**
 * 奖项汇总兜底数据：后端 personalAwards 为空时使用。
 * 只取「已通过」的奖项，并分页拉全，避免把草稿/待审/退回算进汇总、或只统计第一页。
 */
const approvedAwardsForSummary = ref<ActivityListItem[]>([])

async function loadApprovedAwardsForSummary() {
  if (!userId) return
  const collected: ActivityListItem[] = []
  const perPage = 100
  try {
    for (let page = 1; page <= 10; page += 1) {
      const res = await listTeacherStudentActivities(userId, {
        type: 'award',
        status: 2,
        page,
        per_page: perPage,
      })
      const items = res.list ?? []
      collected.push(...items)
      const total = res.total ?? collected.length
      if (items.length === 0 || collected.length >= total) break
    }
  } catch {
    // 汇总兜底失败不影响奖项列表本身；保留已拉到的数据
  }
  approvedAwardsForSummary.value = collected
}

/* ===================== 档案详情抽屉 ===================== */

const archiveDrawerVisible = ref(false)
const archiveDetailLoading = ref(false)
const archiveDetail = ref<ArchiveAdminDetail | null>(null)

async function openArchiveDetail(item: ActivityListItem) {
  await openArchiveDetailById(item.id)
}

async function openArchiveDetailById(id: number) {
  archiveDrawerVisible.value = true
  archiveDetailLoading.value = true
  archiveDetail.value = null
  try {
    archiveDetail.value = await getArchiveDetail(id)
  } catch {
    archiveDetail.value = null
  } finally {
    archiveDetailLoading.value = false
  }
}

function handleArchiveDrawerClosed() {
  archiveDetail.value = null
}

/* ===================== 奖项详情弹窗 ===================== */

const awardDialogVisible = ref(false)
const awardActivityId = ref<number | null>(null)

function openAwardDetail(item: ActivityListItem) {
  awardActivityId.value = item.id
  awardDialogVisible.value = true
}

/* ===================== 职业规划详情弹窗 ===================== */

const careerDialogVisible = ref(false)
const careerLoading = ref(false)
const careerPlan = ref<TeacherCareerPlanDetail | null>(null)

async function openCareerPlanById(planId: number) {
  careerDialogVisible.value = true
  careerLoading.value = true
  careerPlan.value = null
  try {
    careerPlan.value = await getTeacherStudentCareerPlan(userId, planId)
  } catch {
    careerPlan.value = null
  } finally {
    careerLoading.value = false
  }
}

function openCareerFromActivity(item: ActivityListItem) {
  void openCareerPlanById(item.id)
}

/* ===================== 时间轴来源跳转 ===================== */

type TimelineJumpKind = 'archive' | 'award' | 'career_plan'

/**
 * 仅顶层来源可跳转：archives / award_applications / career_plans。
 * 子表来源（如 archive_competitions）的 sourceId 是子记录 ID，不能直接当档案/奖项 ID 使用。
 */
function timelineJump(event: TeacherTimelineItem): TimelineJumpKind | null {
  if (event.sourceId == null || !event.sourceType) return null
  const type = event.sourceType
  if (type === 'career_plans') return 'career_plan'
  if (type === 'award_applications' || type === 'award_application') return 'award'
  if (type === 'archives' || type === 'archive') return 'archive'
  return null
}

function timelineJumpLabel(kind: TimelineJumpKind): string {
  if (kind === 'archive') return '查看档案详情'
  if (kind === 'award') return '查看奖项详情'
  return '查看职业规划'
}

function timelineJumpText(event: TeacherTimelineItem): string {
  const kind = timelineJump(event)
  return kind ? timelineJumpLabel(kind) : ''
}

function openTimelineSource(event: TeacherTimelineItem) {
  const kind = timelineJump(event)
  if (kind == null || event.sourceId == null) return
  if (kind === 'archive') {
    void openArchiveDetailById(event.sourceId)
  } else if (kind === 'award') {
    awardActivityId.value = event.sourceId
    awardDialogVisible.value = true
  } else {
    void openCareerPlanById(event.sourceId)
  }
}

/* ===================== 成绩与奖项汇总 ===================== */

const gradeRows = computed<TeacherSemesterGradeItem[]>(() => profile.value?.semesterGrades ?? [])

const gradeKpis = computed(() => [
  { label: '累计 GPA', value: formatNumber(profile.value?.overallGpa) },
  { label: '累计平均分', value: formatNumber(profile.value?.overallAverageScore) },
  { label: '累计总学分', value: formatNumber(profile.value?.overallTotalCredit, 1) },
  { label: '累计课程数', value: profile.value?.overallCourseCount ?? '-' },
])

function formatNumber(value: number | null | undefined, digits = 2): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '-'
}

/**
 * 奖项汇总：优先使用后端 personalAwards 聚合；后端聚合为空时，
 * 用已通过的奖项报名记录按类别汇总兜底，避免教师看到“审核通过但档案无奖项”。
 */
const awardSummary = computed<TeacherPersonalAwardItem[]>(() => {
  const fromProfile = profile.value?.personalAwards ?? []
  if (fromProfile.length) return fromProfile

  const groups = new Map<string, { totalCount: number; latestTime: string }>()
  for (const item of approvedAwardsForSummary.value) {
    const category = activityTypeLabel(item)
    const time = (item.submit_time ?? item.submitTime ?? '').slice(0, 10)
    const current = groups.get(category) ?? { totalCount: 0, latestTime: '' }
    current.totalCount += 1
    if (time > current.latestTime) current.latestTime = time
    groups.set(category, current)
  }
  return [...groups.entries()].map(([category, value]) => ({
    category,
    totalCount: value.totalCount,
    maxLevel: '',
    latestTime: value.latestTime,
  }))
})

const awardTotal = computed(() =>
  awardSummary.value.reduce((sum, item) => sum + (item.totalCount ?? 0), 0),
)

/* ===================== 改进建议弹窗 ===================== */

const suggestionDialogVisible = ref(false)
const suggestionWeaknessId = ref<number | undefined>(undefined)

function openSuggestion(weakness?: TeacherWeaknessItem) {
  suggestionWeaknessId.value = weakness?.id
  suggestionDialogVisible.value = true
}

/* ===================== 学生简历查看/导出 ===================== */

const resumeLoading = ref(false)

async function handleViewResume() {
  if (resumeLoading.value) return
  // 先同步开窗，避免异步请求返回后被浏览器拦截弹窗
  const previewWindow = window.open('', '_blank')
  if (previewWindow) previewWindow.opener = null
  resumeLoading.value = true
  try {
    const res = await exportTeacherStudentResume(userId, {
      fileType: 'pdf',
      purpose: 'internal',
    })
    if (res.downloadUrl) {
      if (previewWindow) previewWindow.location.href = res.downloadUrl
      else window.open(res.downloadUrl, '_blank', 'noopener,noreferrer')
    } else {
      previewWindow?.close()
      ElMessage.warning('简历已生成，但未获取到下载地址')
    }
  } catch {
    previewWindow?.close()
    /* 拦截器已提示 */
  } finally {
    resumeLoading.value = false
  }
}

/* ===================== 教师通知 ===================== */

const notificationVisible = ref(false)
const notificationTitle = ref('')
const notificationContent = ref('')
const notificationSending = ref(false)

function openNotification() {
  notificationVisible.value = true
  notificationTitle.value = ''
  notificationContent.value = ''
}

async function submitNotification() {
  const title = notificationTitle.value.trim()
  const content = notificationContent.value.trim()
  if (!title) {
    ElMessage.warning('请填写通知标题')
    return
  }
  if (!content) {
    ElMessage.warning('请填写通知内容')
    return
  }
  if (title.length > 100) {
    ElMessage.warning('通知标题不能超过 100 个字符')
    return
  }
  if (content.length > 2000) {
    ElMessage.warning('通知内容不能超过 2000 个字符')
    return
  }
  notificationSending.value = true
  try {
    await sendTeacherStudentNotification(userId, { title, content })
    ElMessage.success('通知已发送')
    notificationVisible.value = false
  } catch {
    /* 拦截器已提示 */
  } finally {
    notificationSending.value = false
  }
}

/* ===================== 能力画像进度 ===================== */

function dimPercent(score: number | null, target: number | null): number {
  if (score == null) return 0
  if (target && target > 0) return Math.max(0, Math.min(100, Math.round((score / target) * 100)))
  return score
}

function weaknessTagType(severity: number | null): 'danger' | 'warning' | 'info' {
  if (severity == null) return 'info'
  if (severity >= 3) return 'danger'
  if (severity === 2) return 'warning'
  return 'info'
}

async function loadAll() {
  if (!userId) return
  loading.value = true
  try {
    // 分开处理：任一接口失败不应把整页打成“加载失败”，其余区块仍可阅读
    const [profileResult, timelineResult, weaknessResult] = await Promise.allSettled([
      getTeacherStudentProfile(userId),
      getTeacherStudentTimeline(userId),
      getTeacherStudentWeaknesses(userId),
    ])
    profile.value = profileResult.status === 'fulfilled' ? profileResult.value : null
    timeline.value = timelineResult.status === 'fulfilled' ? timelineResult.value : null
    weaknesses.value =
      weaknessResult.status === 'fulfilled' && Array.isArray(weaknessResult.value)
        ? weaknessResult.value
        : []
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadAll()
  void loadActivities('archive')
  void loadActivities('award')
  void loadActivities('career_plan')
  void loadApprovedAwardsForSummary()
})
</script>

<template>
  <div class="mc-page student-detail page-enter" :class="{ 'is-stagger-armed': staggerActive }">
    <div class="mc-page-head">
      <div class="mc-page-head__left">
        <el-button text :icon="ArrowLeft" class="student-detail__back" @click="router.back()">
          返回
        </el-button>
        <div class="student-detail__head-main">
          <el-avatar
            :size="48"
            :src="profile?.contactInfo?.avatar ?? undefined"
            class="student-detail__avatar"
          >
            <UserRound :size="22" />
          </el-avatar>
          <div>
            <h2 class="mc-page-head__title">
              {{ profile?.academicInfo?.name ?? '学生档案' }}
            </h2>
            <p class="mc-page-head__desc">
              {{
                [
                  profile?.academicInfo?.studentNo,
                  profile?.academicInfo?.collegeName,
                  profile?.academicInfo?.className,
                ]
                  .filter(Boolean)
                  .join(' · ') || '查看学生成长档案详情'
              }}
            </p>
          </div>
        </div>
      </div>
      <div class="mc-page-head__actions">
        <el-button :icon="FileText" plain :loading="resumeLoading" @click="handleViewResume">
          查看简历
        </el-button>
        <el-button :icon="Send" plain @click="openNotification">发送通知</el-button>
        <el-button :icon="Lightbulb" type="primary" plain @click="openSuggestion()">
          添加改进建议
        </el-button>
      </div>
    </div>

    <div v-loading="loading">
      <template v-if="profile">
        <el-alert
          v-if="!profile.isInScope"
          class="student-detail__scope-alert"
          type="warning"
          :closable="false"
          show-icon
          title="该学生不在您当前管辖范围内，以下数据可能受限"
        />

        <el-tabs v-model="activeTab" class="student-detail__tabs">
          <!-- 档案概览 -->
          <el-tab-pane label="档案概览" name="overview">
            <div class="mc-card">
              <div class="mc-card__head">
                <span class="mc-card__title">基本信息</span>
              </div>
              <div class="mc-card__body">
                <el-descriptions
                  :column="3"
                  border
                  size="default"
                  class="student-detail__descriptions"
                >
                  <el-descriptions-item label="学号">{{
                    profile.academicInfo?.studentNo ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="姓名">{{
                    profile.academicInfo?.name ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="性别">{{
                    profile.academicInfo?.genderLabel ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="年级">{{
                    profile.academicInfo?.grade ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="学院">{{
                    profile.academicInfo?.collegeName ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="专业">{{
                    profile.academicInfo?.major ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="班级">{{
                    profile.academicInfo?.className ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="学籍状态">{{
                    profile.academicInfo?.studentStatusLabel ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="学历层次">{{
                    profile.academicInfo?.degreeTypeLabel ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="政治面貌">{{
                    profile.academicInfo?.politicalStatusLabel ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="出生日期">{{
                    profile.academicInfo?.birthDate ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="联系电话">{{
                    profile.contactInfo?.phone ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="邮箱">{{
                    profile.contactInfo?.email ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="联系地址" :span="2">{{
                    profile.contactInfo?.address ?? '-'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="紧急联系人">
                    {{
                      [
                        profile.contactInfo?.emergencyName,
                        profile.contactInfo?.emergencyRelation,
                        profile.contactInfo?.emergencyPhone,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '-'
                    }}
                  </el-descriptions-item>
                  <el-descriptions-item label="志愿服务时长">
                    <span class="mc-num">{{ profile.totalVolunteerHours ?? 0 }}</span> 小时
                  </el-descriptions-item>
                  <el-descriptions-item label="个人兴趣" :span="2">
                    <div v-if="interestItems.length" class="student-detail__interests">
                      <div
                        v-for="(item, index) in interestItems"
                        :key="`${item.tagName}-${index}`"
                        class="student-detail__interest"
                      >
                        <span class="student-detail__interest-tag">{{ item.tagName }}</span>
                        <el-tag
                          v-if="item.proficiencyLabel"
                          size="small"
                          effect="plain"
                          class="student-detail__interest-level"
                        >
                          {{ item.proficiencyLabel }}
                        </el-tag>
                        <span v-if="item.detailContent" class="student-detail__interest-detail">
                          {{ item.detailContent }}
                        </span>
                      </div>
                    </div>
                    <span v-else>-</span>
                  </el-descriptions-item>
                </el-descriptions>
                <p v-if="profile.selfEvaluation" class="student-detail__eval">
                  自我评价：{{ profile.selfEvaluation }}
                </p>
              </div>
            </div>

            <div class="mc-card">
              <div class="mc-card__head">
                <span class="mc-card__title"><UserRound :size="16" /> 能力画像</span>
              </div>
              <div class="mc-card__body">
                <div v-if="profile.dimensionProfile?.length" class="student-detail__dims">
                  <div
                    v-for="d in profile.dimensionProfile"
                    :key="d.dimensionCode"
                    class="student-detail__dim"
                  >
                    <div class="student-detail__dim-label">
                      <span>{{ d.dimensionName }}</span>
                      <span class="mc-num">{{ d.score ?? '-' }} / {{ d.targetScore ?? '-' }}</span>
                    </div>
                    <el-progress
                      :percentage="dimPercent(d.score, d.targetScore)"
                      :stroke-width="8"
                      :color="d.gap && d.gap < 0 ? 'var(--el-color-danger)' : undefined"
                    />
                  </div>
                </div>
                <el-empty v-else description="暂无画像数据" :image-size="72" />
              </div>
            </div>

            <div class="mc-card">
              <div class="mc-card__head">
                <span class="mc-card__title"><ListChecks :size="16" /> 短板分析与改进建议</span>
              </div>
              <div class="mc-card__body">
                <el-table v-if="weaknesses.length" :data="weaknesses" stripe>
                  <el-table-column prop="weaknessType" label="短板类型" width="140" />
                  <el-table-column prop="weaknessDesc" label="短板描述" min-width="200" />
                  <el-table-column label="严重程度" width="100" align="center">
                    <template #default="{ row }">
                      <el-tag :type="weaknessTagType(row.severityLevel)" size="small">
                        {{ row.severityLevel ?? '-' }} 级
                      </el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column prop="sourceLabel" label="来源" width="90" align="center" />
                  <el-table-column prop="createdAt" label="创建时间" width="170" />
                  <el-table-column label="操作" width="110" align="center" fixed="right">
                    <template #default="{ row }">
                      <el-button
                        text
                        type="primary"
                        size="small"
                        @click="openSuggestion(row as TeacherWeaknessItem)"
                      >
                        添加建议
                      </el-button>
                    </template>
                  </el-table-column>
                </el-table>
                <el-empty v-else description="暂无短板分析数据" :image-size="72" />
              </div>
            </div>
          </el-tab-pane>

          <!-- 成长时间轴 -->
          <el-tab-pane label="成长时间轴" name="timeline">
            <div class="mc-card">
              <div class="mc-card__head">
                <span class="mc-card__title"><GraduationCap :size="16" /> 成长时间轴</span>
                <el-radio-group v-model="eventTypeFilter" size="small">
                  <el-radio-button
                    v-for="o in TEACHER_EVENT_TYPE_OPTIONS"
                    :key="o.label"
                    :value="o.value"
                  >
                    {{ o.label }}
                  </el-radio-button>
                </el-radio-group>
              </div>
              <div class="mc-card__body">
                <div class="student-detail__summary">
                  <div
                    v-for="s in summaryItems"
                    :key="s.label"
                    class="student-detail__summary-item"
                  >
                    <span class="student-detail__summary-value mc-num">{{ s.value }}</span>
                    <span class="student-detail__summary-label">{{ s.label }}</span>
                  </div>
                </div>
                <div v-if="filteredTimeline.length" class="student-detail__timeline">
                  <div
                    v-for="item in filteredTimeline"
                    :key="item.id"
                    class="student-detail__tl-item"
                  >
                    <div class="student-detail__tl-rail">
                      <span class="student-detail__tl-dot" :class="`is-type-${item.eventType}`" />
                    </div>
                    <div class="student-detail__tl-card">
                      <div class="student-detail__tl-head">
                        <div class="student-detail__tl-head-main">
                          <span class="student-detail__tl-type">{{ item.eventTypeLabel }}</span>
                          <el-tag
                            v-if="item.statusLabel"
                            :type="statusTagType(item.status)"
                            size="small"
                            effect="light"
                          >
                            {{ item.statusLabel }}
                          </el-tag>
                          <el-tag
                            v-if="item.sourceInvalid"
                            type="danger"
                            size="small"
                            effect="plain"
                          >
                            来源已失效
                          </el-tag>
                        </div>
                        <span class="student-detail__tl-date">{{
                          item.eventAt || item.semesterName || ''
                        }}</span>
                      </div>
                      <p class="student-detail__tl-name">{{ item.eventName }}</p>
                      <p v-if="item.content" class="student-detail__tl-content">
                        {{ item.content }}
                      </p>
                      <div v-if="item.tags?.length" class="student-detail__tl-tags">
                        <el-tag v-for="t in item.tags" :key="t" size="small" effect="plain">{{
                          t
                        }}</el-tag>
                      </div>
                      <div v-if="item.abilityData?.length" class="student-detail__tl-abilities">
                        <el-tag
                          v-for="a in item.abilityData"
                          :key="a.dimensionCode ?? a.dimensionName ?? ''"
                          size="small"
                          type="success"
                          effect="plain"
                        >
                          {{ a.dimensionName ?? a.dimensionCode }}
                          <template v-if="a.score != null">· {{ a.score }}</template>
                        </el-tag>
                      </div>
                      <el-button
                        v-if="timelineJump(item)"
                        class="student-detail__tl-action"
                        text
                        type="primary"
                        size="small"
                        :icon="BookOpen"
                        @click="openTimelineSource(item)"
                      >
                        {{ timelineJumpText(item) }}
                      </el-button>
                    </div>
                  </div>
                </div>
                <el-empty v-else description="暂无成长记录" :image-size="72" />
              </div>
            </div>
          </el-tab-pane>

          <!-- 申报记录 -->
          <el-tab-pane label="申报记录" name="records">
            <div class="mc-card">
              <div class="mc-card__head">
                <span class="mc-card__title"><ClipboardList :size="16" /> 档案申报记录</span>
                <span class="student-detail__count"> {{ activityState.archive.total }} 条 </span>
              </div>
              <div class="mc-card__body">
                <el-table
                  v-loading="activityState.archive.loading"
                  :data="activityState.archive.list"
                  stripe
                >
                  <el-table-column label="类型" width="130">
                    <template #default="{ row }">{{
                      activityTypeLabel(row as ActivityListItem)
                    }}</template>
                  </el-table-column>
                  <el-table-column
                    prop="title"
                    label="标题"
                    min-width="240"
                    show-overflow-tooltip
                  />
                  <el-table-column label="学期" width="160">
                    <template #default="{ row }">{{
                      activitySemester(row as ActivityListItem)
                    }}</template>
                  </el-table-column>
                  <el-table-column label="状态" width="100">
                    <template #default="{ row }">
                      <el-tag :type="statusTagType(row.status)" size="small" effect="light">
                        {{ activityStatusText(row as ActivityListItem) }}
                      </el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column label="提交时间" width="170">
                    <template #default="{ row }">{{
                      activitySubmitTime(row as ActivityListItem)
                    }}</template>
                  </el-table-column>
                  <el-table-column label="操作" width="90" align="right" fixed="right">
                    <template #default="{ row }">
                      <el-button
                        text
                        type="primary"
                        size="small"
                        @click="openArchiveDetail(row as ActivityListItem)"
                      >
                        查看
                      </el-button>
                    </template>
                  </el-table-column>
                  <template #empty>
                    <el-empty description="暂无档案申报记录" :image-size="72" />
                  </template>
                </el-table>
                <div v-if="activityState.archive.total > 20" class="student-detail__pagination">
                  <el-pagination
                    :current-page="activityState.archive.page"
                    :page-size="20"
                    :total="activityState.archive.total"
                    layout="total, prev, pager, next"
                    @current-change="handleArchivePage"
                  />
                </div>
              </div>
            </div>
          </el-tab-pane>

          <!-- 奖项报名 -->
          <el-tab-pane label="奖项报名" name="awards">
            <div class="mc-card">
              <div class="mc-card__head">
                <span class="mc-card__title"><Award :size="16" /> 奖项报名记录</span>
                <span class="student-detail__count">{{ activityState.award.total }} 条</span>
              </div>
              <div class="mc-card__body">
                <el-table
                  v-loading="activityState.award.loading"
                  :data="activityState.award.list"
                  stripe
                >
                  <el-table-column label="奖项类型" width="150">
                    <template #default="{ row }">{{
                      activityTypeLabel(row as ActivityListItem)
                    }}</template>
                  </el-table-column>
                  <el-table-column
                    prop="title"
                    label="标题"
                    min-width="240"
                    show-overflow-tooltip
                  />
                  <el-table-column label="学期" width="160">
                    <template #default="{ row }">{{
                      activitySemester(row as ActivityListItem)
                    }}</template>
                  </el-table-column>
                  <el-table-column label="状态" width="100">
                    <template #default="{ row }">
                      <el-tag :type="statusTagType(row.status)" size="small" effect="light">
                        {{ activityStatusText(row as ActivityListItem) }}
                      </el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column label="提交时间" width="170">
                    <template #default="{ row }">{{
                      activitySubmitTime(row as ActivityListItem)
                    }}</template>
                  </el-table-column>
                  <el-table-column label="操作" width="90" align="right" fixed="right">
                    <template #default="{ row }">
                      <el-button
                        text
                        type="primary"
                        size="small"
                        @click="openAwardDetail(row as ActivityListItem)"
                      >
                        查看
                      </el-button>
                    </template>
                  </el-table-column>
                  <template #empty>
                    <el-empty description="暂无奖项报名记录" :image-size="72" />
                  </template>
                </el-table>
                <div v-if="activityState.award.total > 20" class="student-detail__pagination">
                  <el-pagination
                    :current-page="activityState.award.page"
                    :page-size="20"
                    :total="activityState.award.total"
                    layout="total, prev, pager, next"
                    @current-change="handleAwardPage"
                  />
                </div>
              </div>
            </div>
          </el-tab-pane>

          <!-- 职业规划 -->
          <el-tab-pane label="职业规划" name="career">
            <div class="mc-card">
              <div class="mc-card__head">
                <span class="mc-card__title"><Target :size="16" /> 职业规划记录</span>
                <span class="student-detail__count">
                  {{ activityState.career_plan.total }} 条
                </span>
              </div>
              <div class="mc-card__body">
                <el-table
                  v-loading="activityState.career_plan.loading"
                  :data="activityState.career_plan.list"
                  stripe
                >
                  <el-table-column
                    prop="title"
                    label="规划标题"
                    min-width="240"
                    show-overflow-tooltip
                  />
                  <el-table-column label="学期" width="160">
                    <template #default="{ row }">{{
                      activitySemester(row as ActivityListItem)
                    }}</template>
                  </el-table-column>
                  <el-table-column label="状态" width="100">
                    <template #default="{ row }">
                      <el-tag :type="statusTagType(row.status)" size="small" effect="light">
                        {{ activityStatusText(row as ActivityListItem) }}
                      </el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column label="版本 / 提交" width="120">
                    <template #default="{ row }">
                      <span class="mc-num">
                        V{{ row.current_version ?? row.currentVersion ?? '-' }} /
                        {{ row.submit_count ?? row.submitCount ?? 0 }} 次
                      </span>
                    </template>
                  </el-table-column>
                  <el-table-column label="提交时间" width="170">
                    <template #default="{ row }">{{
                      activitySubmitTime(row as ActivityListItem)
                    }}</template>
                  </el-table-column>
                  <el-table-column label="操作" width="90" align="right" fixed="right">
                    <template #default="{ row }">
                      <el-button
                        text
                        type="primary"
                        size="small"
                        @click="openCareerFromActivity(row as ActivityListItem)"
                      >
                        查看
                      </el-button>
                    </template>
                  </el-table-column>
                  <template #empty>
                    <el-empty description="暂无职业规划记录" :image-size="72" />
                  </template>
                </el-table>
                <div v-if="activityState.career_plan.total > 20" class="student-detail__pagination">
                  <el-pagination
                    :current-page="activityState.career_plan.page"
                    :page-size="20"
                    :total="activityState.career_plan.total"
                    layout="total, prev, pager, next"
                    @current-change="handleCareerPage"
                  />
                </div>
              </div>
            </div>
          </el-tab-pane>

          <!-- 成绩与奖项 -->
          <el-tab-pane label="成绩与奖项" name="grades">
            <div class="mc-card">
              <div class="mc-card__head">
                <span class="mc-card__title"><GraduationCap :size="16" /> 成绩概览</span>
              </div>
              <div class="mc-card__body">
                <div class="student-detail__kpis">
                  <div v-for="kpi in gradeKpis" :key="kpi.label" class="student-detail__kpi">
                    <span class="student-detail__kpi-value mc-num">{{ kpi.value }}</span>
                    <span class="student-detail__kpi-label">{{ kpi.label }}</span>
                  </div>
                </div>
                <el-table v-if="gradeRows.length" :data="gradeRows" stripe>
                  <el-table-column type="expand">
                    <template #default="{ row }">
                      <el-table
                        v-if="row.courses?.length"
                        :data="row.courses"
                        size="small"
                        class="student-detail__course-table"
                      >
                        <el-table-column prop="courseCode" label="课程代码" width="130" />
                        <el-table-column prop="courseName" label="课程名称" min-width="180" />
                        <el-table-column prop="courseType" label="课程类型" width="100" />
                        <el-table-column label="学分" width="80" align="right">
                          <template #default="{ row: course }">
                            {{ formatNumber(course.credit, 1) }}
                          </template>
                        </el-table-column>
                        <el-table-column label="绩点" width="80" align="right">
                          <template #default="{ row: course }">
                            {{ formatNumber(course.gpa) }}
                          </template>
                        </el-table-column>
                        <el-table-column label="期末成绩" width="90" align="right">
                          <template #default="{ row: course }">
                            {{ formatNumber(course.score) }}
                          </template>
                        </el-table-column>
                      </el-table>
                      <p v-else class="student-detail__muted">暂无课程明细</p>
                    </template>
                  </el-table-column>
                  <el-table-column prop="semesterName" label="学期" min-width="170" />
                  <el-table-column label="课程数" width="90" align="right">
                    <template #default="{ row }">{{ row.courseCount ?? '-' }}</template>
                  </el-table-column>
                  <el-table-column label="总学分" width="90" align="right">
                    <template #default="{ row }">{{ formatNumber(row.totalCredit, 1) }}</template>
                  </el-table-column>
                  <el-table-column label="绩点" width="80" align="right">
                    <template #default="{ row }">{{ formatNumber(row.gpa) }}</template>
                  </el-table-column>
                  <el-table-column label="平均分" width="90" align="right">
                    <template #default="{ row }">{{ formatNumber(row.averageScore) }}</template>
                  </el-table-column>
                  <el-table-column label="班级排名" width="90" align="right">
                    <template #default="{ row }">{{ row.rankInClass ?? '-' }}</template>
                  </el-table-column>
                  <el-table-column label="专业排名" width="90" align="right">
                    <template #default="{ row }">{{ row.rankInMajor ?? '-' }}</template>
                  </el-table-column>
                  <template #empty>
                    <el-empty description="暂无成绩数据" :image-size="72" />
                  </template>
                </el-table>
                <el-empty v-else description="暂无成绩数据" :image-size="72" />
              </div>
            </div>

            <div class="mc-card">
              <div class="mc-card__head">
                <span class="mc-card__title"><Award :size="16" /> 奖项汇总</span>
                <span class="student-detail__count">{{ awardTotal }} 项</span>
              </div>
              <div class="mc-card__body">
                <el-table v-if="awardSummary.length" :data="awardSummary" stripe>
                  <el-table-column prop="category" label="奖项类别" min-width="180">
                    <template #default="{ row }">{{ row.category ?? '-' }}</template>
                  </el-table-column>
                  <el-table-column label="数量" width="100" align="right">
                    <template #default="{ row }">
                      <span class="mc-num">{{ row.totalCount ?? 0 }}</span>
                    </template>
                  </el-table-column>
                  <el-table-column label="最高级别" width="130">
                    <template #default="{ row }">{{ row.maxLevel || '-' }}</template>
                  </el-table-column>
                  <el-table-column label="最近获奖时间" width="150">
                    <template #default="{ row }">{{ row.latestTime || '-' }}</template>
                  </el-table-column>
                </el-table>
                <el-empty v-else description="暂无奖项汇总数据" :image-size="72" />
              </div>
            </div>
          </el-tab-pane>
        </el-tabs>
      </template>

      <el-empty v-else-if="!loading" description="学生档案加载失败" :image-size="96">
        <el-button type="primary" @click="router.back()">返回</el-button>
      </el-empty>
    </div>

    <ArchiveDetailDrawer
      v-model="archiveDrawerVisible"
      :loading="archiveDetailLoading"
      :detail="archiveDetail"
      @closed="handleArchiveDrawerClosed"
    />

    <StudentActivityDetailDialog
      v-model="awardDialogVisible"
      :student-id="userId"
      :activity-id="awardActivityId"
      type="award"
    />

    <CareerPlanDialog
      v-model="careerDialogVisible"
      :plan="careerPlan"
      :loading="careerLoading"
      @submitted="careerDialogVisible = false"
    />
    <SuggestionDialog
      v-model="suggestionDialogVisible"
      :user-id="userId"
      :weakness-id="suggestionWeaknessId"
      @submitted="suggestionDialogVisible = false"
    />

    <el-dialog v-model="notificationVisible" title="发送通知" width="480px" append-to-body>
      <el-form label-position="top">
        <el-form-item label="标题" required>
          <el-input
            v-model="notificationTitle"
            maxlength="100"
            show-word-limit
            placeholder="例如：请补充英语竞赛佐证材料"
          />
        </el-form-item>
        <el-form-item label="内容" required>
          <el-input
            v-model="notificationContent"
            type="textarea"
            :rows="4"
            maxlength="2000"
            show-word-limit
            placeholder="填写需要学生处理的事项或提醒"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="notificationVisible = false">取消</el-button>
        <el-button type="primary" :loading="notificationSending" @click="submitNotification">
          发送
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

.student-detail {
  &__back {
    padding-left: 0;
    margin-bottom: $spacing-xs;
    color: var(--el-text-color-secondary);
  }

  &__head-main {
    display: flex;
    align-items: center;
    gap: $spacing-md;
  }

  &__avatar {
    flex-shrink: 0;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
  }

  &__interests {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  &__interest {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__interest-tag {
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__interest-detail {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__tl-head-main {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__scope-alert {
    margin-bottom: $spacing-lg;
  }

  &__tabs {
    :deep(.el-tabs__content) {
      padding-top: $spacing-md;
    }

    :deep(.el-tab-pane > .mc-card + .mc-card) {
      margin-top: $spacing-lg;
    }
  }

  &__descriptions {
    :deep(.el-descriptions__label) {
      width: 110px;
      color: var(--el-text-color-secondary);
      font-weight: 500;
    }
  }

  &__eval {
    margin-top: $spacing-lg;
    padding-top: $spacing-md;
    border-top: 1px solid var(--el-border-color-lighter);
    font-size: 13px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
  }

  &__dims {
    display: flex;
    flex-direction: column;
    gap: $spacing-lg;
  }

  &__dim-label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  &__summary {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: $spacing-md;
    margin-bottom: $spacing-xl;
  }

  &__summary-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: $spacing-md;
    border-radius: 6px;
    background: var(--el-fill-color-light);
  }

  &__summary-value {
    font-size: 28px;
    font-weight: 600;
    color: var(--el-color-primary);
  }

  &__summary-label {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__timeline {
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
  }

  &__tl-item {
    display: flex;
    gap: $spacing-md;
  }

  &__tl-rail {
    position: relative;
    flex-shrink: 0;
    width: 18px;
    display: flex;
    justify-content: center;

    &::after {
      content: '';
      position: absolute;
      top: 20px;
      bottom: -12px;
      width: 1px;
      background: var(--el-border-color-lighter);
    }
  }

  &__tl-dot {
    position: relative;
    z-index: 1;
    margin-top: 8px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--el-color-primary);
    border: 3px solid var(--el-bg-color);
    box-shadow: 0 0 0 2px var(--el-color-primary-light-7);

    &.is-type-2 {
      background: var(--el-color-success);
      box-shadow: 0 0 0 2px var(--el-color-success-light-7);
    }
    &.is-type-3 {
      background: var(--el-color-warning);
      box-shadow: 0 0 0 2px var(--el-color-warning-light-7);
    }
    &.is-type-4 {
      background: $color-accent;
      box-shadow: 0 0 0 2px rgba($color-accent, 0.4);
    }
    &.is-type-5 {
      background: var(--el-color-danger);
      box-shadow: 0 0 0 2px var(--el-color-danger-light-7);
    }
    &.is-type-6 {
      background: var(--el-color-info);
      box-shadow: 0 0 0 2px var(--el-color-info-light-7);
    }
  }

  &__tl-card {
    flex: 1;
    min-width: 0;
    padding: $spacing-md $spacing-lg;
    margin-bottom: $spacing-sm;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    background: var(--el-bg-color);
    transition:
      border-color 0.2s $ease-standard,
      box-shadow 0.2s $ease-standard;

    &:hover {
      border-color: rgba($color-accent, 0.3);
      box-shadow: $shadow-sm;
    }
  }

  &__tl-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-sm;
    margin-bottom: 4px;
  }

  &__tl-type {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-color-primary);
  }

  &__tl-date {
    font-size: 12px;
    color: var(--el-text-color-placeholder);
  }

  &__tl-name {
    font-size: 16px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    margin-bottom: 4px;
  }

  &__tl-content {
    font-size: 13px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  &__tl-tags {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-xs;
    margin-top: $spacing-sm;
  }

  &__tl-abilities {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-xs;
    margin-top: $spacing-sm;
  }

  &__tl-action {
    margin-top: $spacing-sm;
  }

  &__count {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  &__pagination {
    display: flex;
    justify-content: flex-end;
    margin-top: $spacing-md;
  }

  &__kpis {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: $spacing-md;
    margin-bottom: $spacing-lg;
  }

  &__kpi {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: $spacing-md;
    border-radius: 6px;
    background: var(--el-fill-color-light);
  }

  &__kpi-value {
    font-size: 24px;
    font-weight: 600;
    color: var(--el-color-primary);
  }

  &__kpi-label {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__course-table {
    margin: 0 12px 12px;
  }

  &__muted {
    margin: 12px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  @media (max-width: 768px) {
    &__summary,
    &__kpis {
      grid-template-columns: repeat(2, 1fr);
    }
  }
}
</style>
