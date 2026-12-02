/**
 * 教师端/管理端 API 类型 —— 教师端学生档案（/teacher/students）
 */

export interface TeacherStudentAcademicInfo {
  userId: number
  name: string | null
  studentNo: string | null
  grade: string | null
  major: string | null
  degreeType: number | null
  degreeTypeLabel: string | null
  className: string | null
  collegeName: string | null
  gender: number | null
  genderLabel: string | null
  politicalStatus: number | null
  politicalStatusLabel: string | null
  studentStatus: number | null
  studentStatusLabel: string | null
  birthDate: string | null
}

export interface TeacherStudentContactInfo {
  email: string | null
  phone: string | null
  avatar: string | null
  address: string | null
  emergencyName: string | null
  emergencyRelation: string | null
  emergencyPhone: string | null
}

export interface TeacherDimensionProfileItem {
  dimensionCode: string
  dimensionName: string
  score: number | null
  targetScore: number | null
  gap: number | null
  calculationId: number | null
  ruleVersion: number | null
  calculatedAt: string | null
}

/** 学生申报详情（GET /teacher/students/{studentId}/activities/{type}/{activityId}） */
export interface TeacherActivityEvidenceFile {
  file_id: number
  file_name: string
  file_url: string | null
  file_size: number | null
}

export interface TeacherActivityDetail {
  id: number
  type: string
  title: string
  status: number | null
  status_label?: string | null
  semester_id?: number | null
  semester_name?: string | null
  archive_type?: string | null
  archive_type_label?: string | null
  award_type?: string | null
  certificate_no?: string | null
  issuing_unit?: string | null
  valid_until?: string | null
  participant_role?: string | null
  submit_time?: string | null
  audited_at?: string | null
  auditor_name?: string | null
  rejected_reason?: string | null
  correction_reason?: string | null
  current_version?: number | null
  submit_count?: number | null
  detail?: Record<string, unknown> | null
  evidence_files?: TeacherActivityEvidenceFile[] | null
}

/** 教师端学生简历导出结果（POST /teacher/students/{studentId}/resume/export） */
export interface TeacherResumeExportResult {
  exportJobId: number
  status: number
  statusLabel: string
  fileId: number
  downloadUrl: string
  originalName: string | null
  expireAt: string | null
}

/** 教师给学生发送站内通知的入参 */
export interface TeacherStudentNotificationPayload {
  title: string
  content: string
}

/** 教师可批量发送通知的班级选项（GET /teacher/students/notification-classes） */
export interface TeacherNotificationClassItem {
  classId: number
  className: string
  grade: string | null
  majorName: string | null
  studentCount: number
}

/** 班级批量通知入参（POST /teacher/students/notifications/batch） */
export interface TeacherBatchNotificationPayload {
  classId: number
  title: string
  content: string
}

/** 班级批量通知发送结果 */
export interface TeacherBatchNotificationResult {
  classId: number
  className: string | null
  recipientCount: number
}

/** 班级批量通知发送记录（GET /teacher/students/notifications/records） */
export interface TeacherNotificationRecordItem {
  id: number
  classId: number
  className: string | null
  title: string
  content: string
  recipientCount: number
  createdAt: string | null
}

/** 学生花名册列表项（GET /teacher/students） */
export interface TeacherStudentListItem {
  userId: number
  studentNo: string | null
  name: string | null
  gender: number | null
  genderLabel: string | null
  className: string | null
  majorName: string | null
  collegeName: string | null
  grade: string | null
  currentGpa: number | null
  approvedArchiveCount: number | null
  pendingArchiveCount: number | null
}

/** 学生花名册查询参数（GET /teacher/students） */
export interface TeacherStudentQuery {
  scopeType?: number
  scopeId?: number
  semesterId?: number
  grade?: string
  keyword?: string
  page?: number
  per_page?: number
}

/** 学期成绩项（ProfileInfoResponse.semesterGrades） */
export interface TeacherSemesterGradeItem {
  semesterId: number | null
  semester: string | null
  semesterName: string | null
  courseCount: number | null
  totalCredit: number | null
  gpa: number | null
  averageScore: number | null
  rankInClass: number | null
  rankInMajor: number | null
  courses: TeacherCourseGradeItem[] | null
}

/** 单门课程成绩项 */
export interface TeacherCourseGradeItem {
  courseCode: string | null
  courseName: string | null
  courseType: string | null
  credit: number | null
  gpa: number | null
  score: number | null
}

/** 个人兴趣项（ProfileInfoResponse.interests） */
export interface TeacherStudentInterestItem {
  tagName?: string | null
  detailContent?: string | null
  proficiencyLevel?: number | null
  proficiencyLabel?: string | null
}

/** 个人奖项汇总项（ProfileInfoResponse.personalAwards） */
export interface TeacherPersonalAwardItem {
  category: string | null
  totalCount: number | null
  maxLevel: string | null
  latestTime: string | null
}

