<template>
  <AdminSettingsLayout>
    <div class="mx-auto max-w-4xl space-y-6 p-6 font-thai">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-lg font-semibold text-gray-900">Segments</h1>
          <p class="text-xs text-gray-500">จัดกลุ่ม contact อัตโนมัติด้วยกฎ — ระบบจะอัปเดตสมาชิกทุกครั้งที่มีข้อความเข้า</p>
        </div>
        <button
          class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
          @click="openCreate"
        >
          <Icon name="heroicons:plus" class="-ml-0.5 mr-1 inline h-4 w-4" />
          สร้าง Segment
        </button>
      </div>

      <div v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{{ error }}</div>

      <!-- Loading -->
      <div v-if="loading && items.length === 0" class="space-y-2">
        <div v-for="i in 3" :key="i" class="h-16 animate-pulse rounded-lg bg-gray-100" />
      </div>

      <!-- Empty -->
      <div
        v-else-if="items.length === 0"
        class="rounded-xl border border-dashed border-gray-300 p-10 text-center text-gray-400"
      >
        <Icon name="heroicons:user-group" class="mx-auto mb-2 h-10 w-10" />
        <p class="text-sm">ยังไม่มี Segment</p>
        <p class="mt-1 text-xs">สร้าง Segment เพื่อจัดกลุ่ม contact ตามเงื่อนไขที่กำหนด</p>
      </div>

      <!-- List -->
      <div v-else class="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table class="min-w-full text-sm">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-4 py-2 text-left font-medium text-gray-600">ชื่อ</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">Logic</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">กฎ</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">Contacts</th>
              <th class="px-4 py-2 text-left font-medium text-gray-600">สถานะ</th>
              <th class="px-4 py-2" />
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="seg in items" :key="seg.id" class="hover:bg-gray-50">
              <td class="px-4 py-3">
                <p class="font-medium text-gray-900">{{ seg.name }}</p>
                <p v-if="seg.description" class="mt-0.5 text-xs text-gray-500">{{ seg.description }}</p>
              </td>
              <td class="px-4 py-3 text-xs text-gray-600">
                <span
                  class="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[10px]"
                >{{ seg.definition.logic.toUpperCase() }}</span>
              </td>
              <td class="px-4 py-3 text-xs text-gray-500">{{ seg.definition.rules.length }} กฎ</td>
              <td class="px-4 py-3 text-xs text-gray-600">{{ seg.contactCount }}</td>
              <td class="px-4 py-3">
                <span
                  :class="seg.isActive
                    ? 'bg-green-50 text-green-700'
                    : 'bg-gray-100 text-gray-500'"
                  class="rounded-full px-2 py-0.5 text-xs"
                >{{ seg.isActive ? 'เปิด' : 'ปิด' }}</span>
              </td>
              <td class="px-4 py-3">
                <div class="flex items-center gap-2">
                  <button
                    class="text-xs text-brand-600 hover:underline"
                    @click="openEdit(seg)"
                  >แก้ไข</button>
                  <button
                    class="text-xs text-red-500 hover:underline"
                    @click="confirmDelete(seg)"
                  >ลบ</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Create / Edit Modal -->
      <div
        v-if="showModal"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
        @click.self="closeModal"
      >
        <div class="w-full max-w-xl rounded-xl bg-white p-6 shadow-xl">
          <h2 class="mb-4 text-base font-semibold text-gray-900">
            {{ editingId ? 'แก้ไข Segment' : 'สร้าง Segment ใหม่' }}
          </h2>

          <div class="space-y-4">
            <!-- Name -->
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-700">ชื่อ Segment</label>
              <input
                v-model="form.name"
                type="text"
                class="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                placeholder="เช่น VIP Customers"
              />
            </div>

            <!-- Description -->
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-700">คำอธิบาย (ไม่บังคับ)</label>
              <input
                v-model="form.description"
                type="text"
                class="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>

            <!-- Logic toggle -->
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-700">Logic</label>
              <div class="flex gap-2">
                <button
                  v-for="opt in ['and', 'or']"
                  :key="opt"
                  :class="form.logic === opt
                    ? 'bg-brand-600 text-white'
                    : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50'"
                  class="rounded-md px-3 py-1 text-xs font-medium"
                  @click="form.logic = opt as 'and' | 'or'"
                >{{ opt.toUpperCase() }}</button>
              </div>
              <p class="mt-1 text-[10px] text-gray-400">
                AND = ต้องผ่านทุกกฎ, OR = ผ่านกฎใดกฎหนึ่งก็พอ
              </p>
            </div>

            <!-- Rules -->
            <div>
              <div class="mb-2 flex items-center justify-between">
                <label class="text-xs font-medium text-gray-700">กฎ</label>
                <button
                  class="text-xs text-brand-600 hover:underline"
                  @click="addRule"
                >+ เพิ่มกฎ</button>
              </div>

              <div
                v-if="form.rules.length === 0"
                class="rounded-lg border border-dashed border-gray-300 p-4 text-center text-xs text-gray-400"
              >
                ยังไม่มีกฎ — กด "+ เพิ่มกฎ" เพื่อเริ่มต้น
              </div>

              <div
                v-for="(rule, idx) in form.rules"
                :key="idx"
                class="mb-2 flex items-center gap-2"
              >
                <!-- Field -->
                <select
                  v-model="rule.field"
                  class="rounded-md border border-gray-300 bg-white py-1 pl-2 pr-6 text-xs focus:border-brand-500 focus:outline-none"
                  @change="onFieldChange(idx)"
                >
                  <option v-for="f in FIELDS" :key="f.value" :value="f.value">{{ f.label }}</option>
                </select>

                <!-- Op -->
                <select
                  v-model="rule.op"
                  class="rounded-md border border-gray-300 bg-white py-1 pl-2 pr-6 text-xs focus:border-brand-500 focus:outline-none"
                >
                  <option v-for="o in opsFor(rule.field)" :key="o.value" :value="o.value">{{ o.label }}</option>
                </select>

                <!-- Value (hidden for boolean/flag ops) -->
                <input
                  v-if="!isNoValueOp(rule.op)"
                  v-model="rule.value"
                  type="text"
                  class="flex-1 rounded-md border border-gray-300 px-2 py-1 text-xs focus:border-brand-500 focus:outline-none"
                  placeholder="ค่า..."
                />
                <span v-else class="flex-1 text-xs text-gray-400">—</span>

                <button class="text-gray-400 hover:text-red-500" @click="removeRule(idx)">
                  <Icon name="heroicons:x-mark" class="h-4 w-4" />
                </button>
              </div>
            </div>

            <!-- Active toggle -->
            <div class="flex items-center gap-2">
              <input
                id="seg-active"
                v-model="form.isActive"
                type="checkbox"
                class="h-4 w-4 rounded border-gray-300 text-brand-600"
              />
              <label for="seg-active" class="text-xs text-gray-700">เปิดใช้งาน</label>
            </div>

            <div v-if="formError" class="text-xs text-red-600">{{ formError }}</div>
          </div>

          <div class="mt-6 flex justify-end gap-2">
            <button
              class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
              @click="closeModal"
            >ยกเลิก</button>
            <button
              class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              :disabled="saving"
              @click="save"
            >{{ saving ? 'กำลังบันทึก…' : 'บันทึก' }}</button>
          </div>
        </div>
      </div>
    </div>
  </AdminSettingsLayout>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

