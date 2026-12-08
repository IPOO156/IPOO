/**
 * 教师端/管理端 API 类型 —— 管理端平台配置
 * 与后端 DTO 对齐（context-path /api/v1），字段来源：
 *   - dto/Fmy/growthscorerule/*（成长事件计分规则）
 *   - dto/Fmy/guideconfig/*（评选说明配置）
 *   - service/Fmy/UserImportService（学生账号批量导入）
 *   - service/Lzw/SemesterManageService（学期导入记录）
 *   - dto/Fmy/statistics/response/OrgOverviewResponse（组织下钻）
 *   - service/Fmy/SuggestionService（竞赛联想库导入）
 *   - dto/Fmy/profile/*（个人联系信息）
 */

/* ===================== 成长事件计分规则 ===================== */

/** 计分规则中的一个维度得分项 */
export interface GrowthScoreRuleAbility {
  /** 能力维度编码（ability_dimensions.dimension_code，须存在且启用） */
  dimensionCode: string
  /** 该类事件对维度的得分贡献（0-100） */
  score: number
}

/** 成长事件计分规则（每种来源记录类型仅一条） */
export interface GrowthScoreRule {
  id: number
  /** 来源记录类型编码，如 archives / award_applications */
  sourceType: string
  /** 来源记录类型中文名 */
  sourceTypeLabel: string
  abilities: GrowthScoreRuleAbility[]
  remark: string | null
  createdAt: string | null
  updatedAt: string | null
}

/** 创建/更新计分规则请求体 */
export interface GrowthScoreRulePayload {
  sourceType: string
  abilities: GrowthScoreRuleAbility[]
  remark?: string
}

/* ===================== 评选说明配置 ===================== */

/** 评选必填字段要求项 */
export interface GuideRequirementItem {
  field: string
  label: string
  required: boolean
  description?: string
}

/** 评选说明配置项（未配置的类型 id 为 null） */
export interface GuideConfigItem {
  id: number | null
  /** archive=档案类型 / award=奖项类型 */
  kind: string
  type: string
  typeLabel: string
  title: string
  content: string
  requirements: GuideRequirementItem[]
  notes: string[]
  applyDesc: string
  icon: string | null
  sort: number | null
  status: number | null
  statusLabel: string | null
  updatedAt: string | null
}

/** 评选说明配置列表响应 */
export interface GuideConfigListResult {
  kind: string
  list: GuideConfigItem[]
}

/** 保存评选说明配置请求体（局部更新语义） */
export interface GuideConfigUpdatePayload {
  typeName?: string
  content?: string
  requirements?: GuideRequirementItem[]
  notes?: string[]
  applyDesc?: string
  icon?: string
  sort?: number
  status?: number
}

/* ===================== 学生账号批量导入 ===================== */

/** 导入成功账号的初始凭证（仅本次响应下发一次） */
export interface UserImportCredential {
  userNo: string
  initialPassword: string
  mustChangePassword: boolean
}

/** 导入失败明细 */
export interface UserImportFailItem {
  row: number
  userNo?: string
  reason: string
}

/** 学生账号批量导入结果 */
export interface UserImportResult {
  totalCount: number
  successCount: number
  failCount: number
  failures: UserImportFailItem[]
  credentials: UserImportCredential[]
}

/** 批量导入请求体 */
export interface UserImportPayload {
  schoolId: number
  fileId: number
}

/* ===================== 学期导入记录 ===================== */

/** 学期导入失败明细 */
export interface SemesterImportRecordFailItem {
  row: number
  name: string
  reason: string
}

/** 学期导入历史记录 */
export interface SemesterImportRecord {
  recordId: number
  schoolId: number | null
  operatorId: number | null
  operatorName: string | null
  fileId: number | null
  totalCount: number
  successCount: number
  failCount: number
  failures: SemesterImportRecordFailItem[]
  createdAt: string | null
}

/* ===================== 统计组织下钻 =====================
 * 响应结构与教师端 /teacher/statistics/overview 一致，
 * 直接复用 shared/types/teacher/statistics.ts 的 OrgOverviewStatistics。
 */

/* ===================== 竞赛联想库导入 ===================== */

/** 竞赛名称联想库导入结果 */
export interface CompetitionImportResult {
  totalCount: number
  insertCount: number
  updateCount: number
  schoolId: number | null
}

/* ===================== 管理员个人联系信息 ===================== */

/** 更新联系信息请求体（六字段均必填，空串表示清空） */
export interface ContactUpdatePayload {
  email: string
  phone: string
  address: string
  emergencyName: string
  emergencyRelation: string
  emergencyPhone: string
}

/** 联系信息响应 */
export interface ContactUpdateResult {
  email: string | null
  phone: string | null
  avatar: string | null
  address: string | null
  emergencyName: string | null
  emergencyRelation: string | null
  emergencyPhone: string | null
}
