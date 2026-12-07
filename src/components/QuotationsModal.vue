<script setup>
import { ref, computed, onMounted } from 'vue'
import { store } from '../store'
import { t } from '../i18n'
import api from '../api'
import { printElement } from '../utils/printElement'
import { 
  FileText, Plus, Search, CheckCircle2, Clock, XCircle, ArrowRightCircle,
  Printer, Trash2, Calendar, User, Phone, Check, RefreshCw, X, ShoppingBag, 
  Download, FileSpreadsheet, Send, ShieldCheck, DollarSign
} from 'lucide-vue-next'

const emit = defineEmits(['close'])

const isSw = computed(() => store.locale === 'sw')

const statusLabel = (st) => {
  const s = String(st || 'PENDING').toUpperCase()
  if (!isSw.value) {
    if (s === 'PENDING') return 'Pending'
    if (s === 'ACCEPTED') return 'Accepted'
    if (s === 'CONVERTED') return 'Converted'
    if (s === 'REJECTED') return 'Rejected'
    return s
  }
  if (s === 'PENDING') return 'Inasubiri'
  if (s === 'ACCEPTED') return 'Imekubaliwa'
  if (s === 'CONVERTED') return 'Imeuzwa'
  if (s === 'REJECTED') return 'Imekataliwa'
  return s
}

const formatMoney = (val) => {
  const n = parseFloat(val || 0)
  return isNaN(n) ? '0.00' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const quotations = ref([])
const customers = ref([])
const catalogProducts = ref([])
const loading = ref(false)
const activeTab = ref('ALL') // 'ALL' | 'PENDING' | 'ACCEPTED' | 'CONVERTED'
const searchQuery = ref('')

// New Quotation Form Modal
const showCreateModal = ref(false)
const selectedCustomer = ref(null)
const quoteCustomerName = ref('')
const quoteCustomerPhone = ref('')
const quoteCustomerEmail = ref('')
const quoteValidityDays = ref(30)
const quoteNotes = ref('Standard wholesale payment terms: net 30 days. Delivery to customer premises within 48 hours of order confirmation.')
const quoteItems = ref([])

// Print / View Quotation Modal
const printQuote = ref(null)
const showPrintModal = ref(false)
const downloadingId = ref(null)

const downloadQuotationPdf = async (quote) => {
  if (!quote?.id) return
  downloadingId.value = quote.id
  try {
    const res = await api.get(`/pos/quotations/${quote.id}/`, {
      params: { export: 'pdf' },
      responseType: 'blob'
    })
    const blob = new Blob([res.data], { type: 'application/pdf' })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `${quote.quote_number || quote.id}.pdf`)
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
    store.showToast(
      isSw.value ? `Ofa ${quote.quote_number || quote.id} imepakuliwa!` : `Quotation ${quote.quote_number || quote.id} downloaded!`,
      'success'
    )
  } catch (err) {
    store.showToast(
      isSw.value ? 'Imeshindwa kupakua PDF ya ofa.' : 'Failed to download quotation PDF.',
      'error'
    )
  } finally {
    downloadingId.value = null
  }
}

const fetchQuotations = async () => {
  loading.value = true
  try {
    const res = await api.get('/pos/quotations/')
    quotations.value = Array.isArray(res.data) ? res.data : (res.data?.results || [])
  } catch (err) {
    quotations.value = []
    store.showToast('Failed to load quotations list.', 'error')
  } finally {
    loading.value = false
  }
}

const fetchDependencies = async () => {
  try {
    const [custRes, prodRes] = await Promise.all([
      api.get('/pos/customers/'),
      api.get('/catalog/products/')
    ])
    customers.value = Array.isArray(custRes.data) ? custRes.data : (custRes.data?.results || [])
    catalogProducts.value = Array.isArray(prodRes.data) ? prodRes.data : (prodRes.data?.results || [])
  } catch (err) {
    // Non-fatal
  }
}

onMounted(() => {
  fetchQuotations()
  fetchDependencies()
})

const filteredQuotations = computed(() => {
  const list = Array.isArray(quotations.value) ? quotations.value : []
  return list.filter(q => {
    const matchesTab = activeTab.value === 'ALL' || q.status === activeTab.value
    const query = searchQuery.value.toLowerCase().trim()
    const matchesSearch = !query || 
      (q.id && q.id.toLowerCase().includes(query)) ||
      (q.customer_name && q.customer_name.toLowerCase().includes(query)) ||
      (q.customer_phone && q.customer_phone.includes(query)) ||
      (q.customer_contact && q.customer_contact.includes(query))
    return matchesTab && matchesSearch
  })
})

const openCreateForm = () => {
  // If there are items in the cart, offer to populate the quote from current cart
  if (store.cart.length > 0) {
    quoteItems.value = store.cart.map(item => ({
      product_id: item.product.id,
      product_name: item.product.name,
      is_pack: item.is_pack_sale,
      pack_name: item.product.pack_name || 'Pack',
      unit_name: item.product.unit_name || 'Piece',
      quantity: item.quantity,
      unit_price: parseFloat(item.unit_price),
      subtotal: parseFloat(item.subtotal)
    }))
  } else {
    quoteItems.value = []
  }

  if (store.selectedCustomer) {
    selectedCustomer.value = store.selectedCustomer
    quoteCustomerName.value = store.selectedCustomer.name
    quoteCustomerPhone.value = store.selectedCustomer.phone || ''
    quoteCustomerEmail.value = store.selectedCustomer.email || ''
  } else {
    selectedCustomer.value = null
    quoteCustomerName.value = ''
    quoteCustomerPhone.value = ''
    quoteCustomerEmail.value = ''
  }

  showCreateModal.value = true
}

const addProductToQuote = (product, isPack = true) => {
  const existing = quoteItems.value.find(i => i.product_id === product.id && i.is_pack === isPack)
  if (existing) {
    existing.quantity += 1
    existing.subtotal = existing.quantity * existing.unit_price
  } else {
    // Wholesale tier price: 15% discount off retail or custom split
    let price = parseFloat(product.selling_price)
    if (store.stationeryMode === 'WHOLESALE' || true) {
      if (!isPack && product.allow_split_sale) {
        const base = product.split_unit_price || (product.selling_price / product.pack_unit_ratio)
        price = parseFloat((base * 0.85).toFixed(2))
      } else {
        price = parseFloat((price * 0.85).toFixed(2))
      }
    }

    quoteItems.value.push({
      product_id: product.id,
      product_name: product.name,
      is_pack: isPack,
      pack_name: product.pack_name || 'Pack',
      unit_name: product.unit_name || 'Piece',
      quantity: 1,
      unit_price: price,
      subtotal: price
    })
  }
}

const updateItemQty = (index, delta) => {
  const item = quoteItems.value[index]
  const newQty = item.quantity + delta
  if (newQty <= 0) {
    quoteItems.value.splice(index, 1)
  } else {
    item.quantity = newQty
    item.subtotal = item.quantity * item.unit_price
  }
}

const updateItemPrice = (index, newPrice) => {
  const item = quoteItems.value[index]
  item.unit_price = Math.max(0, parseFloat(newPrice) || 0)
  item.subtotal = item.quantity * item.unit_price
}

