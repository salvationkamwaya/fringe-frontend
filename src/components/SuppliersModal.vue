<script setup>
import { ref, computed, onMounted } from 'vue'
import { store } from '../store'
import { t } from '../i18n'
import api from '../api'
import { 
  Truck, Plus, Search, DollarSign, Calendar, Clock, 
  FileText, ArrowDownLeft, X, CheckCircle2, AlertCircle, 
  Phone, Mail, MapPin, Receipt, ShieldCheck, ChevronRight,
  PackageCheck, Building2, Edit3, Trash2
} from 'lucide-vue-next'

const emit = defineEmits(['close'])

const canManageSuppliers = computed(() =>
  store.isOwner || ['bar_manager', 'stationery_manager'].includes(store.user?.role)
)

const activeTab = ref('orders') // 'orders' | 'suppliers'
const suppliers = ref([])
const purchaseOrders = ref([])
const searchQuery = ref('')
const loading = ref(false)

// Inner Modals
const showCreateSupplier = ref(false)
const isEditingSupplier = ref(false)
const editingSupplierId = ref(null)
const showCreatePO = ref(false)
const showPayPO = ref(false)

const selectedPO = ref(null)

// Forms
const supplierForm = ref({
  name: '',
  contact_person: '',
  phone: '',
  email: '',
  address: ''
})

const poForm = ref({
  supplier: '',
  invoice_number: '',
  total_cost: '',
  notes: ''
})

const payForm = ref({
  amount: '',
  payment_method: 'BANK_TRANSFER',
  reference: '',
  notes: ''
})
const paySubmitting = ref(false)
const payError = ref('')

const fetchData = async () => {
  loading.value = true
  try {
    const [supRes, poRes] = await Promise.all([
      api.get('/pos/suppliers/'),
      api.get('/pos/purchase-orders/')
    ])
    suppliers.value = Array.isArray(supRes.data) ? supRes.data : (supRes.data?.results || [])
    purchaseOrders.value = Array.isArray(poRes.data) ? poRes.data : (poRes.data?.results || [])
  } catch (err) {
    store.showToast('Failed to load supplier & purchase order data.', 'error')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchData()
})

// Filtered Suppliers
const filteredSuppliers = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return suppliers.value
  return suppliers.value.filter(s =>
    (s.name && s.name.toLowerCase().includes(q)) ||
    (s.contact_person && s.contact_person.toLowerCase().includes(q)) ||
    (s.phone && s.phone.toLowerCase().includes(q)) ||
    (s.email && s.email.toLowerCase().includes(q))
  )
})

// Filtered POs
const filteredPOs = computed(() => {
  if (!searchQuery.value) return purchaseOrders.value
  const q = searchQuery.value.toLowerCase()
  return purchaseOrders.value.filter(po => 
    po.order_number.toLowerCase().includes(q) ||
    (po.invoice_number && po.invoice_number.toLowerCase().includes(q)) ||
    (po.supplier_name && po.supplier_name.toLowerCase().includes(q))
  )
})

// Open Add / Edit Supplier
const openCreateSupplier = () => {
  isEditingSupplier.value = false
  editingSupplierId.value = null
  supplierForm.value = { name: '', contact_person: '', phone: '', email: '', address: '' }
  showCreateSupplier.value = true
}

const openEditSupplier = (sup) => {
  isEditingSupplier.value = true
  editingSupplierId.value = sup.id
  supplierForm.value = {
    name: sup.name || '',
    contact_person: sup.contact_person || '',
    phone: sup.phone || '',
    email: sup.email || '',
    address: sup.address || ''
  }
  showCreateSupplier.value = true
}

