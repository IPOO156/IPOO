import type {
  AuditApprovePayload,
  AuditApproveResult,
  AuditBatchApprovePayload,
  AuditBatchResult,
  AuditHistoryItem,
  AuditHistoryQuery,
  AuditHistorySnapshot,
  AuditPendingDetail,
  AuditPendingItem,
  AuditPendingQuery,
  AuditRejectPayload,
  AuditRejectResult,
  AuditRejectTemplate,
  AuditRevokePayload,
  AuditRevokeResult,
  AuditTransferCandidate,
  AuditTransferPayload,
  AuditTransferResult,
  PageResult,
} from '@/shared/types/teacher'
import request from './request'

/* ===================== 待审核任务（/teacher/audits）===================== */

/**
 * 待审核列表（范围/学期/关键字过滤，sortBy 默认 submit_time）。
 * sortOrder 不传时后端按提交时间升序（先提交先审）；教师端传 desc，最近提交的排在最前。
 */
export function listAuditPending(params: AuditPendingQuery): Promise<PageResult<AuditPendingItem>> {
  return request.get('/teacher/audits/pending', { params })
}

/**
 * 待审核详情。
 * 详情接口会同步读取列表筛选条件以计算上一条/下一条游标（cursor），
 * 因此需把当前列表的过滤参数一并传入（含 sortOrder）。
 */
export function getAuditPendingDetail(
  taskId: number,
  params?: AuditPendingQuery,
): Promise<AuditPendingDetail> {
  return request.get(`/teacher/audits/pending/${taskId}`, { params })
}

/** 审核通过（comment 可空，nextAuditorId 用于转交下一级） */
export function approveAuditTask(
  taskId: number,
  payload: AuditApprovePayload,
): Promise<AuditApproveResult> {
  return request.post(`/teacher/audits/${taskId}/approve`, payload)
}

/** 审核退回（后端要求 comment 必填，不可为空） */
export function rejectAuditTask(
  taskId: number,
  payload: AuditRejectPayload,
): Promise<AuditRejectResult> {
  return request.post(`/teacher/audits/${taskId}/reject`, payload)
}

/** 批量通过（无批量退回接口，见核查报告） */
export function batchApproveAuditTasks(
  payload: AuditBatchApprovePayload,
): Promise<AuditBatchResult> {
  return request.post('/teacher/audits/batch/approve', payload)
}

/** 常用退回原因模板 */
export function getAuditRejectTemplates(): Promise<AuditRejectTemplate[]> {
  return request.get('/teacher/audits/reject-templates')
}

/** 转交候选人（GET /teacher/audits/{taskId}/transfer-candidates） */
export function listAuditTransferCandidates(taskId: number): Promise<AuditTransferCandidate[]> {
  return request.get(`/teacher/audits/${taskId}/transfer-candidates`)
}

/** 指定下一审批人的候选人（GET /teacher/audits/{taskId}/next-auditor-candidates） */
export function listAuditNextAuditorCandidates(taskId: number): Promise<AuditTransferCandidate[]> {
  return request.get(`/teacher/audits/${taskId}/next-auditor-candidates`)
}

/** 转交待审核任务（POST /teacher/audits/{taskId}/transfer） */
export function transferAuditTask(
  taskId: number,
  payload: AuditTransferPayload,
): Promise<AuditTransferResult> {
  return request.post(`/teacher/audits/${taskId}/transfer`, payload)
}

/** 撤销已审核记录（接口层面仅 admin 角色可调） */
export function revokeAuditTask(
  taskId: number,
  payload?: AuditRevokePayload,
): Promise<AuditRevokeResult> {
  return request.post(`/teacher/audits/${taskId}/revoke`, payload)
}

/* ===================== 我的审核记录（/teacher/audits/history）===================== */

export function listAuditHistory(params: AuditHistoryQuery): Promise<PageResult<AuditHistoryItem>> {
  return request.get('/teacher/audits/history', { params })
}

/** 获取审核记录的申报快照；快照缺失时 snapshotAvailable=false，由前端回退 */
export function getAuditHistorySnapshot(auditId: number): Promise<AuditHistorySnapshot> {
  return request.get(`/teacher/audits/history/${auditId}/snapshot`)
}