const removeItem = (index) => {
  quoteItems.value.splice(index, 1)
}

const quoteSubtotal = computed(() => {
  return quoteItems.value.reduce((acc, i) => acc + (parseFloat(i.subtotal) || 0), 0)
})

const handleCustomerSelect = (e) => {
  const cid = e.target.value
  if (!cid) {
    selectedCustomer.value = null
    return
  }
  const cust = customers.value.find(c => String(c.id) === String(cid))
  if (cust) {
    selectedCustomer.value = cust
    quoteCustomerName.value = cust.name
    quoteCustomerPhone.value = cust.phone || ''
    quoteCustomerEmail.value = cust.email || ''
  }
}

const handleSaveQuotation = async () => {
  if (!quoteCustomerName.value.trim()) {
    store.showToast('Please specify a customer or business name for this quotation.', 'warning')
    return
  }
  if (quoteItems.value.length === 0) {
    store.showToast('Please add at least one stationery item to the quotation.', 'warning')
    return
  }

  loading.value = true
  try {
    const validUntilDate = new Date(Date.now() + Number(quoteValidityDays.value || 30) * 86400000)
      .toISOString()
      .slice(0, 10)

    const payload = {
      customer_id: selectedCustomer.value?.id || null,
      customer_name: quoteCustomerName.value.trim(),
      customer_phone: quoteCustomerPhone.value.trim(),
      customer_contact: quoteCustomerPhone.value.trim(),
      customer_email: quoteCustomerEmail.value.trim(),
      items: quoteItems.value,
      valid_days: quoteValidityDays.value,
      valid_until: validUntilDate,
      notes: quoteNotes.value,
      terms: `Fringe Investment Co. Wholesale Quotation. Prices in TSH, valid for ${quoteValidityDays.value} days.`
    }

    const res = await api.post('/pos/quotations/', payload)
    const created = res.data?.quotation || res.data
    store.showToast(`Quotation ${created.quote_number || created.id} created successfully!`, 'success')
    showCreateModal.value = false
    await fetchQuotations()

    // Prompt to view / print immediately
    if (created && created.id) {
      openPrintView(created)
    }
  } catch (err) {
    store.showToast(err.response?.data?.error || err.response?.data?.detail || 'Failed to save quotation.', 'error')
  } finally {
    loading.value = false
  }
}

const updateStatus = async (quote, newStatus) => {
  try {
    const res = await api.patch(`/pos/quotations/${quote.id}/`, { status: newStatus })
    quote.status = newStatus
    store.showToast(`Quotation status updated to ${newStatus}`, 'success')
  } catch (err) {
    store.showToast('Failed to update status.', 'error')
  }
}

const convertToSaleOrder = async (quote) => {
  if (!store.canRecordSales) {
    store.showToast('Only frontline Stationery Cashiers can record sales orders. Managers perform approvals and oversight.', 'warning')
    return
  }

  // Clear current cart and load quotation items
  store.clearCart()
  store.stationeryMode = 'WHOLESALE'

  // Match or attach customer
  if (quote.customer_id) {
    const foundCust = customers.value.find(c => String(c.id) === String(quote.customer_id))
    if (foundCust) {
      store.selectedCustomer = foundCust
    } else {
      store.selectedCustomer = {
        id: quote.customer_id,
        name: quote.customer_name,
        phone: quote.customer_phone,
        current_balance: '0.00',
        available_credit: '0.00'
      }
    }
  } else {
    // Try to find by name
    const foundCust = customers.value.find(c => c.name.toLowerCase() === quote.customer_name.toLowerCase())
    if (foundCust) {
      store.selectedCustomer = foundCust
    }
  }

  // Populate cart
  for (const item of quote.items) {
    const prod = catalogProducts.value.find(p => String(p.id) === String(item.product_id)) || {
      id: item.product_id,
      name: item.product_name,
      selling_price: item.unit_price,
      is_pack: item.is_pack,
      pack_name: item.pack_name,
      unit_name: item.unit_name
    }
    store.addToCart(prod, item.quantity, item.is_pack, item.unit_price)
  }

  // Attach active quote reference
  store.activeQuotationId = quote.id

  store.showToast(
    isSw.value
      ? `Bidhaa ${quote.items.length} kutoka ${quote.quote_number || quote.id} zimepakiwa kwenye Kikapu cha POS!`
      : `Loaded ${quote.items.length} item(s) from ${quote.quote_number || quote.id} into POS Counter cart!`,
    'success'
  )
  // Navigate directly to the Stationery POS Counter with the cart loaded for checkout
  store.activeModal = 'stationery_pos'
}

const openPrintView = (quote) => {
  printQuote.value = quote
  showPrintModal.value = true
}

const printDocument = () => {
  printElement('#printable-quotation', {
    title: printQuote.value ? `Quotation-${printQuote.value.quote_number || printQuote.value.id}` : 'Quotation'
  })
}
</script>