interface SegmentRule {
  field: string
  op: string
  value: string
}

interface SegmentDefinition {
  logic: 'and' | 'or'
  rules: SegmentRule[]
}

interface Segment {
  id: string
  name: string
  description: string | null
  definition: SegmentDefinition
  isActive: boolean
  contactCount: number
  createdAt: string
  updatedAt: string
}

const FIELDS = [
  { value: 'displayName', label: 'ชื่อ (displayName)' },
  { value: 'lineUserId', label: 'LINE User ID' },
  { value: 'language', label: 'ภาษา (language)' },
  { value: 'tags', label: 'แท็ก (tags)' },
  { value: 'isBlocked', label: 'ถูกบล็อก (isBlocked)' },
  { value: 'createdAt', label: 'วันที่สร้าง' },
]

const STRING_OPS = [
  { value: 'equals', label: 'equals' },
  { value: 'not_equals', label: 'not equals' },
  { value: 'contains', label: 'contains' },
  { value: 'not_contains', label: 'not contains' },
  { value: 'starts_with', label: 'starts with' },
  { value: 'ends_with', label: 'ends with' },
]

const TAG_OPS = [
  { value: 'has_tag', label: 'has tag' },
  { value: 'not_has_tag', label: 'not has tag' },
]

const BOOL_OPS = [
  { value: 'is_true', label: 'is true' },
  { value: 'is_false', label: 'is false' },
]