// Create or Update Supplier
const handleCreateSupplier = async () => {
  if (!supplierForm.value.name.trim()) return
  try {
    if (isEditingSupplier.value && editingSupplierId.value) {
      await api.patch(`/pos/suppliers/${editingSupplierId.value}/`, supplierForm.value)
      store.showToast(`Supplier "${supplierForm.value.name}" updated!`, 'success')
    } else {
      await api.post('/pos/suppliers/', supplierForm.value)
      store.showToast(`Supplier "${supplierForm.value.name}" registered!`, 'success')
    }
    showCreateSupplier.value = false
    isEditingSupplier.value = false
    editingSupplierId.value = null
    supplierForm.value = { name: '', contact_person: '', phone: '', email: '', address: '' }
    await fetchData()
  } catch (err) {
    store.showToast(err.response?.data?.detail || err.response?.data?.error || 'Failed to save supplier.', 'error')
  }
}

// Delete Supplier (Managers & Owner only; blocked by backend if balance_payable > 0)
const handleDeleteSupplier = async (sup) => {
  const confirmed = await store.confirm({
    title: store.locale === 'sw' ? 'Futa Msambazaji?' : 'Delete Supplier?',
    message: store.locale === 'sw'
      ? 'Msambazaji huyu ataondolewa. Wasambazaji wenye deni hawawezi kufutwa.'
      : 'This supplier will be removed permanently. Suppliers with outstanding payables cannot be deleted.',
    itemLabel: sup.name,
    confirmText: store.locale === 'sw' ? 'Ndio, Futa' : 'Yes, Delete',
    cancelText: store.locale === 'sw' ? 'Ghairi' : 'Cancel',
    variant: 'danger'
  })
  if (!confirmed) return
  try {
    await api.delete(`/pos/suppliers/${sup.id}/`)
    store.showToast(`Supplier "${sup.name}" deleted.`, 'info')
    await fetchData()
  } catch (err) {
    store.showToast(err.response?.data?.error || err.response?.data?.detail || 'Failed to delete supplier.', 'error')
  }
}

// Create Purchase Order
const handleCreatePO = async () => {
  if (!poForm.value.supplier || !poForm.value.total_cost) {
    store.showToast('Supplier and Total Cost are required.', 'error')
    return
  }
  try {
    const res = await api.post('/pos/purchase-orders/', poForm.value)
    store.showToast(`Purchase Order #${res.data.order_number} recorded!`, 'success')
    showCreatePO.value = false
    poForm.value = { supplier: '', invoice_number: '', total_cost: '', notes: '' }
    await fetchData()
  } catch (err) {
    store.showToast(err.response?.data?.error || 'Failed to record purchase order.', 'error')
  }
}

// Open Payment Modal for PO
const openPayDialog = (po) => {
  selectedPO.value = po
  payForm.value = {
    amount: po.balance_remaining,
    payment_method: 'BANK_TRANSFER',
    reference: '',
    notes: ''
  }
  payError.value = ''
  showPayPO.value = true
}

// Submit Supplier Payment
const submitSupplierPayment = async () => {
  if (!selectedPO.value) return
  paySubmitting.value = true
  payError.value = ''

  try {
    await api.post(`/pos/purchase-orders/${selectedPO.value.id}/record_payment/`, payForm.value)
    store.showToast(`Payment of TSH ${payForm.value.amount} recorded for ${selectedPO.value.supplier_name}!`, 'success')
    showPayPO.value = false
    await fetchData()
  } catch (err) {
    payError.value = err.response?.data?.error || 'Payment failed.'
  } finally {
    paySubmitting.value = false
  }
}
</script>