<template>
  <div class="modal-overlay" :data-theme="store.theme" @click.self="$emit('close')">
    <div class="modal-card quotations-card">
      <!-- HEADER -->
      <div class="modal-header">
        <div class="header-title-box">
          <div class="icon-bubble">
            <FileText :size="22" class="text-indigo" />
          </div>
          <div>
            <h2>{{ t('quote.title') }}</h2>
            <p class="subtitle">{{ t('quote.subtitle') }}</p>
          </div>
        </div>

        <div class="header-actions">
          <button class="btn-create" @click="openCreateForm">
            <Plus :size="16" />
            <span>{{ t('quote.createNew') }}</span>
          </button>
          <button class="btn-close" @click="$emit('close')" :title="t('common.backToPos')">
            <X :size="16" />
            <span>{{ t('common.backToPos') }}</span>
          </button>
        </div>
      </div>

      <!-- FILTER TABS & SEARCH -->
      <div class="filter-strip">
        <div class="status-tabs">
          <button 
            v-for="st in ['ALL', 'PENDING', 'ACCEPTED', 'CONVERTED']" 
            :key="st"
            class="tab-btn"
            :class="{ active: activeTab === st }"
            @click="activeTab = st"
          >
            {{
              st === 'ALL' ? t('quote.tabAll')
              : st === 'PENDING' ? t('quote.tabPending')
              : st === 'ACCEPTED' ? t('quote.tabAccepted')
              : t('quote.tabConverted')
            }}
          </button>
        </div>

        <div class="search-box">
          <Search :size="16" class="search-icon" />
          <input 
            v-model="searchQuery" 
            type="text" 
            :placeholder="t('quote.searchPlaceholder')"
            class="search-input"
          />
        </div>
      </div>

      <!-- QUOTATIONS LIST -->
      <div class="quotes-body">
        <div v-if="loading" class="state-placeholder">
          <RefreshCw :size="32" class="spinner" />
          <p>{{ t('quote.loading') }}</p>
        </div>

        <div v-else-if="filteredQuotations.length === 0" class="state-placeholder">
          <FileText :size="48" class="empty-icon" />
          <h3>{{ t('quote.emptyTitle') }}</h3>
          <p v-if="searchQuery">"{{ searchQuery }}"</p>
          <p v-else>{{ t('quote.emptySub') }}</p>
        </div>

        <div v-else class="quotes-grid">
          <article 
            v-for="q in filteredQuotations" 
            :key="q.id" 
            class="quote-card"
            :class="`status-${(q.status || 'pending').toLowerCase()}`"
          >
            <!-- Top Row: Quote ID + Date + Status -->
            <div class="card-top">
              <div class="quote-id-group">
                <span class="quote-id">{{ q.quote_number || q.id }}</span>
                <span class="quote-date">
                  {{ new Date(q.created_at).toLocaleDateString(isSw ? 'sw-TZ' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) }}
                </span>
              </div>
              <span class="status-badge" :class="(q.status || 'pending').toLowerCase()">
                <span class="status-dot"></span>
                <span>{{ statusLabel(q.status) }}</span>
              </span>
            </div>

            <!-- Customer Block -->
            <div class="customer-info">
              <h4 class="cust-title">{{ q.customer_name }}</h4>
              <div class="cust-details">
                <span v-if="q.customer_phone || q.customer_contact">
                  <Phone :size="12" /> {{ q.customer_phone || q.customer_contact }}
                </span>
                <span v-if="q.valid_until">
                  <Clock :size="12" /> {{ isSw ? 'Halali hadi:' : 'Valid till:' }} {{ q.valid_until }}
                </span>
                <span v-else>
                  <Clock :size="12" /> {{ isSw ? 'Halali siku 30' : 'Valid 30 days' }}
                </span>
              </div>
            </div>

            <!-- Line Items Preview -->
            <div class="items-preview">
              <div class="items-count-badge">
                {{ q.items?.length || 0 }}
                {{ isSw ? 'Bidhaa' : ((q.items?.length || 0) === 1 ? 'Line Item' : 'Line Items') }}
              </div>
              <div class="items-snippet">
                <span v-for="(it, idx) in (q.items || []).slice(0, 3)" :key="idx" class="item-tag">
                  {{ it.quantity }}× {{ it.product_name }}
                </span>
                <span v-if="(q.items || []).length > 3" class="more-tag">
                  +{{ q.items.length - 3 }} {{ isSw ? 'zaidi' : 'more' }}
                </span>
              </div>
            </div>

            <!-- Quoted Amount Summary -->
            <div class="quote-totals">
              <span class="total-label">{{ isSw ? 'Jumla ya Ofa' : 'Quoted Amount' }}</span>
              <span class="total-val">TSH {{ formatMoney(q.total_amount ?? q.final_amount) }}</span>
            </div>

            <!-- Actions Bar -->
            <div class="card-actions">
              <button
                type="button"
                class="btn-action-view"
                @click="openPrintView(q)"
                :title="isSw ? 'Tazama na Chapisha Ofa' : 'View & Print Proforma Invoice'"
              >
                <Printer :size="14" />
                <span>{{ isSw ? 'Tazama' : 'View' }}</span>
              </button>

              <button
                type="button"
                class="btn-action-download"
                :disabled="downloadingId === q.id"
                @click="downloadQuotationPdf(q)"
                :title="isSw ? 'Pakua PDF ya Ofa' : 'Download Quotation PDF'"
              >
                <RefreshCw v-if="downloadingId === q.id" :size="14" class="spinner" />
                <Download v-else :size="14" />
                <span>PDF</span>
              </button>

              <button 
                v-if="q.status !== 'CONVERTED'" 
                type="button"
                class="btn-action-convert" 
                @click="convertToSaleOrder(q)"
                :title="isSw ? 'Geuza ofa hii kuwa mauzo ya jumla' : 'Convert this quote into a Wholesale POS Order'"
              >
                <ArrowRightCircle :size="14" />
                <span>{{ isSw ? 'Geuza Mauzo' : 'Convert' }}</span>
              </button>

              <div v-if="q.status === 'PENDING'" class="status-quick-toggle">
                <button
                  type="button"
                  class="btn-status-ok"
                  @click="updateStatus(q, 'ACCEPTED')"
                  :title="isSw ? 'Weka Imekubaliwa' : 'Mark as Accepted'"
                >
                  <Check :size="14" />
                </button>
                <button
                  type="button"
                  class="btn-status-no"
                  @click="updateStatus(q, 'REJECTED')"
                  :title="isSw ? 'Weka Imekataliwa' : 'Mark as Rejected'"
                >
                  <X :size="14" />
                </button>
              </div>
            </div>
          </article>
        </div>
      </div>

      <!-- CREATE QUOTATION DIALOG -->
      <div v-if="showCreateModal" class="inner-modal-backdrop" @click.self="showCreateModal = false">
        <div class="inner-modal-card">
          <div class="inner-header">
            <div class="header-left">
              <div class="inner-header-icon">
                <FileText :size="19" />
              </div>
              <div>
                <h3>Draft Wholesale Quotation / Proforma</h3>
                <p class="inner-header-sub">Select a registered account or enter client details, then add catalog items.</p>
              </div>
            </div>
            <button type="button" class="btn-close-sub" @click="showCreateModal = false" title="Close">
              <X :size="18" />
            </button>
          </div>

          <div class="inner-body">
            <!-- Customer Picker & Details -->
            <div class="form-section">
              <h4 class="section-title">Customer / Institution Details</h4>
              <div class="form-row-grid">
                <div class="field-group">
                  <label>Select Registered Customer (Optional)</label>
                  <select class="styled-select" @change="handleCustomerSelect">
                    <option value="">-- Choose Existing Account or Enter Below --</option>
                    <option v-for="c in customers" :key="c.id" :value="c.id">
                      {{ c.name }} ({{ c.phone || 'No phone' }})
                    </option>
                  </select>
                </div>

                <div class="field-group">
                  <label>Customer / School / Business Name *</label>
                  <input 
                    v-model="quoteCustomerName" 
                    type="text" 
                    placeholder="e.g. St. Jude Secondary School" 
                    class="styled-input"
                  />
                </div>

                <div class="field-group">
                  <label>Contact Phone</label>
                  <input 
                    v-model="quoteCustomerPhone" 
                    type="text" 
                    placeholder="e.g. 0712 345 678" 
                    class="styled-input"
                  />
                </div>

                <div class="field-group">
                  <label>Validity (Days)</label>
                  <select v-model="quoteValidityDays" class="styled-select">
                    <option :value="7">7 Days</option>
                    <option :value="14">14 Days</option>
                    <option :value="30">30 Days (Recommended)</option>
                    <option :value="60">60 Days</option>
                  </select>
                </div>
              </div>
            </div>

            <!-- Items Section -->
            <div class="form-section">
              <div class="section-header-split">
                <h4 class="section-title">Quotation Line Items</h4>
                <div class="catalog-quick-add">
                  <select class="styled-select quick-add-select" @change="(e) => {
                    const pid = e.target.value
                    if (!pid) return
                    const prod = catalogProducts.find(p => String(p.id) === String(pid))
                    if (prod) addProductToQuote(prod, true)
                    e.target.value = ''
                  }">
                    <option value="">+ Add Product from Catalog...</option>
                    <option v-for="p in catalogProducts" :key="p.id" :value="p.id">
                      {{ p.name }} (Stock: {{ p.stock_quantity }})
                    </option>
                  </select>
                </div>
              </div>

              <div class="items-table-wrapper">
                <table class="styled-table">
                  <thead>
                    <tr>
                      <th>Product Description</th>
                      <th>Sale Unit</th>
                      <th style="width: 120px;">Quantity</th>
                      <th style="width: 140px;">Wholesale Unit Price (TSH)</th>
                      <th style="text-align: right;">Subtotal (TSH)</th>
                      <th style="width: 40px;"></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-if="quoteItems.length === 0">
                      <td colspan="6" class="text-center empty-cell">
                        No items added to this quotation yet. Pick from catalog above.
                      </td>
                    </tr>
                    <tr v-for="(it, idx) in quoteItems" :key="idx">
                      <td>
                        <strong>{{ it.product_name }}</strong>
                      </td>
                      <td>
                        <span class="unit-badge">{{ it.is_pack ? it.pack_name : it.unit_name }}</span>
                      </td>
                      <td>
                        <div class="stepper-mini">
                          <button class="step-btn" @click="updateItemQty(idx, -1)">-</button>
                          <input 
                            type="number" 
                            min="1" 
                            v-model.number="it.quantity" 
                            class="step-input" 
                            @change="it.subtotal = it.quantity * it.unit_price"
                          />
                          <button class="step-btn" @click="updateItemQty(idx, 1)">+</button>
                        </div>
                      </td>
                      <td>
                        <input 
                          type="number" 
                          step="0.01" 
                          v-model.number="it.unit_price" 
                          class="styled-input-mini"
                          @input="it.subtotal = it.quantity * it.unit_price"
                        />
                      </td>
                      <td style="text-align: right; font-weight: 600;">
                        {{ (it.quantity * it.unit_price).toLocaleString('en-US', { minimumFractionDigits: 2 }) }}
                      </td>
                      <td>
                        <button class="btn-del-mini" @click="removeItem(idx)">
                          <Trash2 :size="14" />
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <!-- Grand Total Summary -->
              <div class="quote-summary-bar">
                <div class="notes-field">
                  <label>Commercial Terms & Delivery Notes</label>
                  <textarea v-model="quoteNotes" rows="2" class="styled-textarea" placeholder="Payment terms, delivery point, etc."></textarea>
                </div>
                <div class="quote-final-amount">
                  <span class="final-label">Total Quotation Value:</span>
                  <span class="final-val">TSH {{ quoteSubtotal.toLocaleString('en-US', { minimumFractionDigits: 2 }) }}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="inner-footer">
            <button class="btn-cancel" @click="showCreateModal = false">Cancel</button>
            <button class="btn-confirm-save" :disabled="loading" @click="handleSaveQuotation">
              <Check :size="16" />
              <span>Save & Issue Quotation</span>
            </button>
          </div>
        </div>
      </div>

      <!-- PRINT / PROFORMA MODAL -->
      <div v-if="showPrintModal && printQuote" class="print-preview-backdrop" @click.self="showPrintModal = false">
        <div class="print-preview-modal">
          <div class="print-controls no-print">
            <div class="print-meta-info">
              <FileText :size="18" class="text-indigo" />
              <span>{{ isSw ? 'Hakiki ya Ofa:' : 'Print Preview:' }} <strong>{{ printQuote.quote_number || printQuote.id }}</strong></span>
            </div>
            <div class="ctrl-btns">
              <button
                type="button"
                class="btn-download-pdf"
                :disabled="downloadingId === printQuote.id"
                @click="downloadQuotationPdf(printQuote)"
              >
                <RefreshCw v-if="downloadingId === printQuote.id" :size="15" class="spinner" />
                <Download v-else :size="15" />
                <span>{{ isSw ? 'Pakua PDF' : 'Download PDF' }}</span>
              </button>
              <button type="button" class="btn-print" @click="printDocument">
                <Printer :size="15" />
                <span>{{ isSw ? 'Chapisha' : 'Print' }}</span>
              </button>
              <button type="button" class="btn-close-print" @click="showPrintModal = false">
                <X :size="18" />
              </button>
            </div>
          </div>

          <!-- PRINTABLE SHEET -->
          <div class="printable-sheet" id="printable-quotation">
            <div class="doc-header">
              <div class="company-brand">
                <h1 class="brand-name">FRINGE INVESTMENT COMPANY LIMITED</h1>
                <p class="brand-sub">Stationery, Office Supplies, Printing & Wholesale Distribution</p>
                <p class="brand-contact">P.O. Box 1024, Commercial District, Tanzania | Phone: +255 700 000 000</p>
                <p class="brand-tax">TIN: 142-985-321 | VRN: 40-023819-W</p>
              </div>

              <div class="doc-badge-block">
                <div class="proforma-stamp">PROFORMA INVOICE / QUOTATION</div>
                <div class="doc-ref-row">
                  <span class="ref-label">Quote Ref:</span>
                  <span class="ref-val">{{ printQuote.id }}</span>
                </div>
                <div class="doc-ref-row">
                  <span class="ref-label">Date Issued:</span>
                  <span class="ref-val">{{ new Date(printQuote.created_at).toLocaleDateString('en-GB') }}</span>
                </div>
                <div class="doc-ref-row">
                  <span class="ref-label">Valid Until:</span>
                  <span class="ref-val">{{ printQuote.valid_until || new Date(new Date(printQuote.created_at).getTime() + 30 * 86400000).toLocaleDateString('en-GB') }}</span>
                </div>
              </div>
            </div>

            <div class="client-meta-box">
              <div class="client-col">
                <span class="col-title">QUOTATION PREPARED FOR:</span>
                <h3 class="client-name">{{ printQuote.customer_name }}</h3>
                <p v-if="printQuote.customer_phone">Phone: {{ printQuote.customer_phone }}</p>
                <p v-if="printQuote.customer_email">Email: {{ printQuote.customer_email }}</p>
              </div>
              <div class="client-col payment-info-col">
                <span class="col-title">BANK PAYMENT DETAILS:</span>
                <p><strong>Bank:</strong> CRDB Bank Plc</p>
                <p><strong>Account Name:</strong> Fringe Investment Co. Ltd</p>
                <p><strong>Account No:</strong> 0150293847200</p>
                <p><strong>Mobile Money Paybill:</strong> Lipa Namba 5829103</p>
              </div>
            </div>

            <table class="doc-items-table">
              <thead>
                <tr>
                  <th style="width: 40px;">#</th>
                  <th>Item Description</th>
                  <th style="width: 100px;">Packaging</th>
                  <th style="width: 80px; text-align: center;">Qty</th>
                  <th style="width: 140px; text-align: right;">Unit Price (TSH)</th>
                  <th style="width: 140px; text-align: right;">Subtotal (TSH)</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(it, i) in printQuote.items" :key="i">
                  <td>{{ i + 1 }}</td>
                  <td><strong>{{ it.product_name }}</strong></td>
                  <td>{{ it.is_pack ? it.pack_name : it.unit_name }}</td>
                  <td style="text-align: center;">{{ it.quantity }}</td>
                  <td style="text-align: right;">{{ parseFloat(it.unit_price).toLocaleString('en-US', { minimumFractionDigits: 2 }) }}</td>
                  <td style="text-align: right; font-weight: 600;">{{ (it.quantity * it.unit_price).toLocaleString('en-US', { minimumFractionDigits: 2 }) }}</td>
                </tr>
              </tbody>
            </table>

            <div class="doc-bottom-grid">
              <div class="doc-terms">
                <h4>Terms & Commercial Conditions</h4>
                <p>{{ printQuote.notes || '1. Prices include all statutory taxes unless specified.' }}</p>
                <p>2. Payment strictly upon delivery or as agreed in formal credit terms.</p>
                <p>3. Goods delivered remain the property of Fringe Investment Co. until fully paid.</p>
              </div>

              <div class="doc-totals-box">
                <div class="totals-row">
                  <span>Subtotal:</span>
                  <span>TSH {{ parseFloat(printQuote.total_amount).toLocaleString('en-US', { minimumFractionDigits: 2 }) }}</span>
                </div>
                <div class="totals-row">
                  <span>VAT (18% Included):</span>
                  <span>TSH {{ (parseFloat(printQuote.total_amount) * 0.18 / 1.18).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }}</span>
                </div>
                <div class="totals-row grand-total-row">
                  <span>TOTAL QUOTED:</span>
                  <span>TSH {{ parseFloat(printQuote.total_amount).toLocaleString('en-US', { minimumFractionDigits: 2 }) }}</span>
                </div>
              </div>
            </div>

            <div class="doc-sign-blocks">
              <div class="sign-box">
                <div class="sign-line"></div>
                <span>Prepared By (Wholesale Sales Officer)</span>
              </div>
              <div class="sign-box">
                <div class="sign-line"></div>
                <span>Authorized Signatory & Official Stamp</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(10, 15, 29, 0.85);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1050;
  padding: 1.5rem;
}

