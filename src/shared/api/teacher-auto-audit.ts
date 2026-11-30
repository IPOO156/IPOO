import request from './request'

/* ===================== 自动审核配置（/admin/auto-audit-config）===================== */

/** 申报业务类型：档案申报 / 奖项申报 / 职业生涯规划 */
export type AutoAuditBusinessType = 'Archive' | 'AwardApplication' | 'CareerPlan'

/** 申报类型项：items 与 options 结构一致，仅 options 返回 selected */
export interface AutoAuditTypeItem {
  businessType: AutoAuditBusinessType
  businessTypeLabel: string
  /** 档案类型 / 奖项类型编码；CareerPlan 为 null */
  businessSubType: string | null
  typeLabel: string
  /** 仅 options 返回：是否已勾选免审 */
  selected?: boolean
}

export interface AutoAuditConfig {
  /** 总开关：0=关闭 1=开启 */
  enabled: 0 | 1
  /** 已勾选免审的申报类型 */
  items: AutoAuditTypeItem[]
  /** 全部可选申报类型（含 selected 标记） */
  options: AutoAuditTypeItem[]
}

/** 保存请求体的 items 元素（后端只认编码，文案由后端回填） */
export interface AutoAuditItemPayload {
  businessType: AutoAuditBusinessType
  businessSubType: string | null
}

export interface AutoAuditConfigPayload {
  enabled: 0 | 1
  /** 全量覆盖：不传或空数组表示不勾选任何类型 */
  items: AutoAuditItemPayload[]
}

/** 6.11 获取自动审核配置（学校 ID 取自当前登录管理员；未保存过时 enabled=0、items=[]） */
export function getAutoAuditConfig(): Promise<AutoAuditConfig> {
  return request.get('/admin/auto-audit-config')
}

/** 6.12 保存自动审核配置（全量覆盖，保存后即时生效，不回溯已生成的待办） */
export function saveAutoAuditConfig(payload: AutoAuditConfigPayload): Promise<AutoAuditConfig> {
  return request.put('/admin/auto-audit-config', payload)
}
