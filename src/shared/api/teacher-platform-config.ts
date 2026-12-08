/**
 * 管理端平台配置 API
 *
 * 对应《管理端接口文档》中此前「后端已实现、管理端暂不开放」的 7 组接口：
 *   - 成长事件计分规则   /admin/growth-source-score-rules
 *   - 评选说明配置       /admin/guide-configs
 *   - 学生账号批量导入   /admin/users/import、/import-template
 *   - 学期导入记录       /admin/semesters/import-records
 *   - 统计组织下钻       /admin/statistics/overview
 *   - 竞赛联想库导入     /admin/suggestions/competitions/import
 *   - 管理员联系方式     /admin/profile/contact
 *
 * 权限由后端各自 Service 校验（admin 角色直通），前端仅在页面入口做可见性收窄。
 */
import type {
  CompetitionImportResult,
  ContactUpdatePayload,
  ContactUpdateResult,
  GrowthScoreRule,
  GrowthScoreRulePayload,
  GuideConfigItem,
  GuideConfigListResult,
  GuideConfigUpdatePayload,
  OrgOverviewStatistics,
  PageResult,
  SemesterImportRecord,
  UserImportPayload,
  UserImportResult,
} from '@/shared/types/teacher'
import { downloadBlobFile } from '@/shared/utils/download'
import request from './request'

/* ===================== 成长事件计分规则 ===================== */

export function listGrowthScoreRules(): Promise<GrowthScoreRule[]> {
  return request.get('/admin/growth-source-score-rules')
}

export function createGrowthScoreRule(payload: GrowthScoreRulePayload): Promise<GrowthScoreRule> {
  return request.post('/admin/growth-source-score-rules', payload)
}

export function updateGrowthScoreRule(
  id: number,
  payload: GrowthScoreRulePayload,
): Promise<GrowthScoreRule> {
  return request.put(`/admin/growth-source-score-rules/${id}`, payload)
}

export function deleteGrowthScoreRule(id: number): Promise<void> {
  return request.delete(`/admin/growth-source-score-rules/${id}`)
}

/* ===================== 评选说明配置 ===================== */

export function listGuideConfigs(params: {
  kind: 'archive' | 'award'
  status?: number
  keyword?: string
}): Promise<GuideConfigListResult> {
  return request.get('/admin/guide-configs', { params })
}

/** 保存指定类型的评选说明配置（不存在时后端自动新增） */
export function updateGuideConfig(
  kind: 'archive' | 'award',
  type: string,
  payload: GuideConfigUpdatePayload,
): Promise<GuideConfigItem> {
  return request.put(`/admin/guide-configs/${kind}/${type}`, payload)
}

/* ===================== 学生账号批量导入 ===================== */

export function importUsers(payload: UserImportPayload): Promise<UserImportResult> {
  return request.post('/admin/users/import', payload)
}

/** 下载学生账号导入模板（.xlsx，鉴权端点，按 blob 接收） */
export async function downloadUserImportTemplate(): Promise<void> {
  await downloadBlobFile('/admin/users/import-template', '学生账号导入模板.xlsx')
}

/* ===================== 学期导入记录 ===================== */

export function listSemesterImportRecords(params: {
  schoolId?: number
  page?: number
  per_page?: number
}): Promise<PageResult<SemesterImportRecord>> {
  return request.get('/admin/semesters/import-records', { params })
}

/* ===================== 统计组织下钻 ===================== */

export function getAdminStatisticsOverview(params: {
  semesterId?: number
  scopeType?: number
  scopeId?: number
  grade?: string
}): Promise<OrgOverviewStatistics> {
  return request.get('/admin/statistics/overview', { params })
}

/* ===================== 竞赛联想库导入 ===================== */

/** 导入本校竞赛名称联想库（仅支持 .xlsx / .csv） */
export function importCompetitionLibrary(file: File): Promise<CompetitionImportResult> {
  const formData = new FormData()
  formData.append('file', file)
  return request.post('/admin/suggestions/competitions/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

/* ===================== 管理员个人联系信息 ===================== */

/**
 * 读取当前登录者的联系信息。
 * 管理端没有单独的查询接口，复用通用 GET /profile/info 的 contactInfo
 * （后端按 user_id 读取 user_contact_infos，与学生/教师共用，无角色限制）。
 */
export async function getAdminContactInfo(): Promise<ContactUpdateResult | null> {
  const res = (await request.get('/profile/info')) as unknown as {
    contactInfo?: ContactUpdateResult | null
  } | null
  return res?.contactInfo ?? null
}

export function updateAdminContact(payload: ContactUpdatePayload): Promise<ContactUpdateResult> {
  return request.put('/admin/profile/contact', payload)
}
