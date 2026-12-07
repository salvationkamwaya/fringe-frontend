<script setup>
import { ref, computed, onMounted } from 'vue'
import { store } from '../store'
import { t } from '../i18n'
import api from '../api'
import {
  Users, UserPlus, Search, DollarSign, X, AlertCircle,
  Phone, Mail, MapPin, Receipt, Edit3, Trash2, Lock, RefreshCw
} from 'lucide-vue-next'

const emit = defineEmits(['close'])

const isSw = computed(() => store.locale === 'sw')
const canEditCreditLimit = computed(() =>
  store.isOwner || store.user?.role === 'stationery_manager'
)

const activeTab = ref('directory') // 'directory' | 'aging'
const customers = ref([])
const agingData = ref(null)
const searchQuery = ref('')
const loading = ref(false)

// Modals inside Customers
const showCustomerModal = ref(false)
const isEditingCustomer = ref(false)
const editingCustomerId = ref(null)
const originalCreditLimit = ref('')
const savingCustomer = ref(false)
const customerFormError = ref('')

const showPaymentModal = ref(false)
const showStatementModal = ref(false)

const selectedCustomer = ref(null)
const customerStatement = ref(null)

// Register / Edit Form State
const custForm = ref({
  name: '',
  contact_person: '',
  phone: '',
  email: '',
  address: '',
  credit_limit: '150000'
})

// Repayment Form State
const paymentForm = ref({
  amount: '',
  payment_method: 'CASH',
  reference: '',
  notes: ''
})
const paymentSubmitting = ref(false)
const paymentError = ref('')