/** GET /teacher/students/{userId}/profile（isInScope + ProfileInfo 扁平展开） */
export interface TeacherStudentProfile {
  isInScope: boolean
  academicInfo: TeacherStudentAcademicInfo
  contactInfo: TeacherStudentContactInfo
  totalVolunteerHours: number | null
  dimensionProfile: TeacherDimensionProfileItem[]
  /** /profile/info 返回 InterestItem 对象数组（tagName/detailContent/proficiencyLabel…），不是字符串数组 */
  interests: Array<TeacherStudentInterestItem | string> | null
  semesterGrades: TeacherSemesterGradeItem[] | null
  personalAwards: TeacherPersonalAwardItem[] | null
  overallGpa: number | null
  overallAverageScore: number | null
  overallTotalCredit: number | null
  overallCourseCount: number | null
  /** /profile/info 返回 WeaknessItem 对象数组（weaknessType/weaknessDesc/severityLevel…） */
  weaknessAnalysis:
    | Array<{
        weaknessType?: string | null
        weaknessDesc?: string | null
        severityLevel?: number | null
      }>
    | string
    | null
  selfEvaluation: string | null
}

/* 成长时间轴 */

export interface TeacherTimelineSummary {
  experiences: number | null
  skills: number | null
  averageGrowth: number | null
  potential: number | null
}

export interface TeacherTimelineAbilityItem {
  dimensionCode: string | null
  dimensionName: string | null
  score: number | null
}

export interface TeacherTimelineItem {
  id: number
  semesterId: number | null
  semesterName: string | null
  eventAt: string | null
  eventName: string
  content: string | null
  eventType: number
  eventTypeLabel: string
  status: number | null
  statusLabel: string | null
  coverImage: string | null
  sourceId: number | null
  sourceType: string | null
  /** 来源记录当前审批状态；无审批态来源为 null */
  sourceStatus?: number | null
  sourceStatusLabel?: string | null
  /** 带审批态的来源当前非「已通过」时为 true，节点保留但需标注 */
  sourceInvalid?: boolean | null
  abilityData: TeacherTimelineAbilityItem[] | null
  tags: string[] | null
}

export interface TeacherGrowthTimeline {
  summary: TeacherTimelineSummary
  timeline: TeacherTimelineItem[]
  tree: unknown | null
  ring: unknown | null
}

/* 职业规划详情 */

export interface TeacherCareerFeedbackItem {
  id: number
  teacherName: string | null
  feedbackContent: string
  createdAt: string | null
}

export interface TeacherCareerPlanFile {
  fileId: number | null
  fileName: string | null
  fileUrl: string | null
}

export interface TeacherCareerPlanMilestone {
  id: number | null
  milestoneTitle: string | null
  milestoneDate: string | null
  isAchieved: number | null
  proofFileId: number | null
  proofFileName: string | null
  proofFileUrl: string | null
}

export interface TeacherCareerPlanAction {
  id: number | null
  actionTitle: string | null
  actionDesc: string | null
  status: number | null
  statusLabel: string | null
  startDate: string | null
  endDate: string | null
  completionRate: number | null
  files: TeacherCareerPlanFile[] | null
  milestones: TeacherCareerPlanMilestone[] | null
}

export interface TeacherCareerPlanGoal {
  id: number | null
  goalTitle: string | null
  goalDesc: string | null
  targetDate: string | null
  status: number | null
  statusLabel: string | null
  actions: TeacherCareerPlanAction[] | null
}

export interface TeacherCareerPlanReflection {
  id: number | null
  reflectionContent: string | null
  createdAt: string | null
}

export interface TeacherCareerPlanVersion {
  version: number | null
  status: number | null
  statusLabel: string | null
  createdAt: string | null
}

/** GET /teacher/students/{userId}/career-plans/{planId} */
export interface TeacherCareerPlanDetail {
  id: number
  semesterId: number | null
  semesterName: string | null
  title: string
  content: string | null
  requirement: string | null
  progressRate: number | null
  status: number | null
  statusLabel: string | null
  submittedAt: string | null
  currentVersion: number | null
  submitCount: number | null
  auditedAt: string | null
  auditorName: string | null
  rejectedReason: string | null
  source: number | null
  sourceLabel: string | null
  goals: TeacherCareerPlanGoal[] | null
  reflections: TeacherCareerPlanReflection[] | null
  feedbacks: TeacherCareerFeedbackItem[]
  versionHistory: TeacherCareerPlanVersion[] | null
}

export interface TeacherCareerFeedbackPayload {
  feedbackContent: string
  suggestionItems?: string[]
}

export interface TeacherCareerFeedbackResult {
  feedbackId: number
  createdAt: string | null
}

/* 短板与改进建议 */

export interface TeacherWeaknessItem {
  id: number
  weaknessType: string | null
  weaknessDesc: string | null
  severityLevel: number | null
  source: number | null
  sourceLabel: string | null
  isRead: number | null
  createdAt: string | null
}

export interface TeacherImprovementSuggestionPayload {
  weaknessId?: number
  suggestionType: string
  content: string
  relatedGoalId?: number
}

export interface TeacherImprovementSuggestionResult {
  suggestionId: number
  createdAt: string | null
}