<template>
  <div class="modal-backdrop" :data-theme="store.theme" @click.self="emit('close')">
    <div class="suppliers-window">
      <!-- Window Header -->
      <div class="window-header">
        <div class="header-branding">
          <div class="header-icon-box">
            <Truck :size="22" />
          </div>
          <div>
            <h2>{{ t('sup.title') }}</h2>
            <span class="subtitle">{{ t('sup.subtitle') }}</span>
          </div>
        </div>

        <div class="header-tabs">
          <button 
            class="tab-btn" 
            :class="{ active: activeTab === 'orders' }"
            @click="activeTab = 'orders'"
          >
            <span>{{ t('sup.tabPO') }} ({{ purchaseOrders.length }})</span>
          </button>
          <button 
            class="tab-btn" 
            :class="{ active: activeTab === 'suppliers' }"
            @click="activeTab = 'suppliers'"
          >
            <span>{{ t('sup.tabDir') }} ({{ suppliers.length }})</span>
          </button>
        </div>

        <button class="btn-close-window" @click="emit('close')" :title="t('common.backToPos')">
          <X :size="16" />
          <span>{{ t('common.backToPos') }}</span>
        </button>
      </div>

      <!-- TAB 1: PURCHASE ORDERS -->
      <div v-if="activeTab === 'orders'" class="tab-content">
        <!-- Toolbar -->
        <div class="toolbar">
          <div class="search-bar">
            <Search :size="18" class="search-icon" />
            <input 
              v-model="searchQuery" 
              type="text" 
              :placeholder="t('sup.searchPO')" 
              class="search-input"
            />
          </div>

          <button class="btn-add" @click="showCreatePO = true">
            <PackageCheck :size="18" />
            <span>{{ t('sup.recordPO') }}</span>
          </button>
        </div>

        <!-- POs List -->
        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>{{ t('sup.colPO') }}</th>
                <th>{{ t('sup.colDate') }}</th>
                <th>{{ t('sup.colSupplier') }}</th>
                <th>{{ t('sup.colInvoice') }}</th>
                <th class="text-right">{{ t('sup.colTotal') }}</th>
                <th class="text-right">{{ t('sup.colPaid') }}</th>
                <th class="text-right">{{ t('sup.colBalance') }}</th>
                <th class="text-center">{{ t('sup.colStatus') }}</th>
                <th class="text-center">{{ t('sup.colAction') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="po in filteredPOs" :key="po.id">
                <td class="font-mono font-bold text-cyan">{{ po.order_number }}</td>
                <td>{{ new Date(po.created_at).toLocaleDateString() }}</td>
                <td><strong>{{ po.supplier_name }}</strong></td>
                <td>{{ po.invoice_number || '-' }}</td>
                <td class="text-right">TSH {{ parseFloat(po.total_cost).toFixed(2) }}</td>
                <td class="text-right text-emerald">TSH {{ parseFloat(po.amount_paid).toFixed(2) }}</td>
                <td class="text-right font-bold" :class="parseFloat(po.balance_remaining) > 0 ? 'text-amber' : 'text-slate'">
                  TSH {{ parseFloat(po.balance_remaining).toFixed(2) }}
                </td>
                <td class="text-center">
                  <span 
                    class="status-pill"
                    :class="{
                      'pill-unpaid': po.status === 'UNPAID',
                      'pill-partial': po.status === 'PARTIALLY_PAID',
                      'pill-paid': po.status === 'PAID'
                    }"
                  >
                    {{ po.status }}
                  </span>
                </td>
                <td class="text-center">
                  <button 
                    v-if="po.status !== 'PAID'"
                    class="btn-pay-po"
                    @click="openPayDialog(po)"
                  >
                    Pay Supplier
                  </button>
                  <span v-else class="text-emerald text-sm">Settled</span>
                </td>
              </tr>

              <tr v-if="filteredPOs.length === 0">
                <td colspan="9" class="empty-cell">{{ t('sup.emptyPO') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- TAB 2: SUPPLIERS DIRECTORY -->
      <div v-else-if="activeTab === 'suppliers'" class="tab-content">
        <div class="toolbar">
          <div class="search-bar">
            <Search :size="18" class="search-icon" />
            <input 
              v-model="searchQuery" 
              type="text" 
              placeholder="Search suppliers..." 
              class="search-input"
            />
          </div>

          <button class="btn-add" @click="openCreateSupplier">
            <Building2 :size="18" />
            <span>Add New Supplier</span>
          </button>
        </div>

        <div class="suppliers-grid">
          <div v-for="sup in filteredSuppliers" :key="sup.id" class="supplier-card">
            <div class="card-head">
              <h3>{{ sup.name }}</h3>
              <span class="payable-badge" :class="{ 'has-payable': parseFloat(sup.balance_payable) > 0 }">
                Payable: TSH {{ parseFloat(sup.balance_payable || 0).toLocaleString('en-US', { minimumFractionDigits: 2 }) }}
              </span>
            </div>

            <div class="card-details">
              <div v-if="sup.contact_person" class="detail-row">
                <span class="detail-lbl">Contact:</span>
                <span>{{ sup.contact_person }}</span>
              </div>
              <div v-if="sup.phone" class="detail-row">
                <Phone :size="14" />
                <span>{{ sup.phone }}</span>
              </div>
              <div v-if="sup.email" class="detail-row">
                <Mail :size="14" />
                <span>{{ sup.email }}</span>
              </div>
              <div v-if="sup.address" class="detail-row">
                <MapPin :size="14" />
                <span>{{ sup.address }}</span>
              </div>
            </div>

            <div v-if="canManageSuppliers" class="sup-card-actions">
              <button type="button" class="btn-sup-edit" @click="openEditSupplier(sup)">
                <Edit3 :size="13" />
                <span>{{ store.locale === 'sw' ? 'Hariri' : 'Edit' }}</span>
              </button>
              <button
                type="button"
                class="btn-sup-del"
                :disabled="parseFloat(sup.balance_payable || 0) > 0"
                :title="parseFloat(sup.balance_payable || 0) > 0 ? 'Cannot delete supplier with outstanding payable' : 'Delete supplier'"
                @click="handleDeleteSupplier(sup)"
              >
                <Trash2 :size="13" />
                <span>{{ store.locale === 'sw' ? 'Futa' : 'Delete' }}</span>
              </button>
            </div>
          </div>
          <div v-if="filteredSuppliers.length === 0" class="empty-cell">No suppliers found.</div>
        </div>
      </div>
    </div>

    <!-- SUB-MODAL 1: ADD / EDIT SUPPLIER -->
    <div v-if="showCreateSupplier" class="inner-modal-backdrop" @click.self="showCreateSupplier = false">
      <div class="inner-modal-card">
        <div class="inner-header">
          <h3>{{ isEditingSupplier ? 'Edit Supplier Details' : 'Add New Inventory Supplier' }}</h3>
          <button class="btn-close-inner" @click="showCreateSupplier = false"><X :size="18" /></button>
        </div>

        <form @submit.prevent="handleCreateSupplier" class="inner-form">
          <div class="form-row">
            <label>Supplier Company / Vendor Name *</label>
            <input v-model="supplierForm.name" type="text" placeholder="e.g. Dar es Salaam Paper & Stationery Supplies" required class="form-input" />
          </div>

          <div class="form-grid-2">
            <div class="form-row">
              <label>Contact Person</label>
              <input v-model="supplierForm.contact_person" type="text" placeholder="e.g. Sales Manager" class="form-input" />
            </div>
            <div class="form-row">
              <label>Phone Number</label>
              <input v-model="supplierForm.phone" type="text" placeholder="e.g. +255 754 123 456" class="form-input" />
            </div>
          </div>

          <div class="form-row">
            <label>Email Address</label>
            <input v-model="supplierForm.email" type="email" placeholder="orders@supplier.co.tz" class="form-input" />
          </div>

          <div class="form-row">
            <label>Physical Address</label>
            <input v-model="supplierForm.address" type="text" placeholder="Kariakoo / Mikocheni Light Industrial Area, Dar es Salaam" class="form-input" />
          </div>

          <div class="form-actions">
            <button type="button" class="btn-secondary" @click="showCreateSupplier = false">Cancel</button>
            <button type="submit" class="btn-primary">{{ isEditingSupplier ? 'Save Changes' : 'Save Supplier' }}</button>
          </div>
        </form>
      </div>
    </div>

    <!-- SUB-MODAL 2: RECORD PURCHASE ORDER -->
    <div v-if="showCreatePO" class="inner-modal-backdrop" @click.self="showCreatePO = false">
      <div class="inner-modal-card">
        <div class="inner-header">
          <h3>Record Goods Receiving (Purchase Order)</h3>
          <button class="btn-close-inner" @click="showCreatePO = false"><X :size="18" /></button>
        </div>

        <form @submit.prevent="handleCreatePO" class="inner-form">
          <div class="form-row">
            <label>Supplier *</label>
            <select v-model="poForm.supplier" required class="form-input">
              <option value="" disabled>Select Supplier</option>
              <option v-for="s in suppliers" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </div>

          <div class="form-grid-2">
            <div class="form-row">
              <label>Supplier Invoice / Delivery Note #</label>
              <input v-model="poForm.invoice_number" type="text" placeholder="e.g. INV-8874" class="form-input" />
            </div>
            <div class="form-row">
              <label>Total Invoice Cost (TSH) *</label>
              <input v-model="poForm.total_cost" type="number" step="0.01" min="0.01" required placeholder="0.00" class="form-input input-highlight" />
            </div>
          </div>

          <div class="form-row">
            <label>Notes / Items Received Summary</label>
            <textarea v-model="poForm.notes" rows="2" placeholder="e.g. 50 reams A4 paper, 20 boxes pens..." class="form-input"></textarea>
          </div>

          <div class="form-actions">
            <button type="button" class="btn-secondary" @click="showCreatePO = false">Cancel</button>
            <button type="submit" class="btn-primary">Record Purchase Order</button>
          </div>
        </form>
      </div>
    </div>

    <!-- SUB-MODAL 3: PAY SUPPLIER -->
    <div v-if="showPayPO" class="inner-modal-backdrop" @click.self="showPayPO = false">
      <div class="inner-modal-card">
        <div class="inner-header">
          <div>
            <h3>Pay Supplier: {{ selectedPO?.supplier_name }}</h3>
            <span class="inner-sub">Against PO #{{ selectedPO?.order_number }}</span>
          </div>
          <button class="btn-close-inner" @click="showPayPO = false"><X :size="18" /></button>
        </div>

        <div class="debt-status-banner">
          <span>Remaining PO Balance:</span>
          <strong>TSH {{ parseFloat(selectedPO?.balance_remaining || 0).toFixed(2) }}</strong>
        </div>

        <form @submit.prevent="submitSupplierPayment" class="inner-form">
          <div v-if="payError" class="error-banner">
            <AlertCircle :size="16" />
            <span>{{ payError }}</span>
          </div>

          <div class="form-row">
            <label>Payment Amount (TSH) *</label>
            <input 
              v-model="payForm.amount" 
              type="number" 
              step="0.01" 
              min="0.01" 
              :max="selectedPO?.balance_remaining"
              required 
              class="form-input input-highlight" 
            />
          </div>

          <div class="form-row">
            <label>Payment Method</label>
            <div class="method-selector">
              <label 
                v-for="m in ['BANK_TRANSFER', 'CHEQUE', 'CASH', 'MOBILE_MONEY']" 
                :key="m"
                class="method-chip"
                :class="{ active: payForm.payment_method === m }"
              >
                <input type="radio" v-model="payForm.payment_method" :value="m" class="hidden-radio" />
                <span>{{ m.replace('_', ' ') }}</span>
              </label>
            </div>
          </div>

          <div class="form-row">
            <label>Payment Reference (EFT / Cheque #)</label>
            <input v-model="payForm.reference" type="text" placeholder="e.g. EFT-99412" class="form-input" />
          </div>

          <div class="form-actions">
            <button type="button" class="btn-secondary" @click="showPayPO = false">Cancel</button>
            <button type="submit" class="btn-primary" :disabled="paySubmitting">
              {{ paySubmitting ? 'Recording...' : 'Confirm Supplier Payment' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.8);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
}

.suppliers-window {
  background: #0f172a;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 20px;
  width: 95%;
  max-width: 1200px;
  height: 88vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 25px 60px rgba(0, 0, 0, 0.7);
}

.window-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1.25rem 1.75rem;
  background: rgba(18, 24, 38, 0.9);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.header-branding {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.header-icon-box {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(16, 185, 129, 0.15);
  border: 1px solid rgba(16, 185, 129, 0.3);
  color: #34d399;
  display: flex;
  align-items: center;
  justify-content: center;
}

.header-branding h2 {
  margin: 0;
  font-size: 1.25rem;
  color: #f8fafc;
}

.subtitle {
  font-size: 0.8rem;
  color: #64748b;
}

.header-tabs {
  display: flex;
  background: rgba(15, 23, 42, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  padding: 0.3rem;
  gap: 0.3rem;
}

.tab-btn {
  padding: 0.5rem 1.25rem;
  background: transparent;
  border: none;
  border-radius: 8px;
  color: #94a3b8;
  font-size: 0.9rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.tab-btn.active {
  background: rgba(16, 185, 129, 0.2);
  color: #34d399;
  font-weight: 600;
}

.btn-close-window {
  background: transparent;
  border: none;
  color: #94a3b8;
  cursor: pointer;
}

.tab-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 1.5rem;
}

.toolbar {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.search-bar {
  flex: 1;
  max-width: 500px;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  background: rgba(18, 24, 38, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 12px;
  padding: 0.6rem 1rem;
}

.search-input {
  background: transparent;
  border: none;
  outline: none;
  color: #f1f5f9;
  font-size: 0.95rem;
  width: 100%;
}

.btn-add {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 1.25rem;
  background: linear-gradient(135deg, #059669, #0d9488);
  border: none;
  border-radius: 12px;
  color: white;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 15px rgba(5, 150, 105, 0.35);
}

.table-container {
  flex: 1;
  overflow-y: auto;
  background: rgba(18, 24, 38, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.88rem;
}

.data-table th {
  background: rgba(15, 23, 42, 0.8);
  padding: 0.85rem 1rem;
  color: #94a3b8;
  font-weight: 600;
  text-align: left;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.data-table td {
  padding: 0.85rem 1rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  color: #cbd5e1;
}

.text-right { text-align: right; }
.text-center { text-align: center; }
.font-mono { font-family: monospace; }
.font-bold { font-weight: 700; }
.text-cyan { color: #22d3ee; }
.text-emerald { color: #34d399; }
.text-amber { color: #fbbf24; }
.text-slate { color: #64748b; }

.status-pill {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.2rem 0.55rem;
  border-radius: 6px;
}

.pill-unpaid {
  background: rgba(239, 68, 68, 0.2);
  color: #f87171;
  border: 1px solid rgba(239, 68, 68, 0.3);
}

.pill-partial {
  background: rgba(245, 158, 11, 0.2);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.3);
}

.pill-paid {
  background: rgba(16, 185, 129, 0.2);
  color: #34d399;
  border: 1px solid rgba(16, 185, 129, 0.3);
}

.btn-pay-po {
  padding: 0.35rem 0.75rem;
  background: rgba(16, 185, 129, 0.2);
  border: 1px solid rgba(16, 185, 129, 0.4);
  color: #34d399;
  border-radius: 6px;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.btn-pay-po:hover {
  background: rgba(16, 185, 129, 0.35);
}

.suppliers-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 1.25rem;
  overflow-y: auto;
}

.supplier-card {
  background: rgba(18, 24, 38, 0.75);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 16px;
  padding: 1.25rem;
}

.card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 0.75rem;
}

.card-head h3 {
  margin: 0;
  color: #f8fafc;
  font-size: 1.05rem;
}

.payable-badge {
  font-size: 0.75rem;
  font-weight: 600;
  padding: 0.2rem 0.6rem;
  border-radius: 6px;
  background: rgba(100, 116, 139, 0.2);
  color: #94a3b8;
}

.payable-badge.has-payable {
  background: rgba(245, 158, 11, 0.2);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.4);
}

.card-details {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  font-size: 0.82rem;
  color: #94a3b8;
}

.detail-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.detail-lbl {
  color: #64748b;
}

.sup-card-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.9rem;
  padding-top: 0.75rem;
  border-top: 1px solid rgba(148, 163, 184, 0.16);
}

.btn-sup-edit,
.btn-sup-del {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: transparent;
  color: #cbd5e1;
  transition: all 0.15s ease;
}

.btn-sup-edit:hover {
  background: rgba(79, 70, 229, 0.18);
  border-color: #6366f1;
  color: #e0e7ff;
}

.btn-sup-del {
  color: #fca5a5;
  border-color: rgba(239, 68, 68, 0.3);
}

.btn-sup-del:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.18);
  border-color: #ef4444;
  color: #fecaca;
}

.btn-sup-del:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

[data-theme="light"] .btn-sup-edit {
  color: #334155 !important;
  background: #ffffff !important;
  border-color: #cbd5e1 !important;
}

[data-theme="light"] .btn-sup-edit:hover {
  background: #eef2ff !important;
  border-color: #4f46e5 !important;
  color: #4338ca !important;
}

[data-theme="light"] .btn-sup-del {
  color: #dc2626 !important;
  background: #ffffff !important;
  border-color: #fecaca !important;
}

[data-theme="light"] .btn-sup-del:hover:not(:disabled) {
  background: #fef2f2 !important;
  border-color: #dc2626 !important;
}

/* SUB MODALS */
.inner-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1100;
}

.inner-modal-card {
  background: #111827;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 18px;
  width: 90%;
  max-width: 520px;
  max-height: 85vh;
  overflow-y: auto;
  padding: 1.5rem;
}

.inner-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 1.25rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 0.75rem;
}

.inner-header h3 {
  margin: 0;
  color: #f8fafc;
  font-size: 1.15rem;
}

.inner-sub {
  font-size: 0.8rem;
  color: #94a3b8;
}

.btn-close-inner {
  background: transparent;
  border: none;
  color: #94a3b8;
  cursor: pointer;
}

.debt-status-banner {
  display: flex;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  background: rgba(245, 158, 11, 0.15);
  border: 1px solid rgba(245, 158, 11, 0.3);
  border-radius: 10px;
  color: #fbbf24;
  margin-bottom: 1rem;
}

.inner-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.form-grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
}

.form-row {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.form-row label {
  font-size: 0.8rem;
  color: #94a3b8;
  font-weight: 500;
}

.form-input {
  background: rgba(18, 24, 38, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  padding: 0.6rem 0.8rem;
  color: #f1f5f9;
  font-size: 0.9rem;
  outline: none;
}

.form-input:focus {
  border-color: #10b981;
}

.input-highlight {
  font-size: 1.2rem;
  font-weight: 700;
  color: #34d399;
}

.method-selector {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.5rem;
}

.method-chip {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.5rem;
  background: rgba(30, 41, 59, 0.5);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 8px;
  color: #94a3b8;
  font-size: 0.8rem;
  cursor: pointer;
  font-weight: 600;
}

.method-chip.active {
  background: rgba(16, 185, 129, 0.2);
  border-color: #10b981;
  color: #34d399;
}

.hidden-radio { display: none; }

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  margin-top: 1rem;
}

.btn-secondary {
  padding: 0.6rem 1.2rem;
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: #94a3b8;
  border-radius: 8px;
  cursor: pointer;
}

.btn-primary {
  padding: 0.6rem 1.4rem;
  background: linear-gradient(135deg, #059669, #0d9488);
  border: none;
  border-radius: 8px;
  color: white;
  font-weight: 600;
  cursor: pointer;
}

.error-banner {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: rgba(239, 68, 68, 0.2);
  border: 1px solid rgba(239, 68, 68, 0.4);
  color: #fca5a5;
  padding: 0.6rem 0.8rem;
  border-radius: 8px;
  font-size: 0.85rem;
}

/* ============================================================
   LIGHT MODE — SUPPLIER, PO & PAY SUPPLIER MODALS + CARDS
   ============================================================ */
.modal-backdrop[data-theme="light"] .inner-modal-backdrop {
  background: rgba(15, 23, 42, 0.52) !important;
  backdrop-filter: blur(6px);
}

.modal-backdrop[data-theme="light"] .inner-modal-card {
  background: #ffffff !important;
  border: 1px solid #e2e8f0 !important;
  border-radius: 18px !important;
  padding: 1.5rem !important;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.2), 0 4px 12px rgba(15, 23, 42, 0.05) !important;
}

.modal-backdrop[data-theme="light"] .inner-header {
  border-bottom: 1px solid #e2e8f0 !important;
  padding-bottom: 0.9rem !important;
  margin-bottom: 1.15rem !important;
}

.modal-backdrop[data-theme="light"] .inner-header h3 {
  color: #0f172a !important;
  font-size: 1.08rem !important;
  font-weight: 800 !important;
}

.modal-backdrop[data-theme="light"] .inner-sub {
  color: #64748b !important;
}

.modal-backdrop[data-theme="light"] .btn-close-inner {
  color: #64748b !important;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
}

.modal-backdrop[data-theme="light"] .btn-close-inner:hover {
  background: #e2e8f0 !important;
  color: #0f172a !important;
}

.modal-backdrop[data-theme="light"] .form-row label {
  color: #334155 !important;
  font-weight: 700 !important;
}

.modal-backdrop[data-theme="light"] .form-input {
  background: #ffffff !important;
  border: 1px solid #cbd5e1 !important;
  color: #0f172a !important;
  border-radius: 10px !important;
  padding: 0.65rem 0.85rem !important;
}

.modal-backdrop[data-theme="light"] .form-input::placeholder {
  color: #94a3b8 !important;
}

.modal-backdrop[data-theme="light"] .form-input:focus {
  border-color: #4f46e5 !important;
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.14) !important;
}

.modal-backdrop[data-theme="light"] .input-highlight {
  color: #0f172a !important;
}

.modal-backdrop[data-theme="light"] .debt-status-banner {
  background: #fffbeb !important;
  border: 1px solid #fcd34d !important;
  color: #92400e !important;
}

.modal-backdrop[data-theme="light"] .method-chip {
  background: #f8fafc !important;
  border: 1px solid #cbd5e1 !important;
  color: #334155 !important;
}

.modal-backdrop[data-theme="light"] .method-chip.active {
  background: #4f46e5 !important;
  border-color: #4f46e5 !important;
  color: #ffffff !important;
}

.modal-backdrop[data-theme="light"] .form-actions {
  padding-top: 0.85rem;
  border-top: 1px solid #f1f5f9;
}

.modal-backdrop[data-theme="light"] .btn-secondary {
  background: #ffffff !important;
  border: 1px solid #cbd5e1 !important;
  color: #334155 !important;
  font-weight: 700 !important;
}

.modal-backdrop[data-theme="light"] .btn-secondary:hover {
  background: #f1f5f9 !important;
  color: #0f172a !important;
}

.modal-backdrop[data-theme="light"] .btn-primary {
  background: #4f46e5 !important;
  color: #ffffff !important;
  font-weight: 700 !important;
  border-radius: 10px !important;
  box-shadow: 0 3px 10px rgba(79, 70, 229, 0.24);
}

.modal-backdrop[data-theme="light"] .btn-primary:hover {
  background: #4338ca !important;
}

.modal-backdrop[data-theme="light"] .error-banner {
  background: #fef2f2 !important;
  border: 1px solid #fecaca !important;
  color: #dc2626 !important;
}

.modal-backdrop[data-theme="light"] .supplier-card {
  background: #ffffff !important;
  border: 1px solid #e2e8f0 !important;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05) !important;
}

.modal-backdrop[data-theme="light"] .card-head h3 {
  color: #0f172a !important;
}

.modal-backdrop[data-theme="light"] .payable-badge {
  background: #f1f5f9 !important;
  color: #475569 !important;
  border: 1px solid #e2e8f0;
}

.modal-backdrop[data-theme="light"] .payable-badge.has-payable {
  background: #fffbeb !important;
  color: #b45309 !important;
  border: 1px solid #fcd34d !important;
}

.modal-backdrop[data-theme="light"] .card-details {
  color: #475569 !important;
}

@media (max-width: 560px) {
  .form-grid-2 {
    grid-template-columns: 1fr !important;
  }
}
</style>