.quotations-card {
  background: #111827;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  width: 100%;
  max-width: 1100px;
  height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
  overflow: hidden;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.25rem 1.75rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(17, 24, 39, 0.6);
}

.header-title-box {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.icon-bubble {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(99, 102, 241, 0.15);
  display: flex;
  align-items: center;
  justify-content: center;
}

.text-indigo { color: #818cf8; }

.header-title-box h2 {
  font-size: 1.25rem;
  font-weight: 700;
  color: #f3f4f6;
  margin: 0;
}

.subtitle {
  font-size: 0.825rem;
  color: #9ca3af;
  margin: 0.2rem 0 0;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.btn-create {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: #4f46e5;
  color: white;
  border: none;
  padding: 0.6rem 1.1rem;
  border-radius: 10px;
  font-weight: 600;
  font-size: 0.875rem;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-create:hover {
  background: #4338ca;
  transform: translateY(-1px);
}

.btn-close {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: #9ca3af;
  border-radius: 10px;
  padding: 0.5rem;
  cursor: pointer;
}

.btn-close:hover {
  color: white;
  background: rgba(255, 255, 255, 0.1);
}

/* FILTER STRIP */
.filter-strip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1.75rem;
  background: rgba(15, 23, 42, 0.4);
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.status-tabs {
  display: flex;
  gap: 0.5rem;
}

.tab-btn {
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: #9ca3af;
  padding: 0.45rem 1rem;
  border-radius: 8px;
  font-size: 0.825rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.tab-btn.active {
  background: rgba(99, 102, 241, 0.2);
  color: #a5b4fc;
  border-color: #6366f1;
}

.search-box {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: rgba(30, 41, 59, 0.5);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  padding: 0.45rem 0.85rem;
  width: 300px;
}

.search-input {
  background: transparent;
  border: none;
  color: #e2e8f0;
  font-size: 0.85rem;
  outline: none;
  width: 100%;
}

.search-icon { color: #64748b; }

/* BODY */
.quotes-body {
  flex: 1;
  padding: 1.5rem 1.75rem 4.5rem;
  overflow-y: auto;
}

.quotes-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
  gap: 1.15rem;
}

.quote-card {
  background: #111827;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 16px;
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
  min-width: 0;
  overflow: hidden;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.22);
  transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
}

.quote-card:hover {
  border-color: rgba(148, 163, 184, 0.32);
  transform: translateY(-2px);
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid rgba(148, 163, 184, 0.12);
}

.quote-id-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.quote-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-weight: 800;
  color: #e2e8f0;
  font-size: 0.88rem;
  letter-spacing: 0.01em;
}

.quote-date {
  font-size: 0.75rem;
  color: #94a3b8;
}

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0.26rem 0.65rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  flex-shrink: 0;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.status-badge.pending { background: rgba(245, 158, 11, 0.15); color: #fbbf24; }
.status-badge.accepted { background: rgba(16, 185, 129, 0.16); color: #34d399; }
.status-badge.converted { background: rgba(99, 102, 241, 0.18); color: #a5b4fc; }
.status-badge.rejected { background: rgba(239, 68, 68, 0.16); color: #fb7185; }

.customer-info .cust-title {
  font-size: 1.05rem;
  font-weight: 800;
  color: #f8fafc;
  margin: 0 0 0.35rem;
  letter-spacing: -0.01em;
}

.cust-details {
  display: flex;
  flex-wrap: wrap;
  gap: 0.85rem;
  font-size: 0.78rem;
  color: #94a3b8;
}

.cust-details span {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.items-preview {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.items-count-badge {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #94a3b8;
}

.items-snippet {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.item-tag, .more-tag {
  background: rgba(30, 41, 59, 0.75);
  border: 1px solid rgba(148, 163, 184, 0.16);
  font-size: 0.75rem;
  font-weight: 600;
  padding: 0.25rem 0.6rem;
  border-radius: 7px;
  color: #cbd5e1;
}

.quote-totals {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.75rem 0.95rem;
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 11px;
}

.total-label {
  font-size: 0.76rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #94a3b8;
}

.total-val {
  font-size: 1.05rem;
  font-weight: 800;
  color: #f8fafc;
  font-variant-numeric: tabular-nums;
}

.card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  margin-top: auto;
  padding-top: 0.25rem;
}

.btn-action-view, .btn-action-convert {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.6rem 0.75rem;
  border-radius: 9px;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  border: 1px solid transparent;
  white-space: nowrap;
  min-width: 0;
  transition: all 0.16s ease;
}

.btn-action-view {
  flex: 1 1 92px;
  background: rgba(255, 255, 255, 0.05);
  color: #e2e8f0;
  border-color: rgba(148, 163, 184, 0.22);
}

.btn-action-view:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
}

.btn-action-convert {
  flex: 1 0 100%;
  order: 10;
  background: #4f46e5;
  color: #ffffff;
  box-shadow: 0 2px 8px rgba(79, 70, 229, 0.25);
}

.btn-action-convert:hover {
  background: #4338ca;
}

.status-quick-toggle {
  display: flex;
  gap: 0.35rem;
  flex-shrink: 0;
}

.btn-status-ok, .btn-status-no {
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border-radius: 9px;
  border: 1px solid transparent;
  cursor: pointer;
  transition: all 0.15s ease;
}

/* Light Mode Card Overrides */
.modal-overlay[data-theme="light"] .quote-card {
  background: #ffffff !important;
  border: 1px solid #e2e8f0 !important;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05), 0 4px 12px rgba(15, 23, 42, 0.03) !important;
}

.modal-overlay[data-theme="light"] .quote-card:hover {
  border-color: #cbd5e1 !important;
}

.modal-overlay[data-theme="light"] .card-top {
  border-bottom-color: #f1f5f9 !important;
}

.modal-overlay[data-theme="light"] .quote-id {
  color: #334155 !important;
}

.modal-overlay[data-theme="light"] .quote-date {
  color: #64748b !important;
}

.modal-overlay[data-theme="light"] .status-badge.pending { background: #fffbeb !important; color: #b45309 !important; }
.modal-overlay[data-theme="light"] .status-badge.accepted { background: #ecfdf5 !important; color: #059669 !important; }
.modal-overlay[data-theme="light"] .status-badge.converted { background: #eef2ff !important; color: #4338ca !important; }
.modal-overlay[data-theme="light"] .status-badge.rejected { background: #fef2f2 !important; color: #dc2626 !important; }

.modal-overlay[data-theme="light"] .customer-info .cust-title {
  color: #0f172a !important;
}

.modal-overlay[data-theme="light"] .cust-details {
  color: #64748b !important;
}

.modal-overlay[data-theme="light"] .items-count-badge {
  color: #64748b !important;
}

.modal-overlay[data-theme="light"] .item-tag,
.modal-overlay[data-theme="light"] .more-tag {
  background: #f8fafc !important;
  border: 1px solid #e2e8f0 !important;
  color: #334155 !important;
}

.modal-overlay[data-theme="light"] .quote-totals {
  background: #f8fafc !important;
  border: 1px solid #e2e8f0 !important;
}

.modal-overlay[data-theme="light"] .total-label {
  color: #64748b !important;
}

.modal-overlay[data-theme="light"] .total-val {
  color: #0f172a !important;
}

.modal-overlay[data-theme="light"] .btn-action-view {
  background: #ffffff !important;
  border: 1px solid #cbd5e1 !important;
  color: #334155 !important;
}

.modal-overlay[data-theme="light"] .btn-action-view:hover {
  background: #f8fafc !important;
  color: #0f172a !important;
}

.modal-overlay[data-theme="light"] .btn-action-convert {
  background: #4f46e5 !important;
  color: #ffffff !important;
}

.modal-overlay[data-theme="light"] .btn-action-convert:hover {
  background: #4338ca !important;
}

.modal-overlay[data-theme="light"] .btn-status-ok {
  background: #ecfdf5 !important;
  border-color: #a7f3d0 !important;
  color: #059669 !important;
}

.modal-overlay[data-theme="light"] .btn-status-no {
  background: #fef2f2 !important;
  border-color: #fecaca !important;
  color: #dc2626 !important;
}

.btn-status-ok { background: rgba(34, 197, 94, 0.2); color: #4ade80; }
.btn-status-no { background: rgba(239, 68, 68, 0.2); color: #f87171; }

/* STATE PLACEHOLDER */
.state-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4rem 2rem;
  text-align: center;
  color: #64748b;
}

.state-placeholder h3 {
  color: #cbd5e1;
  margin: 1rem 0 0.5rem;
}

/* INNER MODAL (CREATE QUOTE) */
.inner-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1100;
  padding: 1.5rem;
}

.inner-modal-card {
  background: #0f172a;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 14px;
  width: 100%;
  max-width: 850px;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7);
  overflow: hidden;
}

.inner-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.25rem 1.5rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.header-left h3 {
  font-size: 1.15rem;
  color: #f1f5f9;
  margin: 0;
}

.btn-close-sub {
  background: transparent;
  border: none;
  color: #94a3b8;
  cursor: pointer;
}

.inner-body {
  padding: 1.5rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.form-section {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.section-title {
  font-size: 0.925rem;
  font-weight: 700;
  color: #e2e8f0;
  margin: 0;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.section-header-split {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.form-row-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 1rem;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.field-group label {
  font-size: 0.8rem;
  font-weight: 600;
  color: #94a3b8;
}

.styled-input, .styled-select, .styled-textarea {
  background: rgba(30, 41, 59, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: #f1f5f9;
  border-radius: 8px;
  padding: 0.6rem 0.85rem;
  font-size: 0.875rem;
  outline: none;
}

.styled-input:focus, .styled-select:focus, .styled-textarea:focus {
  border-color: #6366f1;
}

.quick-add-select {
  padding: 0.45rem 0.85rem;
  font-size: 0.825rem;
}

/* TABLE */
.items-table-wrapper {
  background: rgba(15, 23, 42, 0.4);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  overflow: hidden;
}

.styled-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}

.styled-table th {
  background: rgba(30, 41, 59, 0.5);
  color: #94a3b8;
  font-weight: 600;
  padding: 0.75rem 1rem;
  text-align: left;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.styled-table td {
  padding: 0.65rem 1rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  color: #cbd5e1;
}

.unit-badge {
  background: rgba(99, 102, 241, 0.15);
  color: #a5b4fc;
  padding: 0.2rem 0.5rem;
  border-radius: 4px;
  font-size: 0.75rem;
}

.stepper-mini {
  display: flex;
  align-items: center;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  width: 90px;
  overflow: hidden;
}

.stepper-mini .step-btn {
  background: rgba(255, 255, 255, 0.05);
  border: none;
  color: #cbd5e1;
  padding: 0.35rem 0.6rem;
  cursor: pointer;
}

.stepper-mini .step-input {
  width: 100%;
  background: transparent;
  border: none;
  color: white;
  text-align: center;
  font-size: 0.85rem;
  outline: none;
}

.styled-input-mini {
  background: rgba(30, 41, 59, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  padding: 0.35rem 0.6rem;
  color: white;
  width: 120px;
  font-size: 0.85rem;
}

.btn-del-mini {
  background: transparent;
  border: none;
  color: #ef4444;
  cursor: pointer;
  padding: 0.25rem;
}

.quote-summary-bar {
  display: grid;
  grid-template-columns: 1fr 280px;
  gap: 1.5rem;
  align-items: center;
  margin-top: 0.5rem;
}

.notes-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.notes-field label {
  font-size: 0.75rem;
  color: #94a3b8;
}

.quote-final-amount {
  background: rgba(30, 41, 59, 0.6);
  border: 1px solid rgba(99, 102, 241, 0.3);
  border-radius: 10px;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.final-label {
  font-size: 0.8rem;
  color: #94a3b8;
}

.final-val {
  font-size: 1.35rem;
  font-weight: 800;
  color: #38bdf8;
}

.inner-footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  padding: 1.25rem 1.5rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(15, 23, 42, 0.4);
}

.btn-cancel {
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: #cbd5e1;
  padding: 0.6rem 1.25rem;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
}

.btn-confirm-save {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: #4f46e5;
  color: white;
  border: none;
  padding: 0.6rem 1.25rem;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
}

.btn-confirm-save:hover { background: #4338ca; }

/* PRINT PREVIEW */
.print-preview-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.8);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1200;
  padding: 1rem;
}

.print-preview-modal {
  background: #1e293b;
  border-radius: 12px;
  width: 100%;
  max-width: 900px;
  height: 94vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.print-controls {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1.5rem;
  background: #0f172a;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.print-meta-info {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: #cbd5e1;
  font-size: 0.95rem;
}

.ctrl-btns {
  display: flex;
  gap: 0.75rem;
}

.btn-print {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: #4f46e5;
  color: white;
  border: none;
  padding: 0.55rem 1.1rem;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
}

.btn-close-print {
  background: rgba(255, 255, 255, 0.1);
  border: none;
  color: white;
  padding: 0.55rem;
  border-radius: 8px;
  cursor: pointer;
}

.printable-sheet {
  background: white;
  color: #0f172a;
  flex: 1;
  overflow-y: auto;
  padding: 2.5rem 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.doc-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  border-bottom: 2px solid #0f172a;
  padding-bottom: 1.25rem;
}

.brand-name {
  font-size: 1.35rem;
  font-weight: 900;
  color: #0f172a;
  margin: 0;
}

/* ============================================================
   LIGHT MODE OVERRIDES — CREATE QUOTATION & PRINT MODALS
   ============================================================ */
.modal-overlay[data-theme="light"] .inner-modal-backdrop {
  background: rgba(15, 23, 42, 0.52);
}

.modal-overlay[data-theme="light"] .inner-modal-card {
  background: #ffffff !important;
  border: 1px solid #e2e8f0 !important;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.2), 0 4px 14px rgba(15, 23, 42, 0.06) !important;
}

.modal-overlay[data-theme="light"] .inner-header {
  background: #f8fafc !important;
  border-bottom: 1px solid #e2e8f0 !important;
  padding: 1.15rem 1.5rem;
}

.inner-header-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: rgba(99, 102, 241, 0.14);
  color: #818cf8;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.inner-header-sub {
  margin: 2px 0 0;
  font-size: 0.78rem;
  color: #94a3b8;
}

.modal-overlay[data-theme="light"] .inner-header-icon {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  color: #334155;
}

.modal-overlay[data-theme="light"] .inner-header-sub {
  color: #64748b;
}

.modal-overlay[data-theme="light"] .inner-header h3 {
  color: #0f172a !important;
  font-size: 1.05rem;
  font-weight: 800;
}

.modal-overlay[data-theme="light"] .btn-close-sub {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b !important;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.modal-overlay[data-theme="light"] .btn-close-sub:hover {
  background: #f1f5f9 !important;
  color: #0f172a !important;
}

.modal-overlay[data-theme="light"] .form-section {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 13px;
  padding: 1rem 1.15rem;
}

.modal-overlay[data-theme="light"] .inner-body {
  background: #ffffff !important;
}

.modal-overlay[data-theme="light"] .section-title {
  color: #334155 !important;
}

.modal-overlay[data-theme="light"] .field-group label,
.modal-overlay[data-theme="light"] .notes-field label {
  color: #475569 !important;
}

.modal-overlay[data-theme="light"] .styled-input,
.modal-overlay[data-theme="light"] .styled-select,
.modal-overlay[data-theme="light"] .styled-textarea,
.modal-overlay[data-theme="light"] .styled-input-mini {
  background: #ffffff !important;
  border: 1px solid #cbd5e1 !important;
  color: #0f172a !important;
}

.modal-overlay[data-theme="light"] .styled-input:focus,
.modal-overlay[data-theme="light"] .styled-select:focus,
.modal-overlay[data-theme="light"] .styled-textarea:focus,
.modal-overlay[data-theme="light"] .styled-input-mini:focus {
  border-color: #4f46e5 !important;
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.14);
}

.modal-overlay[data-theme="light"] .items-table-wrapper {
  background: #ffffff !important;
  border: 1px solid #e2e8f0 !important;
}

.modal-overlay[data-theme="light"] .styled-table th {
  background: #f8fafc !important;
  color: #475569 !important;
  border-bottom: 1px solid #e2e8f0 !important;
}

.modal-overlay[data-theme="light"] .styled-table td {
  color: #1e293b !important;
  border-bottom: 1px solid #f1f5f9 !important;
}

.modal-overlay[data-theme="light"] .unit-badge {
  background: #eef2ff !important;
  color: #4338ca !important;
  font-weight: 700;
}

.modal-overlay[data-theme="light"] .stepper-mini {
  border-color: #cbd5e1 !important;
  background: #ffffff !important;
}

.modal-overlay[data-theme="light"] .stepper-mini .step-btn {
  background: #f8fafc !important;
  color: #334155 !important;
}

.modal-overlay[data-theme="light"] .stepper-mini .step-btn:hover {
  background: #e2e8f0 !important;
}

.modal-overlay[data-theme="light"] .stepper-mini .step-input {
  color: #0f172a !important;
}

.modal-overlay[data-theme="light"] .quote-final-amount {
  background: #f8fafc !important;
  border: 1px solid #e2e8f0 !important;
}

.modal-overlay[data-theme="light"] .final-label {
  color: #64748b !important;
}

.modal-overlay[data-theme="light"] .final-val {
  color: #4f46e5 !important;
}

.modal-overlay[data-theme="light"] .inner-footer {
  background: #f8fafc !important;
  border-top: 1px solid #e2e8f0 !important;
}

.modal-overlay[data-theme="light"] .btn-cancel {
  background: #ffffff !important;
  border: 1px solid #cbd5e1 !important;
  color: #334155 !important;
}

.modal-overlay[data-theme="light"] .btn-cancel:hover {
  background: #f1f5f9 !important;
  color: #0f172a !important;
}

.modal-overlay[data-theme="light"] .print-preview-modal {
  background: #ffffff !important;
  border: 1px solid #e2e8f0 !important;
}

.modal-overlay[data-theme="light"] .print-controls {
  background: #f8fafc !important;
  border-bottom: 1px solid #e2e8f0 !important;
}

.modal-overlay[data-theme="light"] .print-meta-info {
  color: #0f172a !important;
}

.modal-overlay[data-theme="light"] .btn-close-print {
  background: #ffffff !important;
  border: 1px solid #cbd5e1 !important;
  color: #334155 !important;
}

@media (max-width: 680px) {
  .form-row-grid,
  .quote-summary-bar {
    grid-template-columns: 1fr;
  }

  .section-header-split {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.65rem;
  }
}

.brand-sub {
  font-size: 0.85rem;
  color: #475569;
  font-weight: 600;
  margin: 0.25rem 0;
}

.brand-contact, .brand-tax {
  font-size: 0.775rem;
  color: #64748b;
  margin: 0.15rem 0;
}

.doc-badge-block {
  text-align: right;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.proforma-stamp {
  background: #0f172a;
  color: white;
  font-weight: 800;
  font-size: 0.85rem;
  padding: 0.4rem 0.85rem;
  border-radius: 4px;
  letter-spacing: 0.05em;
}

.doc-ref-row {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  font-size: 0.85rem;
}

.ref-label { color: #64748b; font-weight: 600; }
.ref-val { font-weight: 700; color: #0f172a; }

.client-meta-box {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2rem;
  background: #f8fafc;
  padding: 1.25rem;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
}

.col-title {
  font-size: 0.725rem;
  font-weight: 800;
  color: #64748b;
  letter-spacing: 0.05em;
  display: block;
  margin-bottom: 0.35rem;
}

.client-name {
  font-size: 1.1rem;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 0.35rem;
}

.client-col p {
  font-size: 0.8rem;
  color: #334155;
  margin: 0.2rem 0;
}

.payment-info-col p {
  font-size: 0.8rem;
  margin: 0.2rem 0;
}

.doc-items-table {
  width: 100%;
  border-collapse: collapse;
}

.doc-items-table th {
  background: #0f172a;
  color: white;
  padding: 0.65rem 0.85rem;
  font-size: 0.8rem;
  text-align: left;
}

.doc-items-table td {
  padding: 0.65rem 0.85rem;
  border-bottom: 1px solid #e2e8f0;
  font-size: 0.825rem;
  color: #1e293b;
}

.doc-bottom-grid {
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: 2rem;
  margin-top: 1rem;
}

.doc-terms h4 {
  font-size: 0.825rem;
  font-weight: 800;
  margin: 0 0 0.4rem;
  color: #0f172a;
}

.doc-terms p {
  font-size: 0.75rem;
  color: #475569;
  margin: 0.25rem 0;
  line-height: 1.4;
}

.doc-totals-box {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  background: #f8fafc;
  padding: 1rem;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
}

.totals-row {
  display: flex;
  justify-content: space-between;
  font-size: 0.85rem;
  color: #475569;
}

.grand-total-row {
  border-top: 2px solid #0f172a;
  padding-top: 0.5rem;
  font-size: 1.05rem;
  font-weight: 900;
  color: #0f172a;
}

.doc-sign-blocks {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4rem;
  margin-top: 3.5rem;
  padding-top: 1rem;
}

.sign-box {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.sign-line {
  width: 100%;
  border-bottom: 1px dashed #94a3b8;
  margin-bottom: 0.5rem;
}

.sign-box span {
  font-size: 0.75rem;
  color: #64748b;
  font-weight: 600;
}

.btn-action-download {
  flex: 1 1 82px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.6rem 0.7rem;
  border-radius: 9px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  background: rgba(255, 255, 255, 0.05);
  color: #e2e8f0;
  border: 1px solid rgba(148, 163, 184, 0.22);
  white-space: nowrap;
  min-width: 0;
  transition: all 0.16s ease;
}

.btn-action-download:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}

.btn-action-download:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.modal-overlay[data-theme="light"] .btn-action-download {
  background: #ffffff !important;
  border: 1px solid #cbd5e1 !important;
  color: #334155 !important;
}

.modal-overlay[data-theme="light"] .btn-action-download:hover:not(:disabled) {
  background: #f8fafc !important;
  color: #0f172a !important;
}

.btn-download-pdf {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.55rem 1rem;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(255, 255, 255, 0.08);
  color: #f8fafc;
  font-size: 0.84rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-download-pdf:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.16);
}

.modal-overlay[data-theme="light"] .btn-download-pdf {
  background: #ffffff !important;
  border: 1px solid #cbd5e1 !important;
  color: #0f172a !important;
}

.modal-overlay[data-theme="light"] .btn-download-pdf:hover:not(:disabled) {
  background: #f1f5f9 !important;
}

/* Guarantee Crisp Official Paper Contrast in Both Light & Dark Modes */
.printable-sheet {
  background: #ffffff !important;
  color: #0f172a !important;
}

.printable-sheet .brand-name,
.printable-sheet .client-name,
.printable-sheet .ref-val,
.printable-sheet .doc-terms h4,
.printable-sheet .grand-total-row {
  color: #0f172a !important;
}

.printable-sheet .brand-sub,
.printable-sheet .brand-contact,
.printable-sheet .brand-tax,
.printable-sheet .ref-label,
.printable-sheet .col-title,
.printable-sheet .client-col p,
.printable-sheet .doc-terms p,
.printable-sheet .totals-row,
.printable-sheet .sign-box span {
  color: #334155 !important;
}

.printable-sheet .proforma-stamp {
  background: #0f172a !important;
  color: #ffffff !important;
}

.printable-sheet .client-meta-box,
.printable-sheet .doc-totals-box {
  background: #f8fafc !important;
  border: 1px solid #e2e8f0 !important;
}

.printable-sheet .doc-items-table th {
  background: #0f172a !important;
  color: #ffffff !important;
}

.printable-sheet .doc-items-table td {
  background: #ffffff !important;
  color: #1e293b !important;
  border-bottom: 1px solid #e2e8f0 !important;
}

.btn-action-download {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.6rem 0.7rem;
  border-radius: 9px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  background: rgba(255, 255, 255, 0.05);
  color: #e2e8f0;
  border: 1px solid rgba(148, 163, 184, 0.22);
  white-space: nowrap;
  transition: all 0.16s ease;
}

.btn-action-download:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}

.btn-action-download:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.modal-overlay[data-theme="light"] .btn-action-download {
  background: #ffffff !important;
  border: 1px solid #cbd5e1 !important;
  color: #334155 !important;
}

.modal-overlay[data-theme="light"] .btn-action-download:hover:not(:disabled) {
  background: #f8fafc !important;
  color: #0f172a !important;
}

.btn-download-pdf {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.55rem 1rem;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(255, 255, 255, 0.08);
  color: #f8fafc;
  font-size: 0.84rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-download-pdf:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.16);
}

.modal-overlay[data-theme="light"] .btn-download-pdf {
  background: #ffffff !important;
  border: 1px solid #cbd5e1 !important;
  color: #0f172a !important;
}

.modal-overlay[data-theme="light"] .btn-download-pdf:hover:not(:disabled) {
  background: #f1f5f9 !important;
}

/* Guarantee Crisp Official Paper Contrast in Both Light & Dark Modes */
.printable-sheet {
  background: #ffffff !important;
  color: #0f172a !important;
}

.printable-sheet .brand-name,
.printable-sheet .client-name,
.printable-sheet .ref-val,
.printable-sheet .doc-terms h4,
.printable-sheet .grand-total-row {
  color: #0f172a !important;
}

.printable-sheet .brand-sub,
.printable-sheet .brand-contact,
.printable-sheet .brand-tax,
.printable-sheet .ref-label,
.printable-sheet .col-title,
.printable-sheet .client-col p,
.printable-sheet .doc-terms p,
.printable-sheet .totals-row,
.printable-sheet .sign-box span {
  color: #334155 !important;
}

.printable-sheet .proforma-stamp {
  background: #0f172a !important;
  color: #ffffff !important;
}

.printable-sheet .client-meta-box,
.printable-sheet .doc-totals-box {
  background: #f8fafc !important;
  border: 1px solid #e2e8f0 !important;
}

.printable-sheet .doc-items-table th {
  background: #0f172a !important;
  color: #ffffff !important;
}

.printable-sheet .doc-items-table td {
  background: #ffffff !important;
  color: #1e293b !important;
  border-bottom: 1px solid #e2e8f0 !important;
}

/* PRINT MEDIA */
@media print {
  .no-print {
    display: none !important;
  }
  .modal-overlay, .print-preview-backdrop {
    position: static;
    background: transparent;
    padding: 0;
  }
  .print-preview-modal {
    height: auto;
    max-width: 100%;
    border-radius: 0;
    box-shadow: none;
  }
  .printable-sheet {
    padding: 0;
    overflow: visible;
  }
}
</style>

