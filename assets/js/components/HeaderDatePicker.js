// Component: HeaderDatePicker
// Calendario desplegable estilizado con la línea visual de AppHeader y HeaderSelect

import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useViewport } from '../composables/useViewport.js';

let nextPickerId = 1;

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];
const MONTH_SHORT = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic'
];
const WEEK_HEADERS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

function parseYMD(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

function formatYMD(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default {
  name: 'HeaderDatePicker',
  props: {
    modelValue: { type: String, default: '' },
    placeholder: { type: String, default: 'Seleccionar fecha' },
    ariaLabel: { type: String, default: '' },
    align: { type: String, default: 'left' }, // 'left' | 'right'
    block: { type: Boolean, default: false },
    compact: { type: Boolean, default: false },
    clearable: { type: Boolean, default: true },
    minDate: { type: String, default: '' },
    maxDate: { type: String, default: '' },
    rangeStart: { type: String, default: '' },
    rangeEnd: { type: String, default: '' }
  },
  emits: ['update:modelValue', 'change'],
  setup(props, { emit }) {
    const { isMobile } = useViewport();
    const instanceId = `dp-${nextPickerId++}`;
    const isOpen = ref(false);
    const showMonthPicker = ref(false);
    const rootRef = ref(null);
    const mobileSheetRef = ref(null);

    const todayStr = formatYMD(new Date());
    const initialDate = parseYMD(props.modelValue) || new Date();
    const viewYear = ref(initialDate.getFullYear());
    const viewMonth = ref(initialDate.getMonth()); // 0..11

    watch(() => props.modelValue, (val) => {
      const parsed = parseYMD(val);
      if (parsed) {
        viewYear.value = parsed.getFullYear();
        viewMonth.value = parsed.getMonth();
      }
    });

    const formattedLabel = computed(() => {
      const parsed = parseYMD(props.modelValue);
      if (!parsed) return '';
      const d = String(parsed.getDate()).padStart(2, '0');
      const m = MONTH_SHORT[parsed.getMonth()];
      const y = parsed.getFullYear();
      return `${d} ${m} ${y}`;
    });

    const normalizedRange = computed(() => {
      const a = props.rangeStart || '';
      const b = props.rangeEnd || '';
      if (!a || !b) return { start: '', end: '' };
      return a <= b ? { start: a, end: b } : { start: b, end: a };
    });

    const calendarDays = computed(() => {
      const firstOfMonth = new Date(viewYear.value, viewMonth.value, 1);
      const isoWeekday = (firstOfMonth.getDay() + 6) % 7; // 0=Mon..6=Sun
      const gridStart = new Date(viewYear.value, viewMonth.value, 1 - isoWeekday);

      const cells = [];
      for (let i = 0; i < 42; i++) {
        const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
        const ymd = formatYMD(dt);
        const inMonth = dt.getMonth() === viewMonth.value;
        const disabled = Boolean(
          (props.minDate && ymd < props.minDate) ||
          (props.maxDate && ymd > props.maxDate)
        );
        const isSelected = ymd === props.modelValue;
        const isToday = ymd === todayStr;
        const { start, end } = normalizedRange.value;
        const inRange = Boolean(start && end && ymd >= start && ymd <= end);
        const isRangeEdge = Boolean(start && end && (ymd === start || ymd === end));

        cells.push({
          ymd,
          day: dt.getDate(),
          inMonth,
          disabled,
          isSelected,
          isToday,
          inRange,
          isRangeEdge
        });
      }
      return cells;
    });

    function toggle(e) {
      if (e) e.stopPropagation();
      const next = !isOpen.value;
      if (next) {
        window.dispatchEvent(new CustomEvent('header-select:open', { detail: instanceId }));
        const base = parseYMD(props.modelValue) || new Date();
        viewYear.value = base.getFullYear();
        viewMonth.value = base.getMonth();
        showMonthPicker.value = false;
      }
      isOpen.value = next;
    }

    function prevMonth() {
      if (viewMonth.value === 0) {
        viewMonth.value = 11;
        viewYear.value -= 1;
      } else {
        viewMonth.value -= 1;
      }
    }

    function nextMonth() {
      if (viewMonth.value === 11) {
        viewMonth.value = 0;
        viewYear.value += 1;
      } else {
        viewMonth.value += 1;
      }
    }

    function selectMonth(mIdx) {
      viewMonth.value = mIdx;
      showMonthPicker.value = false;
    }

    function selectDate(ymd) {
      isOpen.value = false;
      showMonthPicker.value = false;
      emit('update:modelValue', ymd);
      emit('change', ymd);
    }

    function selectToday() {
      if ((props.minDate && todayStr < props.minDate) || (props.maxDate && todayStr > props.maxDate)) {
        return;
      }
      selectDate(todayStr);
    }

    function clearDate() {
      selectDate('');
    }

    function handleClickOutside(e) {
      const inRoot = rootRef.value && rootRef.value.contains(e.target);
      const inSheet = mobileSheetRef.value && mobileSheetRef.value.contains(e.target);
      if (!inRoot && !inSheet) {
        isOpen.value = false;
      }
    }

    function handleOtherOpen(e) {
      if (e.detail !== instanceId) {
        isOpen.value = false;
      }
    }

    function handleKeydown(e) {
      if (e.key === 'Escape' && isOpen.value) {
        isOpen.value = false;
      }
    }

    onMounted(() => {
      window.addEventListener('click', handleClickOutside);
      window.addEventListener('header-select:open', handleOtherOpen);
      window.addEventListener('keydown', handleKeydown);
    });

    onUnmounted(() => {
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('header-select:open', handleOtherOpen);
      window.removeEventListener('keydown', handleKeydown);
    });

    return {
      isMobile,
      MONTH_NAMES,
      MONTH_SHORT,
      WEEK_HEADERS,
      isOpen,
      showMonthPicker,
      rootRef,
      mobileSheetRef,
      viewYear,
      viewMonth,
      formattedLabel,
      calendarDays,
      toggle,
      prevMonth,
      nextMonth,
      selectMonth,
      selectDate,
      selectToday,
      clearDate
    };
  },
  template: `
    <div ref="rootRef" class="relative" :class="block ? 'w-full' : 'inline-block'">
      <button
        type="button"
        @click="toggle"
        :aria-expanded="isOpen"
        :aria-label="ariaLabel || placeholder"
        class="rounded-2xl border text-xs flex items-center justify-between gap-2 transition-all cursor-pointer shadow-xs hover:shadow-sm"
        :class="[
          isMobile ? 'min-h-[44px] px-3.5' : (compact ? 'h-9 px-3' : 'h-10 px-3.5'),
          block ? 'w-full' : '',
          isOpen
            ? 'bg-charcoal-100 border-charcoal-300 text-charcoal-900 shadow-inner'
            : 'bg-white hover:bg-charcoal-50 text-charcoal-900 border-charcoal-200 hover:border-charcoal-300'
        ]">
        <span class="flex items-center gap-2 min-w-0">
          <i class="ph ph-calendar-blank text-sm text-charcoal-600 shrink-0"></i>
          <span
            v-if="formattedLabel"
            class="font-bold text-charcoal-900 tracking-tight truncate">
            {{ formattedLabel }}
          </span>
          <span v-else class="font-medium text-charcoal-400 truncate">
            {{ placeholder }}
          </span>
        </span>
        <i
          class="ph ph-caret-down text-[10px] text-charcoal-400 transition-transform duration-200 shrink-0"
          :class="{ 'rotate-180': isOpen }"></i>
      </button>

      <!-- Desktop / Tablet: Popover anclado con clamping al viewport -->
      <div
        v-if="isOpen && !isMobile"
        @click.stop
        class="absolute top-full mt-2 w-72 max-w-[calc(100vw-1.5rem)] bg-white rounded-2xl shadow-xl border border-charcoal-200 p-3 z-50 animate-in fade-in zoom-in-95 duration-150"
        :class="align === 'right' ? 'right-0' : 'left-0'">

        <!-- Cabecera Mes / Año -->
        <div class="flex items-center justify-between gap-1 pb-2.5 mb-2 border-b border-charcoal-100">
          <button
            type="button"
            @click="showMonthPicker ? (viewYear -= 1) : prevMonth()"
            aria-label="Mes anterior"
            class="w-7 h-7 rounded-xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-charcoal-700 flex items-center justify-center cursor-pointer transition-colors">
            <i class="ph ph-caret-left text-xs"></i>
          </button>

          <button
            type="button"
            @click="showMonthPicker = !showMonthPicker"
            class="px-2.5 py-1 rounded-xl hover:bg-charcoal-50 text-xs font-bold text-charcoal-900 tracking-tight flex items-center gap-1 cursor-pointer transition-colors">
            <span>{{ showMonthPicker ? viewYear : (MONTH_NAMES[viewMonth] + ' ' + viewYear) }}</span>
            <i class="ph ph-caret-down text-[10px] text-charcoal-400 transition-transform duration-200" :class="{ 'rotate-180': showMonthPicker }"></i>
          </button>

          <button
            type="button"
            @click="showMonthPicker ? (viewYear += 1) : nextMonth()"
            aria-label="Mes siguiente"
            class="w-7 h-7 rounded-xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-charcoal-700 flex items-center justify-center cursor-pointer transition-colors">
            <i class="ph ph-caret-right text-xs"></i>
          </button>
        </div>

        <!-- Selector rápido de Mes -->
        <div v-if="showMonthPicker" class="grid grid-cols-3 gap-1.5 py-1">
          <button
            v-for="(mName, idx) in MONTH_SHORT"
            :key="mName"
            type="button"
            @click="selectMonth(idx)"
            class="py-2 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer"
            :class="viewMonth === idx
              ? 'bg-[#18181B] text-white'
              : 'bg-charcoal-50 hover:bg-charcoal-100 text-charcoal-700'">
            {{ mName }}
          </button>
        </div>

        <!-- Rejilla de Días -->
        <template v-else>
          <div class="grid grid-cols-7 gap-1 mb-1">
            <div
              v-for="wd in WEEK_HEADERS"
              :key="wd"
              class="h-6 flex items-center justify-center text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
              {{ wd }}
            </div>
          </div>

          <div class="grid grid-cols-7 gap-1">
            <button
              v-for="cell in calendarDays"
              :key="cell.ymd"
              type="button"
              :disabled="cell.disabled"
              @click="selectDate(cell.ymd)"
              class="relative h-8 rounded-xl text-xs mono-code flex items-center justify-center transition-all"
              :class="[
                cell.disabled ? 'opacity-30 cursor-not-allowed text-charcoal-300' : 'cursor-pointer',
                cell.isSelected
                  ? 'bg-[#18181B] text-white font-bold shadow-xs'
                  : (cell.inRange
                    ? 'bg-charcoal-100 text-charcoal-900 font-semibold hover:bg-charcoal-200'
                    : (cell.inMonth
                      ? 'text-charcoal-800 font-semibold hover:bg-charcoal-50'
                      : 'text-charcoal-300 font-medium hover:bg-charcoal-50')),
                (!cell.isSelected && cell.isToday) ? 'ring-1 ring-charcoal-300' : ''
              ]">
              <span>{{ cell.day }}</span>
              <span
                v-if="cell.isToday"
                class="absolute bottom-1 w-1 h-1 rounded-full"
                :class="cell.isSelected ? 'bg-emerald-400' : 'bg-emerald-500'"></span>
            </button>
          </div>
        </template>

        <!-- Acciones rápidas -->
        <div class="mt-2.5 pt-2 border-t border-charcoal-100 flex items-center justify-between gap-2">
          <button
            type="button"
            @click="selectToday"
            class="px-2.5 py-1 rounded-xl bg-charcoal-50 hover:bg-charcoal-100 text-[11px] font-bold text-charcoal-800 transition-colors cursor-pointer">
            Hoy
          </button>
          <button
            v-if="clearable && modelValue"
            type="button"
            @click="clearDate"
            class="px-2.5 py-1 rounded-xl hover:bg-charcoal-50 text-[11px] font-semibold text-charcoal-500 hover:text-charcoal-800 transition-colors cursor-pointer">
            Limpiar
          </button>
        </div>
      </div>

      <!-- Mobile (< 768px): Bottom Sheet táctil -->
      <Teleport to="body">
        <div
          v-if="isOpen && isMobile"
          class="fixed inset-0 z-[75] bg-transparent flex items-end justify-center p-3 modal-backdrop-anim"
          @click.self="isOpen = false">
          <div
            ref="mobileSheetRef"
            @click.stop
            class="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-charcoal-200 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-3 modal-card-anim">
            <div class="flex items-center justify-between pb-2 border-b border-charcoal-100">
              <span class="text-xs font-bold text-charcoal-900">{{ ariaLabel || placeholder }}</span>
              <button
                type="button"
                @click="isOpen = false"
                aria-label="Cerrar calendario"
                class="w-11 h-11 rounded-full flex items-center justify-center text-charcoal-500 hover:bg-charcoal-100 cursor-pointer">
                <i class="ph ph-x text-base"></i>
              </button>
            </div>

            <div class="flex items-center justify-between gap-1">
              <button
                type="button"
                @click="showMonthPicker ? (viewYear -= 1) : prevMonth()"
                aria-label="Mes anterior"
                class="w-11 h-11 rounded-2xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-charcoal-700 flex items-center justify-center cursor-pointer">
                <i class="ph ph-caret-left text-sm"></i>
              </button>

              <button
                type="button"
                @click="showMonthPicker = !showMonthPicker"
                class="min-h-[44px] px-3 py-1.5 rounded-2xl hover:bg-charcoal-50 text-xs font-bold text-charcoal-900 tracking-tight flex items-center gap-1.5 cursor-pointer">
                <span>{{ showMonthPicker ? viewYear : (MONTH_NAMES[viewMonth] + ' ' + viewYear) }}</span>
                <i class="ph ph-caret-down text-[10px] text-charcoal-400 transition-transform duration-200" :class="{ 'rotate-180': showMonthPicker }"></i>
              </button>

              <button
                type="button"
                @click="showMonthPicker ? (viewYear += 1) : nextMonth()"
                aria-label="Mes siguiente"
                class="w-11 h-11 rounded-2xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-charcoal-700 flex items-center justify-center cursor-pointer">
                <i class="ph ph-caret-right text-sm"></i>
              </button>
            </div>

            <div v-if="showMonthPicker" class="grid grid-cols-3 gap-2 py-1">
              <button
                v-for="(mName, idx) in MONTH_SHORT"
                :key="'m-mo-' + mName"
                type="button"
                @click="selectMonth(idx)"
                class="min-h-[44px] py-2 rounded-2xl text-xs font-bold capitalize transition-all cursor-pointer"
                :class="viewMonth === idx
                  ? 'bg-[#18181B] text-white'
                  : 'bg-charcoal-50 hover:bg-charcoal-100 text-charcoal-700'">
                {{ mName }}
              </button>
            </div>

            <template v-else>
              <div class="grid grid-cols-7 gap-1">
                <div
                  v-for="wd in WEEK_HEADERS"
                  :key="'m-wd-' + wd"
                  class="h-6 flex items-center justify-center text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
                  {{ wd }}
                </div>
              </div>

              <div class="grid grid-cols-7 gap-1">
                <button
                  v-for="cell in calendarDays"
                  :key="'m-d-' + cell.ymd"
                  type="button"
                  :disabled="cell.disabled"
                  @click="selectDate(cell.ymd)"
                  class="relative h-10 rounded-xl text-xs mono-code flex items-center justify-center transition-all"
                  :class="[
                    cell.disabled ? 'opacity-30 cursor-not-allowed text-charcoal-300' : 'cursor-pointer',
                    cell.isSelected
                      ? 'bg-[#18181B] text-white font-bold shadow-xs'
                      : (cell.inRange
                        ? 'bg-charcoal-100 text-charcoal-900 font-semibold hover:bg-charcoal-200'
                        : (cell.inMonth
                          ? 'text-charcoal-800 font-semibold hover:bg-charcoal-50'
                          : 'text-charcoal-300 font-medium hover:bg-charcoal-50')),
                    (!cell.isSelected && cell.isToday) ? 'ring-1 ring-charcoal-300' : ''
                  ]">
                  <span>{{ cell.day }}</span>
                  <span
                    v-if="cell.isToday"
                    class="absolute bottom-1 w-1 h-1 rounded-full"
                    :class="cell.isSelected ? 'bg-emerald-400' : 'bg-emerald-500'"></span>
                </button>
              </div>
            </template>

            <div class="pt-2 border-t border-charcoal-100 flex items-center justify-between gap-2">
              <button
                type="button"
                @click="selectToday"
                class="min-h-[44px] px-4 py-2 rounded-2xl bg-charcoal-100 hover:bg-charcoal-200 text-xs font-bold text-charcoal-800 transition-colors cursor-pointer">
                Hoy
              </button>
              <button
                v-if="clearable && modelValue"
                type="button"
                @click="clearDate"
                class="min-h-[44px] px-4 py-2 rounded-2xl hover:bg-charcoal-50 text-xs font-semibold text-charcoal-500 hover:text-charcoal-800 transition-colors cursor-pointer">
                Limpiar
              </button>
            </div>
          </div>
        </div>
      </Teleport>
    </div>
  `
};