// Helpers
const formatMoney = (val) => {
  const num = parseFloat(val || 0)
  return isNaN(num) ? '0.00' : num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const getInitials = (name) => {
  const parts = String(name || 'C').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

const getCreditUtilization = (cust) => {
  const limit = parseFloat(cust.credit_limit || 0)
  const bal = parseFloat(cust.current_balance || 0)
  if (limit <= 0) return bal > 0 ? 100 : 0
  return Math.min(100, Math.round((bal / limit) * 100))
}

// Fetch Customers List
const fetchCustomers = async () => {
  loading.value = true
  try {
    const res = await api.get('/pos/customers/')
    customers.value = Array.isArray(res.data) ? res.data : (res.data?.results || [])
  } catch (err) {
    store.showToast(isSw.value ? 'Imeshindwa kupakia wateja.' : 'Failed to load customers.', 'error')
  } finally {
    loading.value = false
  }
}

// Fetch Debtors Aging Report
const fetchAgingReport = async () => {
  try {
    const res = await api.get('/pos/debtors-aging/')
    agingData.value = res.data
  } catch (err) {
    // Non-blocking if aging fails
  }
}

onMounted(() => {
  fetchCustomers()
  fetchAgingReport()
})

const filteredCustomers = computed(() => {
  if (!searchQuery.value.trim()) return customers.value
  const q = searchQuery.value.toLowerCase().trim()
  return customers.value.filter(c =>
    c.name.toLowerCase().includes(q) ||
    (c.phone && c.phone.toLowerCase().includes(q)) ||
    (c.email && c.email.toLowerCase().includes(q)) ||
    (c.contact_person && c.contact_person.toLowerCase().includes(q))
  )
})

// Open Register Modal
const openRegisterModal = () => {
  isEditingCustomer.value = false
  editingCustomerId.value = null
  originalCreditLimit.value = ''
  customerFormError.value = ''
  custForm.value = {
    name: '',
    contact_person: '',
    phone: '',
    email: '',
    address: '',
    credit_limit: '150000'
  }
  showCustomerModal.value = true
}

// Open Edit Modal
const openEditModal = (cust) => {
  isEditingCustomer.value = true
  editingCustomerId.value = cust.id
  originalCreditLimit.value = String(cust.credit_limit ?? '0.00')
  customerFormError.value = ''
  custForm.value = {
    name: cust.name || '',
    contact_person: cust.contact_person || '',
    phone: cust.phone || '',
    email: cust.email || '',
    address: cust.address || '',
    credit_limit: String(cust.credit_limit ?? '0.00')
  }
  showCustomerModal.value = true
}

// Save (Register or Edit) Customer
const handleSaveCustomer = async () => {
  if (!custForm.value.name.trim()) {
    customerFormError.value = isSw.value
      ? 'Jina la mteja au biashara linahitajika.'
      : 'Customer business or individual name is required.'
    return
  }

  savingCustomer.value = true
  customerFormError.value = ''

  try {
    const payload = {
      name: custForm.value.name.trim(),
      contact_person: custForm.value.contact_person.trim(),
      phone: custForm.value.phone.trim(),
      email: custForm.value.email.trim(),
      address: custForm.value.address.trim()
    }

    if (!isEditingCustomer.value) {
      payload.credit_limit = custForm.value.credit_limit || '0.00'
      const res = await api.post('/pos/customers/', payload)
      store.showToast(
        isSw.value
          ? `Mteja "${res.data.name}" amesajiliwa!`
          : `Customer "${res.data.name}" registered successfully!`,
        'success'
      )
    } else {
      if (canEditCreditLimit.value) {
        payload.credit_limit = custForm.value.credit_limit || '0.00'
      }
      const res = await api.patch(`/pos/customers/${editingCustomerId.value}/`, payload)
      store.showToast(
        isSw.value
          ? `Taarifa za "${res.data.name}" zimesasishwa!`
          : `Customer "${res.data.name}" updated successfully!`,
        'success'
      )
    }

    showCustomerModal.value = false
    await fetchCustomers()
    await fetchAgingReport()
  } catch (err) {
    customerFormError.value =
      err.response?.data?.detail ||
      err.response?.data?.error ||
      err.response?.data?.name?.[0] ||
      err.response?.data?.email?.[0] ||
      (isSw.value ? 'Imeshindwa kuhifadhi taarifa za mteja.' : 'Failed to save customer.')
  } finally {
    savingCustomer.value = false
  }
}

// Delete Customer (Manager/Owner only, zero balance)
const handleDeleteCustomer = async (cust) => {
  const confirmed = await store.confirm({
    title: isSw.value ? 'Futa Akaunti ya Mteja?' : 'Delete Customer Account?',
    message: isSw.value
      ? 'Akaunti hii ya mteja itaondolewa kabisa. Hakikisha hana deni linalodaiwa.'
      : 'This customer account will be permanently removed. Only accounts with zero balance can be deleted.',
    itemLabel: cust.name,
    confirmText: isSw.value ? 'Ndio, Futa' : 'Yes, Delete',
    cancelText: isSw.value ? 'Ghairi' : 'Cancel',
    variant: 'danger'
  })
  if (!confirmed) return

  try {
    await api.delete(`/pos/customers/${cust.id}/`)
    store.showToast(
      isSw.value ? `Mteja "${cust.name}" amefutwa.` : `Customer "${cust.name}" deleted.`,
      'info'
    )
    await fetchCustomers()
    await fetchAgingReport()
  } catch (err) {
    store.showToast(
      err.response?.data?.error || err.response?.data?.detail || 'Failed to delete customer.',
      'error'
    )
  }
}

// Open Payment Dialog
const openPaymentDialog = (cust) => {
  selectedCustomer.value = cust
  paymentForm.value = {
    amount: '',
    payment_method: 'CASH',
    reference: '',
    notes: ''
  }
  paymentError.value = ''
  showPaymentModal.value = true
}

// Submit Customer Repayment
const submitRepayment = async () => {
  if (!selectedCustomer.value) return
  paymentSubmitting.value = true
  paymentError.value = ''

  try {
    await api.post(`/pos/customers/${selectedCustomer.value.id}/record_payment/`, paymentForm.value)
    store.showToast(
      isSw.value
        ? `Malipo ya TSH ${formatMoney(paymentForm.value.amount)} yamerekodiwa kwa ${selectedCustomer.value.name}!`
        : `Repayment of TSH ${formatMoney(paymentForm.value.amount)} recorded for ${selectedCustomer.value.name}!`,
      'success'
    )
    showPaymentModal.value = false
    await fetchCustomers()
    await fetchAgingReport()
    await store.fetchActiveShift()
  } catch (err) {
    paymentError.value = err.response?.data?.error || err.response?.data?.detail || 'Failed to record repayment.'
  } finally {
    paymentSubmitting.value = false
  }
}

// Open Statement Dialog
const openStatementDialog = async (cust) => {
  selectedCustomer.value = cust
  customerStatement.value = null
  showStatementModal.value = true
  try {
    const res = await api.get(`/pos/customers/${cust.id}/statement/`)
    customerStatement.value = res.data
  } catch (err) {
    store.showToast('Failed to fetch account statement.', 'error')
  }
}
</script>

<template>
  <div class="customers-page" :data-theme="store.theme">
    <div class="customers-shell">
      <!-- Page Header -->
      <header class="page-header">
        <div class="header-left">
          <div class="header-icon">
            <Users :size="20" />
          </div>
          <div>
            <h2>{{ t('cust.title') }}</h2>
            <p class="header-sub">{{ t('cust.subtitle') }}</p>
          </div>
        </div>

        <div class="header-center">
          <div class="segmented-tabs">
            <button
              type="button"
              class="seg-tab"
              :class="{ active: activeTab === 'directory' }"
              @click="activeTab = 'directory'"
            >
              <span>{{ t('cust.tabDirectory') }}</span>
              <span class="seg-count">{{ customers.length }}</span>
            </button>
            <button
              type="button"
              class="seg-tab"
              :class="{ active: activeTab === 'aging' }"
              @click="activeTab = 'aging'"
            >
              <span>{{ t('cust.tabAging') }}</span>
            </button>
          </div>
        </div>

        <div class="header-right">
          <button type="button" class="btn-neutral" @click="fetchCustomers" :title="t('common.refresh')">
            <RefreshCw :size="15" :class="{ 'spin-anim': loading }" />
          </button>
          <button type="button" class="btn-neutral" @click="emit('close')">
            <X :size="15" />
            <span>{{ t('common.backToPos') }}</span>
          </button>
        </div>
      </header>

      <!-- TAB 1: CUSTOMER DIRECTORY -->
      <section v-if="activeTab === 'directory'" class="tab-panel">
        <!-- Toolbar -->
        <div class="directory-toolbar">
          <div class="search-field">
            <Search :size="16" class="search-ico" />
            <input
              v-model="searchQuery"
              type="text"
              :placeholder="t('cust.searchPlaceholder')"
              class="search-inp"
            />
          </div>

          <button type="button" class="btn-primary-cta" @click="openRegisterModal">
            <UserPlus :size="16" />
            <span>{{ t('cust.registerNew') }}</span>
          </button>
        </div>

        <!-- Loading / Empty / Cards Grid -->
        <div v-if="loading" class="empty-card">
          <div class="spinner"></div>
          <p>{{ t('common.refresh') }}...</p>
        </div>

        <div v-else-if="filteredCustomers.length === 0" class="empty-card">
          <div class="empty-ico-box">
            <Users :size="28" />
          </div>
          <h3>{{ t('cust.emptyTitle') }}</h3>
          <p>{{ t('cust.emptySub') }}</p>
          <button type="button" class="btn-primary-cta mt-2" @click="openRegisterModal">
            <UserPlus :size="15" />
            <span>{{ t('cust.registerNew') }}</span>
          </button>
        </div>

        <div v-else class="cards-grid">
          <article
            v-for="cust in filteredCustomers"
            :key="cust.id"
            class="cust-card"
          >
            <!-- Card Top: Avatar + Name + Status Pill -->
            <div class="cc-head">
              <div class="cc-identity">
                <div class="cc-avatar">{{ getInitials(cust.name) }}</div>
                <div class="cc-title-col">
                  <h3 class="cc-name">{{ cust.name }}</h3>
                  <span v-if="cust.contact_person" class="cc-contact-person">
                    {{ isSw ? 'Mwakilishi:' : 'Attn:' }} {{ cust.contact_person }}
                  </span>
                  <span v-else class="cc-contact-person muted">
                    {{ isSw ? 'Akaunti ya Mkopo' : 'Credit Account' }}
                  </span>
                </div>
              </div>

              <span
                class="cc-status-pill"
                :class="parseFloat(cust.current_balance) > 0 ? 'status-debt' : 'status-clear'"
              >
                <span class="status-dot"></span>
                <span>{{ parseFloat(cust.current_balance) > 0 ? (isSw ? 'ANADAIWA' : 'DEBT DUE') : (isSw ? 'SAFI' : 'CLEAR') }}</span>
              </span>
            </div>

            <!-- Contact Info -->
            <div class="cc-meta-list">
              <div v-if="cust.phone" class="cc-meta-row">
                <Phone :size="13" class="cc-meta-ico" />
                <span>{{ cust.phone }}</span>
              </div>
              <div v-if="cust.email" class="cc-meta-row">
                <Mail :size="13" class="cc-meta-ico" />
                <span class="truncate">{{ cust.email }}</span>
              </div>
              <div v-if="cust.address" class="cc-meta-row">
                <MapPin :size="13" class="cc-meta-ico" />
                <span class="truncate">{{ cust.address }}</span>
              </div>
              <div v-if="!cust.phone && !cust.email && !cust.address" class="cc-meta-row empty-meta">
                <span>{{ isSw ? 'Hakuna mawasiliano yaliyoongezwa bado' : 'No contact details added yet' }}</span>
              </div>
            </div>

            <!-- Financials Panel -->
            <div class="cc-finance-box">
              <div class="cc-fin-grid">
                <div class="cc-fin-item">
                  <span class="cc-fin-lbl">{{ isSw ? 'Kikomo' : 'Credit Limit' }}</span>
                  <strong class="cc-fin-val">TSH {{ formatMoney(cust.credit_limit) }}</strong>
                </div>
                <div class="cc-fin-item">
                  <span class="cc-fin-lbl">{{ isSw ? 'Anadaiwa' : 'Amount Owed' }}</span>
                  <strong
                    class="cc-fin-val"
                    :class="parseFloat(cust.current_balance) > 0 ? 'val-danger' : ''"
                  >
                    TSH {{ formatMoney(cust.current_balance) }}
                  </strong>
                </div>
                <div class="cc-fin-item">
                  <span class="cc-fin-lbl">{{ isSw ? 'Salio Huru' : 'Available' }}</span>
                  <strong class="cc-fin-val val-positive">
                    TSH {{ formatMoney(cust.available_credit) }}
                  </strong>
                </div>
              </div>

              <!-- Credit Utilization Bar -->
              <div class="cc-util-row">
                <div class="cc-util-track">
                  <div
                    class="cc-util-fill"
                    :class="{ high: getCreditUtilization(cust) >= 80 }"
                    :style="{ width: `${getCreditUtilization(cust)}%` }"
                  ></div>
                </div>
                <span class="cc-util-pct">{{ getCreditUtilization(cust) }}% {{ isSw ? 'imetumika' : 'used' }}</span>
              </div>
            </div>

            <!-- Card Footer Actions -->
            <div class="cc-actions">
              <button
                v-if="parseFloat(cust.current_balance) > 0"
                type="button"
                class="btn-card-primary"
                @click="openPaymentDialog(cust)"
              >
                <DollarSign :size="14" />
                <span>{{ isSw ? 'Rekodi Malipo' : 'Record Payment' }}</span>
              </button>

              <button
                type="button"
                class="btn-card-neutral"
                @click="openEditModal(cust)"
              >
                <Edit3 :size="14" />
                <span>{{ isSw ? 'Hariri' : 'Edit' }}</span>
              </button>

              <button
                type="button"
                class="btn-card-neutral"
                @click="openStatementDialog(cust)"
              >
                <Receipt :size="14" />
                <span>{{ isSw ? 'Taarifa' : 'Statement' }}</span>
              </button>

              <button
                v-if="canEditCreditLimit && parseFloat(cust.current_balance) <= 0"
                type="button"
                class="btn-card-icon-danger"
                :title="isSw ? 'Futa Mteja' : 'Delete Customer'"
                @click="handleDeleteCustomer(cust)"
              >
                <Trash2 :size="14" />
              </button>
            </div>
          </article>
        </div>
      </section>

      <!-- TAB 2: DEBTORS AGING REPORT -->
      <section v-else-if="activeTab === 'aging'" class="tab-panel">
        <div v-if="agingData" class="aging-stack">
          <div class="aging-kpi-grid">
            <div class="aging-kpi">
              <span class="ak-lbl">Current (0–30 Days)</span>
              <strong class="ak-val">TSH {{ formatMoney(agingData.summary.total_current) }}</strong>
              <span class="ak-sub">Within standard term</span>
            </div>
            <div class="aging-kpi">
              <span class="ak-lbl">31 – 60 Days</span>
              <strong class="ak-val">TSH {{ formatMoney(agingData.summary.total_31_60) }}</strong>
              <span class="ak-sub">Due for reminder</span>
            </div>
            <div class="aging-kpi">
              <span class="ak-lbl">61 – 90 Days</span>
              <strong class="ak-val">TSH {{ formatMoney(agingData.summary.total_61_90) }}</strong>
              <span class="ak-sub">Overdue review</span>
            </div>
            <div class="aging-kpi">
              <span class="ak-lbl">90+ Days</span>
              <strong class="ak-val" :class="{ 'val-danger': parseFloat(agingData.summary.total_90_plus) > 0 }">
                TSH {{ formatMoney(agingData.summary.total_90_plus) }}
              </strong>
              <span class="ak-sub">Account hold review</span>
            </div>
            <div class="aging-kpi is-total">
              <span class="ak-lbl">Grand Total Debtors</span>
              <strong class="ak-val" :class="{ 'val-danger': parseFloat(agingData.summary.grand_total_debt) > 0 }">
                TSH {{ formatMoney(agingData.summary.grand_total_debt) }}
              </strong>
              <span class="ak-sub">{{ agingData.summary.debtors_count }} Outstanding Accounts</span>
            </div>
          </div>

          <div class="table-card">
            <table class="clean-table">
              <thead>
                <tr>
                  <th>Customer / Account</th>
                  <th>Phone</th>
                  <th class="text-right">Credit Limit</th>
                  <th class="text-right">0–30 Days</th>
                  <th class="text-right">31–60 Days</th>
                  <th class="text-right">61–90 Days</th>
                  <th class="text-right">90+ Days</th>
                  <th class="text-right">Balance Due</th>
                  <th class="text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="d in agingData.debtors" :key="d.customer_id">
                  <td class="bold-cell">{{ d.customer_name }}</td>
                  <td>{{ d.phone || '—' }}</td>
                  <td class="text-right num-cell">TSH {{ formatMoney(d.credit_limit) }}</td>
                  <td class="text-right num-cell">TSH {{ formatMoney(d.current_0_30) }}</td>
                  <td class="text-right num-cell">TSH {{ formatMoney(d.aging_31_60) }}</td>
                  <td class="text-right num-cell">TSH {{ formatMoney(d.aging_61_90) }}</td>
                  <td class="text-right num-cell" :class="{ 'val-danger': parseFloat(d.aging_90_plus) > 0 }">
                    TSH {{ formatMoney(d.aging_90_plus) }}
                  </td>
                  <td class="text-right num-cell bold-cell val-danger">TSH {{ formatMoney(d.total_balance) }}</td>
                  <td class="text-center">
                    <button
                      type="button"
                      class="btn-table-primary"
                      @click="openPaymentDialog({ id: d.customer_id, name: d.customer_name, current_balance: d.total_balance })"
                    >
                      Receive Payment
                    </button>
                  </td>
                </tr>
                <tr v-if="agingData.debtors.length === 0">
                  <td colspan="9" class="empty-table-cell">
                    All customer credit accounts are fully settled. Zero outstanding debtors.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>

    <!-- SUB-MODAL 1: REGISTER OR EDIT CUSTOMER -->
    <div v-if="showCustomerModal" class="dialog-overlay" @click.self="showCustomerModal = false">
      <div class="dialog-card">
        <div class="dialog-head">
          <div>
            <h3>
              {{
                isEditingCustomer
                  ? (isSw ? 'Hariri Taarifa za Mteja' : 'Edit Customer Account')
                  : (isSw ? 'Sajili Mteja Mpya' : 'Register New Customer Account')
              }}
            </h3>
            <p class="dialog-sub">
              {{
                isEditingCustomer
                  ? (isSw ? 'Sasisha jina, mawasiliano, anwani au kikomo cha mkopo.' : 'Update contact details, address, or approved credit limit.')
                  : (isSw ? 'Fungua akaunti ya mkopo kwa shule, ofisi au mteja wa kudumu.' : 'Create a credit account for schools, offices, or regular clients.')
              }}
            </p>
          </div>
          <button type="button" class="btn-icon-close" @click="showCustomerModal = false">
            <X :size="17" />
          </button>
        </div>

        <form @submit.prevent="handleSaveCustomer" class="dialog-form">
          <div v-if="customerFormError" class="form-error-box">
            <AlertCircle :size="15" />
            <span>{{ customerFormError }}</span>
          </div>

          <div class="field-group">
            <label>{{ isSw ? 'Jina la Biashara / Shule / Mteja' : 'Business / School / Client Name' }} <span class="req">*</span></label>
            <input
              v-model="custForm.name"
              type="text"
              placeholder="e.g. Apex Academy"
              required
              class="field-input"
            />
          </div>

          <div class="field-grid-2">
            <div class="field-group">
              <label>{{ isSw ? 'Mwakilishi / Mtu wa Mawasiliano' : 'Contact Person' }}</label>
              <input
                v-model="custForm.contact_person"
                type="text"
                placeholder="e.g. Principal Banda"
                class="field-input"
              />
            </div>
            <div class="field-group">
              <label>{{ isSw ? 'Namba ya Simu' : 'Phone Number' }}</label>
              <input
                v-model="custForm.phone"
                type="text"
                placeholder="e.g. 0712 345 678"
                class="field-input"
              />
            </div>
          </div>

          <div class="field-grid-2">
            <div class="field-group">
              <label>{{ isSw ? 'Barua Pepe' : 'Email Address' }}</label>
              <input
                v-model="custForm.email"
                type="email"
                placeholder="e.g. accounts@client.co.tz"
                class="field-input"
              />
            </div>
            <div class="field-group">
              <label class="label-inline">
                <span>{{ isSw ? 'Kikomo cha Mkopo (TSH)' : 'Approved Credit Limit (TSH)' }} <span class="req">*</span></span>
                <span v-if="isEditingCustomer && !canEditCreditLimit" class="lock-hint">
                  <Lock :size="11" /> {{ isSw ? 'Meneja pekee' : 'Manager only' }}
                </span>
              </label>
              <input
                v-model="custForm.credit_limit"
                type="number"
                step="0.01"
                min="0"
                required
                :disabled="isEditingCustomer && !canEditCreditLimit"
                class="field-input"
              />
            </div>
          </div>

          <div class="field-group">
            <label>{{ isSw ? 'Anwani / Mahali' : 'Physical Address' }}</label>
            <input
              v-model="custForm.address"
              type="text"
              placeholder="Plot / Street / Area"
              class="field-input"
            />
          </div>

          <div class="dialog-footer">
            <button type="button" class="btn-neutral" @click="showCustomerModal = false">
              {{ isSw ? 'Ghairi' : 'Cancel' }}
            </button>
            <button type="submit" class="btn-primary-cta" :disabled="savingCustomer">
              <RefreshCw v-if="savingCustomer" :size="14" class="spin-anim" />
              <span>
                {{
                  isEditingCustomer
                    ? (isSw ? 'Hifadhi Mabadiliko' : 'Save Changes')
                    : (isSw ? 'Sajili Mteja' : 'Register Customer')
                }}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- SUB-MODAL 2: RECORD CUSTOMER REPAYMENT -->
    <div v-if="showPaymentModal" class="dialog-overlay" @click.self="showPaymentModal = false">
      <div class="dialog-card">
        <div class="dialog-head">
          <div>
            <h3>{{ isSw ? 'Rekodi Malipo ya Deni' : 'Record Customer Repayment' }}</h3>
            <p class="dialog-sub">{{ selectedCustomer?.name }}</p>
          </div>
          <button type="button" class="btn-icon-close" @click="showPaymentModal = false">
            <X :size="17" />
          </button>
        </div>

        <div class="due-banner">
          <span>{{ isSw ? 'Deni Linalodaiwa Sasa:' : 'Current Amount Due:' }}</span>
          <strong class="val-danger">TSH {{ formatMoney(selectedCustomer?.current_balance) }}</strong>
        </div>

        <form @submit.prevent="submitRepayment" class="dialog-form">
          <div v-if="paymentError" class="form-error-box">
            <AlertCircle :size="15" />
            <span>{{ paymentError }}</span>
          </div>

          <div class="field-group">
            <label>{{ isSw ? 'Kiasi Kilichopokelewa (TSH)' : 'Payment Amount Received (TSH)' }} <span class="req">*</span></label>
            <input
              v-model="paymentForm.amount"
              type="number"
              step="0.01"
              min="0.01"
              :max="selectedCustomer?.current_balance"
              required
              placeholder="0.00"
              class="field-input amount-input"
            />
          </div>

          <div class="field-group">
            <label>{{ isSw ? 'Njia ya Malipo' : 'Payment Method' }}</label>
            <div class="method-grid">
              <label
                v-for="m in ['CASH', 'MOBILE_MONEY', 'BANK_TRANSFER', 'CHEQUE']"
                :key="m"
                class="method-pill"
                :class="{ active: paymentForm.payment_method === m }"
              >
                <input type="radio" v-model="paymentForm.payment_method" :value="m" class="sr-only" />
                <span>{{ m.replace('_', ' ') }}</span>
              </label>
            </div>
          </div>

          <div class="field-grid-2">
            <div class="field-group">
              <label>{{ isSw ? 'Namba ya Risiti / Rejea' : 'Receipt / Reference #' }}</label>
              <input v-model="paymentForm.reference" type="text" placeholder="e.g. RCPT-0128" class="field-input" />
            </div>
            <div class="field-group">
              <label>{{ isSw ? 'Maelezo' : 'Notes' }}</label>
              <input v-model="paymentForm.notes" type="text" placeholder="Paid by..." class="field-input" />
            </div>
          </div>

          <div class="dialog-footer">
            <button type="button" class="btn-neutral" @click="showPaymentModal = false">
              {{ isSw ? 'Ghairi' : 'Cancel' }}
            </button>
            <button type="submit" class="btn-primary-cta" :disabled="paymentSubmitting">
              {{ paymentSubmitting ? (isSw ? 'Inahifadhi...' : 'Recording...') : (isSw ? 'Thibitisha Malipo' : 'Confirm Repayment') }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- SUB-MODAL 3: ACCOUNT STATEMENT -->
    <div v-if="showStatementModal" class="dialog-overlay" @click.self="showStatementModal = false">
      <div class="dialog-card statement-dialog">
        <div class="dialog-head">
          <div>
            <h3>{{ isSw ? 'Taarifa ya Akaunti:' : 'Account Statement:' }} {{ selectedCustomer?.name }}</h3>
            <p class="dialog-sub">{{ isSw ? 'Historia ya manunuzi ya mkopo na marejesho' : 'Ledger of credit purchases and debt repayments' }}</p>
          </div>
          <button type="button" class="btn-icon-close" @click="showStatementModal = false">
            <X :size="17" />
          </button>
        </div>

        <div class="statement-kpi-strip">
          <div class="sk-box">
            <span>Credit Limit</span>
            <strong>TSH {{ formatMoney(customerStatement?.customer?.credit_limit) }}</strong>
          </div>
          <div class="sk-box">
            <span>Balance Due</span>
            <strong :class="{ 'val-danger': parseFloat(customerStatement?.customer?.current_balance || 0) > 0 }">
              TSH {{ formatMoney(customerStatement?.customer?.current_balance) }}
            </strong>
          </div>
          <div class="sk-box">
            <span>Available Credit</span>
            <strong class="val-positive">TSH {{ formatMoney(customerStatement?.customer?.available_credit) }}</strong>
          </div>
        </div>

        <div class="statement-scroll">
          <table class="clean-table">
            <thead>
              <tr>
                <th>Date &amp; Time</th>
                <th>Type</th>
                <th>Method / Ref</th>
                <th class="text-right">Amount</th>
                <th class="text-right">Balance After</th>
                <th>Recorded By</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="tx in customerStatement?.transactions" :key="tx.id">
                <td>{{ new Date(tx.created_at).toLocaleString() }}</td>
                <td>
                  <span class="tx-pill" :class="tx.transaction_type === 'CREDIT_SALE' ? 'tx-sale' : 'tx-repay'">
                    {{ tx.transaction_type === 'CREDIT_SALE' ? 'Credit Purchase' : 'Repayment' }}
                  </span>
                </td>
                <td>{{ tx.payment_method || '—' }} {{ tx.reference ? `(${tx.reference})` : '' }}</td>
                <td class="text-right num-cell bold-cell" :class="tx.transaction_type === 'CREDIT_SALE' ? 'val-danger' : 'val-positive'">
                  {{ tx.transaction_type === 'CREDIT_SALE' ? '+' : '-' }} TSH {{ formatMoney(tx.amount) }}
                </td>
                <td class="text-right num-cell bold-cell">TSH {{ formatMoney(tx.balance_after) }}</td>
                <td>{{ tx.recorded_by_name || 'Cashier' }}</td>
              </tr>
              <tr v-if="!customerStatement?.transactions || customerStatement.transactions.length === 0">
                <td colspan="6" class="empty-table-cell">No credit transactions on this account yet.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ============================================================
   RESTRAINED NEUTRAL PALETTE — COLOR ONLY IN BUTTONS & STATUS
   ============================================================ */
.customers-page {
  --c-bg: #0b1120;
  --c-surface: #111827;
  --c-elevated: #1e293b;
  --c-border: rgba(148, 163, 184, 0.16);
  --c-border-strong: rgba(148, 163, 184, 0.28);
  --c-text: #f8fafc;
  --c-text-sec: #cbd5e1;
  --c-muted: #94a3b8;
  --c-accent: #4f46e5;
  --c-accent-hover: #4338ca;
  --c-positive: #34d399;
  --c-positive-bg: rgba(16, 185, 129, 0.14);
  --c-danger: #fb7185;
  --c-danger-bg: rgba(239, 68, 68, 0.14);
  --c-shadow: 0 2px 10px rgba(0, 0, 0, 0.25);

  width: 100%;
  min-height: 100%;
  flex: 1 0 auto;
  background: var(--c-bg);
  color: var(--c-text);
}

.customers-page[data-theme="light"] {
  --c-bg: #f8fafc;
  --c-surface: #ffffff;
  --c-elevated: #f8fafc;
  --c-border: #e2e8f0;
  --c-border-strong: #cbd5e1;
  --c-text: #0f172a;
  --c-text-sec: #334155;
  --c-muted: #64748b;
  --c-accent: #4f46e5;
  --c-accent-hover: #4338ca;
  --c-positive: #059669;
  --c-positive-bg: #ecfdf5;
  --c-danger: #dc2626;
  --c-danger-bg: #fef2f2;
  --c-shadow: 0 1px 3px rgba(15, 23, 42, 0.05), 0 4px 12px rgba(15, 23, 42, 0.03);
}

.customers-shell {
  max-width: 1440px;
  margin: 0 auto;
  padding: 20px 24px 80px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* Header */
.page-header {
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 16px;
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  box-shadow: var(--c-shadow);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.header-icon {
  width: 42px;
  height: 42px;
  border-radius: 11px;
  background: var(--c-elevated);
  border: 1px solid var(--c-border);
  color: var(--c-text-sec);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.header-left h2 {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 800;
  color: var(--c-text);
  letter-spacing: -0.01em;
}

.header-sub {
  margin: 2px 0 0;
  font-size: 0.8rem;
  color: var(--c-muted);
}

.segmented-tabs {
  display: inline-flex;
  background: var(--c-elevated);
  border: 1px solid var(--c-border);
  border-radius: 11px;
  padding: 4px;
  gap: 4px;
}

.seg-tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 16px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--c-muted);
  font-size: 0.84rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.16s ease;
}

.seg-tab:hover {
  color: var(--c-text);
}

.seg-tab.active {
  background: var(--c-accent);
  color: #ffffff;
  box-shadow: 0 2px 8px rgba(79, 70, 229, 0.28);
}

.seg-count {
  font-size: 0.72rem;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.18);
  color: inherit;
}

.seg-tab.active .seg-count {
  background: rgba(255, 255, 255, 0.22);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* Shared Buttons */
.btn-neutral {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px 13px;
  border-radius: 10px;
  border: 1px solid var(--c-border-strong);
  background: var(--c-surface);
  color: var(--c-text-sec);
  font-size: 0.83rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-neutral:hover {
  background: var(--c-elevated);
  color: var(--c-text);
}

.btn-primary-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 10px 18px;
  border-radius: 10px;
  border: none;
  background: var(--c-accent);
  color: #ffffff;
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(79, 70, 229, 0.26);
  transition: all 0.16s ease;
}

.btn-primary-cta:hover:not(:disabled) {
  background: var(--c-accent-hover);
  transform: translateY(-1px);
}

.btn-primary-cta:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

/* Directory Toolbar */
.tab-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.directory-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.search-field {
  flex: 1;
  min-width: 240px;
  max-width: 440px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 14px;
  border-radius: 11px;
  background: var(--c-surface);
  border: 1px solid var(--c-border-strong);
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.search-field:focus-within {
  border-color: var(--c-accent);
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.14);
}

.search-ico {
  color: var(--c-muted);
  flex-shrink: 0;
}

.search-inp {
  width: 100%;
  border: none !important;
  outline: none !important;
  box-shadow: none !important;
  background: transparent !important;
  padding: 0 !important;
  color: var(--c-text);
  font-size: 0.88rem;
}

.search-inp::placeholder {
  color: var(--c-muted);
}

/* Empty / Loading State */
.empty-card {
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 18px;
  padding: 48px 28px;
  max-width: 460px;
  margin: 32px auto;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  box-shadow: var(--c-shadow);
}

.empty-ico-box {
  width: 54px;
  height: 54px;
  border-radius: 14px;
  background: var(--c-elevated);
  border: 1px solid var(--c-border);
  color: var(--c-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 6px;
}

.empty-card h3 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  color: var(--c-text);
}

.empty-card p {
  margin: 0;
  font-size: 0.85rem;
  color: var(--c-muted);
  line-height: 1.5;
}

.mt-2 { margin-top: 10px; }

/* Customer Cards Grid */
.cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
  gap: 16px;
}

.cust-card {
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 16px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  overflow: hidden;
  box-shadow: var(--c-shadow);
  transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
}

.cust-card:hover {
  border-color: var(--c-border-strong);
  transform: translateY(-2px);
}

.cc-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.cc-identity {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.cc-avatar {
  width: 42px;
  height: 42px;
  border-radius: 11px;
  background: var(--c-elevated);
  border: 1px solid var(--c-border);
  color: var(--c-text);
  font-size: 0.88rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  letter-spacing: 0.02em;
}

.cc-title-col {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cc-name {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: var(--c-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cc-contact-person {
  font-size: 0.78rem;
  color: var(--c-muted);
  font-weight: 500;
}

.cc-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.68rem;
  font-weight: 800;
  padding: 4px 9px;
  border-radius: 999px;
  letter-spacing: 0.04em;
  flex-shrink: 0;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.cc-status-pill.status-clear {
  background: var(--c-positive-bg);
  color: var(--c-positive);
}

.cc-status-pill.status-debt {
  background: var(--c-danger-bg);
  color: var(--c-danger);
}

/* Contact Meta */
.cc-meta-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-height: 22px;
}

.cc-meta-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.81rem;
  color: var(--c-text-sec);
}

.cc-meta-row.empty-meta {
  color: var(--c-muted);
  font-style: italic;
  font-size: 0.78rem;
}

.cc-meta-ico {
  color: var(--c-muted);
  flex-shrink: 0;
}

.truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Financials Panel */
.cc-finance-box {
  background: var(--c-elevated);
  border: 1px solid var(--c-border);
  border-radius: 12px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.cc-fin-grid {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.cc-fin-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.cc-fin-lbl {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--c-muted);
  white-space: nowrap;
}

.cc-fin-val {
  font-size: 0.88rem;
  font-weight: 800;
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  text-align: right;
}

.val-danger { color: var(--c-danger) !important; }
.val-positive { color: var(--c-positive) !important; }

.cc-util-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.cc-util-track {
  flex: 1;
  height: 5px;
  border-radius: 999px;
  background: var(--c-border);
  overflow: hidden;
}

.cc-util-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--c-accent);
  transition: width 0.3s ease;
}

.cc-util-fill.high {
  background: var(--c-danger);
}

.cc-util-pct {
  font-size: 0.71rem;
  font-weight: 700;
  color: var(--c-muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

/* Card Footer Actions */
.cc-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 2px;
}

.btn-card-primary {
  flex: 1 0 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px 12px;
  border-radius: 9px;
  border: none;
  background: var(--c-accent);
  color: #ffffff;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s ease;
}

.btn-card-primary:hover {
  background: var(--c-accent-hover);
}

.btn-card-neutral {
  flex: 1 1 96px;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px 12px;
  border-radius: 9px;
  border: 1px solid var(--c-border-strong);
  background: var(--c-surface);
  color: var(--c-text-sec);
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-card-neutral:hover {
  background: var(--c-elevated);
  color: var(--c-text);
}

.btn-card-icon-danger {
  width: 36px;
  height: 36px;
  border-radius: 9px;
  border: 1px solid var(--c-border);
  background: transparent;
  color: var(--c-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.15s ease;
}

.btn-card-icon-danger:hover {
  background: var(--c-danger-bg);
  border-color: var(--c-danger);
  color: var(--c-danger);
}

/* Aging Tab */
.aging-stack {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.aging-kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 12px;
}

.aging-kpi {
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 14px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  box-shadow: var(--c-shadow);
}

.aging-kpi.is-total {
  border-color: var(--c-border-strong);
}

.ak-lbl {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--c-muted);
}

.ak-val {
  font-size: 1.15rem;
  font-weight: 800;
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}

.ak-sub {
  font-size: 0.75rem;
  color: var(--c-muted);
}

.table-card {
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 16px;
  overflow-x: auto;
  box-shadow: var(--c-shadow);
}

.clean-table {
  width: 100%;
  border-collapse: collapse;
  min-width: 760px;
}

.clean-table th {
  text-align: left;
  padding: 12px 14px;
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--c-muted);
  background: var(--c-elevated);
  border-bottom: 1px solid var(--c-border);
  white-space: nowrap;
}

.clean-table td {
  padding: 12px 14px;
  font-size: 0.84rem;
  color: var(--c-text-sec);
  border-bottom: 1px solid var(--c-border);
}

.bold-cell { font-weight: 700; color: var(--c-text); }
.num-cell { font-variant-numeric: tabular-nums; }
.text-right { text-align: right !important; }
.text-center { text-align: center !important; }

.empty-table-cell {
  text-align: center;
  padding: 36px 16px !important;
  color: var(--c-muted);
}

.btn-table-primary {
  padding: 6px 12px;
  border-radius: 8px;
  border: none;
  background: var(--c-accent);
  color: #ffffff;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.btn-table-primary:hover {
  background: var(--c-accent-hover);
}

/* Sub-Modals */
.dialog-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.58);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 1200;
}

.dialog-card {
  width: 100%;
  max-width: 520px;
  max-height: calc(100vh - 32px);
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 18px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.statement-dialog {
  max-width: 820px;
}

.dialog-head {
  padding: 18px 22px;
  border-bottom: 1px solid var(--c-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.dialog-head h3 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  color: var(--c-text);
}

.dialog-sub {
  margin: 3px 0 0;
  font-size: 0.8rem;
  color: var(--c-muted);
}

.btn-icon-close {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid var(--c-border);
  background: var(--c-elevated);
  color: var(--c-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
}

.btn-icon-close:hover {
  color: var(--c-text);
  border-color: var(--c-border-strong);
}

.dialog-form {
  padding: 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
}

.form-error-box {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--c-danger-bg);
  color: var(--c-danger);
  font-size: 0.82rem;
  font-weight: 600;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field-group label {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--c-text-sec);
}

.label-inline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.lock-hint {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.7rem;
  color: var(--c-muted);
  font-weight: 600;
}

.req { color: var(--c-danger); }

.field-grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.field-input {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--c-border-strong);
  background: var(--c-surface);
  color: var(--c-text);
  font-size: 0.88rem;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.field-input:focus {
  border-color: var(--c-accent);
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.14);
}

.field-input:disabled {
  background: var(--c-elevated);
  color: var(--c-muted);
  cursor: not-allowed;
}

.amount-input {
  font-size: 1.05rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.due-banner {
  margin: 16px 22px 0;
  padding: 12px 14px;
  border-radius: 11px;
  background: var(--c-elevated);
  border: 1px solid var(--c-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.86rem;
  color: var(--c-text-sec);
}

.method-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.method-pill {
  padding: 9px 12px;
  border-radius: 9px;
  border: 1px solid var(--c-border-strong);
  background: var(--c-surface);
  color: var(--c-text-sec);
  font-size: 0.8rem;
  font-weight: 700;
  text-align: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.method-pill.active {
  background: var(--c-accent);
  border-color: var(--c-accent);
  color: #ffffff;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--c-border);
}

/* Statement Modal */
.statement-kpi-strip {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  padding: 16px 22px;
  border-bottom: 1px solid var(--c-border);
  background: var(--c-elevated);
}

.sk-box {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.sk-box span {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--c-muted);
}

.sk-box strong {
  font-size: 1rem;
  font-weight: 800;
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}

.statement-scroll {
  overflow: auto;
  max-height: 420px;
}

.tx-pill {
  display: inline-block;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
}

.tx-sale {
  background: var(--c-danger-bg);
  color: var(--c-danger);
}

.tx-repay {
  background: var(--c-positive-bg);
  color: var(--c-positive);
}

.spinner {
  width: 28px;
  height: 28px;
  border: 3px solid var(--c-border);
  border-top-color: var(--c-accent);
  border-radius: 50%;
  animation: spin 0.75s linear infinite;
}

.spin-anim { animation: spin 0.75s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 640px) {
  .customers-shell {
    padding: 14px 14px 72px;
  }

  .cards-grid,
  .field-grid-2,
  .statement-kpi-strip {
    grid-template-columns: 1fr;
  }

  .cc-fin-grid {
    grid-template-columns: 1fr;
  }
}
</style>
