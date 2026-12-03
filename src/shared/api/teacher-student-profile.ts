import type { ActivityListItem } from '@/shared/api/activities'
import type {
  PageResult,
  TeacherActivityDetail,
  TeacherBatchNotificationPayload,
  TeacherBatchNotificationResult,
  TeacherCareerFeedbackPayload,
  TeacherCareerFeedbackResult,
  TeacherCareerPlanDetail,
  TeacherGrowthTimeline,
  TeacherImprovementSuggestionPayload,
  TeacherImprovementSuggestionResult,
  TeacherNotificationClassItem,
  TeacherNotificationRecordItem,
  TeacherResumeExportResult,
  TeacherStudentListItem,
  TeacherStudentNotificationPayload,
  TeacherStudentProfile,
  TeacherStudentQuery,
  TeacherWeaknessItem,
} from '@/shared/types/teacher'
import request from './request'

/* ===================== 教师端-学生档案（/teacher/students）===================== */

/** 授权范围内学生花名册（GET /teacher/students） */
export function listTeacherStudents(
  params: TeacherStudentQuery,
): Promise<PageResult<TeacherStudentListItem>> {
  return request.get('/teacher/students', { params })
}

/** 学生申报记录（GET /teacher/students/{studentId}/activities） */
export function listTeacherStudentActivities(
  studentId: number,
  params: {
    type?: 'archive' | 'award' | 'career_plan'
    status?: number
    semesterId?: number
    page?: number
    per_page?: number
  },
): Promise<PageResult<ActivityListItem>> {
  return request.get(`/teacher/students/${studentId}/activities`, { params })
}

/** 学生申报详情（GET /teacher/students/{studentId}/activities/{type}/{activityId}） */
export function getTeacherStudentActivityDetail(
  studentId: number,
  type: 'archive' | 'award' | 'career_plan',
  activityId: number,
): Promise<TeacherActivityDetail> {
  return request.get(`/teacher/students/${studentId}/activities/${type}/${activityId}`)
}

/** 教师查看/导出学生简历（POST /teacher/students/{studentId}/resume/export） */
export function exportTeacherStudentResume(
  studentId: number,
  payload: { sections?: string[]; fileType?: 'pdf'; purpose?: 'internal' | 'external' },
): Promise<TeacherResumeExportResult> {
  return request.post(`/teacher/students/${studentId}/resume/export`, payload)
}

/** 教师向学生发送站内通知（POST /teacher/students/{studentId}/notifications） */
export function sendTeacherStudentNotification(
  studentId: number,
  payload: TeacherStudentNotificationPayload,
): Promise<void> {
  return request.post(`/teacher/students/${studentId}/notifications`, payload)
}

/** 教师可批量发送通知的班级列表（GET /teacher/students/notification-classes） */
export function listTeacherNotificationClasses(): Promise<TeacherNotificationClassItem[]> {
  return request.get('/teacher/students/notification-classes')
}

/** 教师向授权班级批量发送站内通知（POST /teacher/students/notifications/batch） */
export function sendTeacherBatchNotification(
  payload: TeacherBatchNotificationPayload,
): Promise<TeacherBatchNotificationResult> {
  return request.post('/teacher/students/notifications/batch', payload)
}

/** 教师本人的班级批量通知发送记录（GET /teacher/students/notifications/records） */
export function listTeacherNotificationRecords(params: {
  page?: number
  per_page?: number
}): Promise<PageResult<TeacherNotificationRecordItem>> {
  return request.get('/teacher/students/notifications/records', { params })
}

/** 学生成长档案总览（GET /teacher/students/{userId}/profile） */
export async function getTeacherStudentProfile(userId: number): Promise<TeacherStudentProfile> {
  // 后端 ProfileInfo 使用 @JsonUnwrapped，实际响应是扁平结构：
  // { isInScope, academicInfo, contactInfo, ... }，没有 profile 包裹层。
  const res = (await request.get(
    `/teacher/students/${userId}/profile`,
  )) as unknown as TeacherStudentProfile | null
  return { ...(res ?? {}), isInScope: res?.isInScope ?? true } as TeacherStudentProfile
}

/** 学生成长时间轴（GET /teacher/students/{userId}/growth-timeline） */
export function getTeacherStudentTimeline(
  userId: number,
  params?: { semesterId?: number; eventType?: number },
): Promise<TeacherGrowthTimeline> {
  return request.get(`/teacher/students/${userId}/growth-timeline`, { params })
}

/** 学生短板分析（GET /teacher/students/{userId}/weaknesses） */
export function getTeacherStudentWeaknesses(userId: number): Promise<TeacherWeaknessItem[]> {
  return request.get(`/teacher/students/${userId}/weaknesses`)
}

/** 学生职业规划详情（GET /teacher/students/{userId}/career-plans/{planId}） */
export function getTeacherStudentCareerPlan(
  userId: number,
  planId: number,
): Promise<TeacherCareerPlanDetail> {
  return request.get(`/teacher/students/${userId}/career-plans/${planId}`)
}

/** 教师对职业规划提交反馈（POST /teacher/career-plans/{planId}/feedbacks） */
export function submitTeacherCareerFeedback(
  planId: number,
  payload: TeacherCareerFeedbackPayload,
): Promise<TeacherCareerFeedbackResult> {
  return request.post(`/teacher/career-plans/${planId}/feedbacks`, payload)
}

/** 教师为学生添加改进建议（POST /teacher/students/{userId}/improvement-suggestions） */
export function addTeacherImprovementSuggestion(
  userId: number,
  payload: TeacherImprovementSuggestionPayload,
): Promise<TeacherImprovementSuggestionResult> {
  return request.post(`/teacher/students/${userId}/improvement-suggestions`, payload)
}
