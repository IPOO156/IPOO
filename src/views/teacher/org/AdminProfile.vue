<script setup lang="ts">
/**
 * AdminProfile - 管理员个人资料
 *
 * 展示账号基础信息，并维护联系信息（PUT /admin/profile/contact）。
 * 联系信息为全量覆盖语义：六个字段均必填，空串表示清空；
 * 因此进入页面时先从 GET /profile/info 读取当前值回填，避免保存时误清空。
 */
import type { ContactUpdatePayload } from '@/shared/types/teacher'
import { ElMessage } from 'element-plus'
import { Mail, Phone, RefreshCw, Save, School, User } from 'lucide-vue-next'
import { onMounted, reactive, ref } from 'vue'
import { getAdminContactInfo, updateAdminContact } from '@/shared/api/teacher-api'
import { useTeacherMe } from '@/shared/composables/useTeacherMe'

/** 与后端 ValidationConstants.PHONE_PATTERN 一致：空串或 11 位大陆手机号 */
const PHONE_PATTERN = /^(?:1[3-9]\d{9})?$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/

/** 邮箱校验：允许空串（表示清空），否则要求含 @ 与域名点号 */
function isValidEmail(value: string): boolean {
  if (!value) return true
  return EMAIL_PATTERN.test(value) && value.includes('.') && !value.endsWith('.')
}

const { me } = useTeacherMe()

const loading = ref(false)
const saving = ref(false)
const form = reactive<ContactUpdatePayload>({
  email: '',
  phone: '',
  address: '',
  emergencyName: '',
  emergencyRelation: '',
  emergencyPhone: '',
})

function applyContact(
  data: {
    email: string | null
    phone: string | null
    address: string | null
    emergencyName: string | null
    emergencyRelation: string | null
    emergencyPhone: string | null
  } | null,
) {
  form.email = data?.email ?? ''
  form.phone = data?.phone ?? ''
  form.address = data?.address ?? ''
  form.emergencyName = data?.emergencyName ?? ''
  form.emergencyRelation = data?.emergencyRelation ?? ''
  form.emergencyPhone = data?.emergencyPhone ?? ''
}

async function load() {
  loading.value = true
  try {
    applyContact(await getAdminContactInfo())
  } catch {
    applyContact(null)
  } finally {
    loading.value = false
  }
}

async function handleSave() {
  if (!isValidEmail(form.email.trim())) {
    ElMessage.warning('邮箱格式不正确')
    return
  }
  if (!PHONE_PATTERN.test(form.phone.trim())) {
    ElMessage.warning('手机号格式不正确')
    return
  }
  if (!PHONE_PATTERN.test(form.emergencyPhone.trim())) {
    ElMessage.warning('紧急联系人电话格式不正确')
    return
  }
  if (form.phone.trim() && form.phone.trim() === form.emergencyPhone.trim()) {
    ElMessage.warning('手机号与紧急联系人电话不能相同')
    return
  }
  saving.value = true
  try {
    const res = await updateAdminContact({
      email: form.email.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
      emergencyName: form.emergencyName.trim(),
      emergencyRelation: form.emergencyRelation.trim(),
      emergencyPhone: form.emergencyPhone.trim(),
    })
    applyContact(res)
    ElMessage.success('联系信息已保存')
  } catch {
    /* 拦截器已提示 */
  } finally {
    saving.value = false
  }
}

onMounted(() => void load())
</script>

<template>
  <div class="mc-page admin-profile page-enter">
    <div class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">个人资料</h2>
        <p class="mc-page-head__desc">
          查看账号信息并维护联系方式。联系信息保存时整体覆盖，请确认六项内容后再提交。
        </p>
      </div>
      <div class="mc-page-head__actions">
        <el-button :icon="RefreshCw" :loading="loading" @click="load">刷新</el-button>
      </div>
    </div>

    <div class="admin-profile__grid">
      <div class="mc-card">
        <div class="mc-card__head">
          <span class="mc-card__title">账号信息</span>
        </div>
        <div class="mc-card__body">
          <el-descriptions :column="1" border>
            <el-descriptions-item label="姓名">
              <span class="admin-profile__inline"><User :size="14" />{{ me?.name || '-' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="账号">
              {{ me?.userNo || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="角色">
              {{ (me?.roleNames ?? []).join(' / ') || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="所属学校">
              <span class="admin-profile__inline"
                ><School :size="14" />{{ me?.schoolName || '-' }}</span
              >
            </el-descriptions-item>
            <el-descriptions-item label="登录邮箱">
              <span class="admin-profile__inline"><Mail :size="14" />{{ me?.email || '-' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="登录手机号">
              <span class="admin-profile__inline"><Phone :size="14" />{{ me?.phone || '-' }}</span>
            </el-descriptions-item>
          </el-descriptions>
        </div>
      </div>

      <div class="mc-card">
        <div class="mc-card__head">
          <span class="mc-card__title">联系信息</span>
        </div>
        <div class="mc-card__body">
          <el-form v-loading="loading" label-width="108px" @submit.prevent="handleSave">
            <!-- 两列布局：减少纵向高度，保存按钮无需滚动即可触达（窄屏自动堆叠为单列） -->
            <el-row :gutter="18">
              <el-col :xs="24" :sm="12">
                <el-form-item label="邮箱">
                  <el-input v-model="form.email" placeholder="联系邮箱" maxlength="255" />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :sm="12">
                <el-form-item label="手机号">
                  <el-input v-model="form.phone" placeholder="11 位手机号" maxlength="20" />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :sm="12">
                <el-form-item label="通讯地址">
                  <el-input v-model="form.address" placeholder="通讯地址" maxlength="255" />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :sm="12">
                <el-form-item label="紧急联系人">
                  <el-input v-model="form.emergencyName" placeholder="姓名" maxlength="50" />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :sm="12">
                <el-form-item label="与本人关系">
                  <el-input
                    v-model="form.emergencyRelation"
                    placeholder="如：父母 / 配偶"
                    maxlength="30"
                  />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :sm="12">
                <el-form-item label="紧急联系电话">
                  <el-input
                    v-model="form.emergencyPhone"
                    placeholder="11 位手机号"
                    maxlength="20"
                  />
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item>
              <el-button
                type="primary"
                :icon="Save"
                :loading="saving"
                :disabled="saving || loading"
                @click="handleSave"
              >
                保存
              </el-button>
            </el-form-item>
          </el-form>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.admin-profile {
  &__grid {
    display: grid;
    grid-template-columns: minmax(280px, 1fr) minmax(360px, 1.2fr);
    gap: $spacing-lg;

    @media (max-width: 1100px) {
      grid-template-columns: 1fr;
    }
  }

  &__inline {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--el-text-color-regular);
  }
}
</style>