const DATE_OPS = [
  { value: 'before', label: 'before' },
  { value: 'after', label: 'after' },
]

function opsFor(field: string) {
  if (field === 'tags') return TAG_OPS
  if (field === 'isBlocked') return BOOL_OPS
  if (field === 'createdAt') return DATE_OPS
  return STRING_OPS
}

function isNoValueOp(op: string) {
  return op === 'is_true' || op === 'is_false'
}

const { apiFetch } = useApi()
const items = ref<Segment[]>([])
const loading = ref(false)
const error = ref('')
const showModal = ref(false)
const saving = ref(false)
const formError = ref('')
const editingId = ref<string | null>(null)

const defaultForm = () => ({
  name: '',
  description: '',
  logic: 'and' as 'and' | 'or',
  rules: [] as SegmentRule[],
  isActive: true,
})

const form = ref(defaultForm())

async function load() {
  loading.value = true
  error.value = ''
  try {
    const res = await apiFetch<Segment[]>('/api/v1/segments')
    items.value = Array.isArray(res) ? res : []
  } catch {
    error.value = 'โหลดข้อมูลไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}

function openCreate() {
  editingId.value = null
  form.value = defaultForm()
  formError.value = ''
  showModal.value = true
}

function openEdit(seg: Segment) {
  editingId.value = seg.id
  form.value = {
    name: seg.name,
    description: seg.description ?? '',
    logic: seg.definition.logic,
    rules: seg.definition.rules.map((r) => ({ ...r })),
    isActive: seg.isActive,
  }
  formError.value = ''
  showModal.value = true
}

function closeModal() {
  showModal.value = false
}

function addRule() {
  form.value.rules.push({ field: 'displayName', op: 'contains', value: '' })
}

function removeRule(idx: number) {
  form.value.rules.splice(idx, 1)
}

function onFieldChange(idx: number) {
  const rule = form.value.rules[idx]
  if (!rule) return
  const ops = opsFor(rule.field)
  rule.op = ops[0]?.value ?? 'equals'
  rule.value = ''
}

async function save() {
  formError.value = ''
  if (!form.value.name.trim()) {
    formError.value = 'กรุณาระบุชื่อ Segment'
    return
  }

  const body = {
    name: form.value.name.trim(),
    description: form.value.description.trim() || undefined,
    definition: {
      logic: form.value.logic,
      rules: form.value.rules.map((r) => ({
        field: r.field,
        op: r.op,
        value: isNoValueOp(r.op) ? '' : r.value,
      })),
    },
    isActive: form.value.isActive,
  }

  saving.value = true
  try {
    if (editingId.value) {
      await apiFetch(`/api/v1/segments/${editingId.value}`, { method: 'PATCH', body })
    } else {
      await apiFetch('/api/v1/segments', { method: 'POST', body })
    }
    showModal.value = false
    await load()
  } catch {
    formError.value = 'บันทึกไม่สำเร็จ กรุณาลองใหม่'
  } finally {
    saving.value = false
  }
}

async function confirmDelete(seg: Segment) {
  if (!confirm(`ลบ Segment "${seg.name}" ใช่หรือไม่?`)) return
  try {
    await apiFetch(`/api/v1/segments/${seg.id}`, { method: 'DELETE' })
    await load()
  } catch {
    error.value = 'ลบไม่สำเร็จ'
  }
}

onMounted(load)
</script>
