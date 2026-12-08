import type { RawGuideResponse } from './applications'
import { normalizeGuideResponse } from './applications'
import request from './request'

/** 奖项总览统计（GET /awards/overview） */
export function getAwardsOverview(): Promise<{
  totalSubmissions: number
  pendingReview: number
  approved: number
  newThisSemester: number
  typeDistribution: Record<string, number>
  statusDistribution: Record<string, number>
  semesterTrend: Array<{ semesterId: number; semesterName: string; count: number }>
  recentActivities: Array<{
    id: number
    title: string
    applicant: string
    type: string
    typeLabel: string
    submitTime: string
    status: number
    statusLabel: string
  }>
}> {
  return request.get('/awards/overview')
}

/** 奖项草稿自动保存（PUT /awards/{applicationId}/autosave） */
export function autosaveAward(
  applicationId: number,
  payload: Record<string, unknown>,
): Promise<{
  applicationId: number
  status: number
  statusLabel: string
  savedAt: string
}> {
  return request.put(`/awards/${applicationId}/autosave`, payload)
}

/** 奖项重复申报检测（POST /awards/duplicate-check） */
export function awardDuplicateCheck(payload: {
  awardType: string
  certificateNo?: string
  title?: string
  participatedTime?: string
}): Promise<{
  isDuplicate: boolean
  duplicateRecords: Array<{
    applicationId: number
    title: string
    status: number
    statusLabel: string
    similarity: number
  }>
  suggestion: string
}> {
  return request.post('/awards/duplicate-check', payload)
}

/** 获取奖项评选说明（GET /awards/{type}/guide） */
export async function getAwardGuide(type: string): Promise<{
  type: string
  typeLabel: string
  title: string
  content: string
  requirements: Array<{ field: string; label: string; required: boolean; description: string }>
  notes: string[]
  updatedAt: string
}> {
  // 文档 8.1.3 约定归一化字段，但档案侧同源接口实测返回 evaluate* 原始字段；
  // 奖项侧复用同一归一化逻辑，两种响应形状都能渲染。
  const raw = (await request.get(`/awards/${type}/guide`)) as RawGuideResponse | null
  return normalizeGuideResponse(raw, type)
}

/** 获取奖项版本历史（GET /awards/{applicationId}/versions） */
export function getAwardVersions(applicationId: number): Promise<{
  currentVersion: number
  versions: Array<{
    version: number
    title: string
    status: number
    statusLabel: string
    rejectedReason?: string
    createdAt: string
  }>
}> {
  return request.get(`/awards/${applicationId}/versions`)
}
