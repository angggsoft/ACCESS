// Component: HeaderSelect
// Selector desplegable unificado con el estilo de los selectores del AppHeader (botón 2xl, panel flotante, opción activa #18181B y check esmeralda)

import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useViewport } from '../composables/useViewport.js';

let nextSelectId = 1;

export default {
  name: 'HeaderSelect',
  props: {
    modelValue: { type: [String, Number, Boolean, null], default: '' },
    options: { type: Array, default: () => [] }, // [{ value, label, subtitle?, icon? }]
    placeholder: { type: String, default: 'Seleccionar...' },
    icon: { type: String, default: '' },
    prefix: { type: String, default: '' },
    ariaLabel: { type: String, default: '' },
    align: { type: String, default: 'left' }, // 'left' | 'right'
    menuWidth: { type: String, default: 'min-w-full w-64' },
    block: { type: Boolean, default: false },
    compact: { type: Boolean, default: false },
    searchable: { type: Boolean, default: false },
    searchPlaceholder: { type: String, default: 'Filtrar opciones...' }
  },
  emits: ['update:modelValue', 'change'],
  setup(props, { emit }) {
    const { isMobile } = useViewport();
    const instanceId = nextSelectId++;
    const isOpen = ref(false);
    const rootRef = ref(null);
    const mobileSheetRef = ref(null);
    const searchInputRef = ref(null);
    const optionQuery = ref('');

    const normalizedOptions = computed(() => {
      return (props.options || []).map(opt => {
        if (opt && typeof opt === 'object' && 'value' in opt) {
          return opt;
        }
        return { value: opt, label: String(opt ?? '') };
      });
    });

    const selectedOption = computed(() => {
      return normalizedOptions.value.find(o => String(o.value) === String(props.modelValue)) || null;
    });

    const filteredOptions = computed(() => {
      const q = optionQuery.value.trim().toLowerCase();
      if (!q) return normalizedOptions.value;
      return normalizedOptions.value.filter(o => {
        return (
          String(o.label || '').toLowerCase().includes(q) ||
          String(o.subtitle || '').toLowerCase().includes(q)
        );
      });
    });

    function isSelected(val) {
      return String(val) === String(props.modelValue);
    }

    function toggle(e) {
      if (e) e.stopPropagation();
      const next = !isOpen.value;
      if (next) {
        window.dispatchEvent(new CustomEvent('header-select:open', { detail: instanceId }));
        optionQuery.value = '';
      }
      isOpen.value = next;
    }

    function selectOption(opt) {
      isOpen.value = false;
      optionQuery.value = '';
      emit('update:modelValue', opt.value);
      emit('change', opt.value);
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

    watch(isOpen, async (open) => {
      if (open && props.searchable) {
        await nextTick();
        if (searchInputRef.value) searchInputRef.value.focus();
      }
    });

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
      isOpen,
      rootRef,
      mobileSheetRef,
      searchInputRef,
      optionQuery,
      selectedOption,
      filteredOptions,
      isSelected,
      toggle,
      selectOption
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
          <i v-if="icon" :class="['ph', icon, 'text-sm text-charcoal-600 shrink-0']"></i>
          <span v-if="prefix" class="text-charcoal-400 font-semibold shrink-0">{{ prefix }}</span>
          <span class="font-bold text-charcoal-900 tracking-tight truncate">
            {{ selectedOption ? selectedOption.label : placeholder }}
          </span>
        </span>
        <i
          class="ph ph-caret-down text-[10px] text-charcoal-400 transition-transform duration-200 shrink-0"
          :class="{ 'rotate-180': isOpen }"></i>
      </button>

      <!-- Desktop / Tablet: menú anclado con clamping al viewport -->
      <div
        v-if="isOpen && !isMobile"
        class="absolute top-full mt-2 bg-white rounded-2xl shadow-xl border border-charcoal-200 p-1.5 z-50 max-w-[calc(100vw-1.5rem)] animate-in fade-in zoom-in-95 duration-150"
        :class="[align === 'right' ? 'right-0' : 'left-0', menuWidth]">

        <div v-if="searchable" class="p-1 pb-1.5 border-b border-charcoal-100 mb-1">
          <div class="relative">
            <i class="ph ph-magnifying-glass absolute left-2.5 top-1/2 -translate-y-1/2 text-charcoal-400 text-xs"></i>
            <input
              ref="searchInputRef"
              v-model="optionQuery"
              type="text"
              @click.stop
              :placeholder="searchPlaceholder"
              class="w-full h-8 pl-8 pr-2.5 rounded-xl border border-charcoal-200 bg-offwhite text-xs text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-charcoal-900"
            />
          </div>
        </div>

        <div class="space-y-1 max-h-64 overflow-y-auto">
          <button
            v-for="opt in filteredOptions"
            :key="String(opt.value)"
            type="button"
            @click="selectOption(opt)"
            class="w-full px-3 py-2 rounded-xl text-left flex items-center gap-2.5 transition-all cursor-pointer group"
            :class="isSelected(opt.value) ? 'bg-[#18181B] text-white' : 'hover:bg-charcoal-50 text-charcoal-800'">
            <i
              v-if="opt.icon || icon"
              :class="[
                'ph text-base shrink-0 transition-colors',
                opt.icon || icon,
                isSelected(opt.value) ? 'text-white' : 'text-charcoal-500 group-hover:text-charcoal-900'
              ]"></i>
            <div class="min-w-0 flex-1">
              <p class="text-xs font-bold leading-tight truncate">{{ opt.label }}</p>
              <p
                v-if="opt.subtitle"
                class="text-[11px] mt-0.5 truncate font-medium"
                :class="isSelected(opt.value) ? 'text-charcoal-300' : 'text-charcoal-400'">
                {{ opt.subtitle }}
              </p>
            </div>
            <i v-if="isSelected(opt.value)" class="ph ph-check text-xs text-emerald-400 shrink-0"></i>
          </button>

          <div v-if="!filteredOptions.length" class="py-4 px-3 text-center text-[11px] text-charcoal-400">
            Sin coincidencias
          </div>
        </div>
      </div>

      <!-- Mobile (< 768px): Bottom Sheet limpio sin desbordamiento -->
      <Teleport to="body">
        <div
          v-if="isOpen && isMobile"
          class="fixed inset-0 z-[75] bg-transparent flex items-end justify-center p-3 modal-backdrop-anim"
          @click.self="isOpen = false">
          <div
            ref="mobileSheetRef"
            @click.stop
            class="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-charcoal-200 overflow-hidden flex flex-col max-h-[78dvh] modal-card-anim">
            <div class="px-4 py-3 border-b border-charcoal-100 flex items-center justify-between gap-2 shrink-0">
              <span class="text-xs font-bold text-charcoal-900 truncate">{{ ariaLabel || placeholder }}</span>
              <button
                type="button"
                @click="isOpen = false"
                aria-label="Cerrar selector"
                class="w-11 h-11 rounded-full flex items-center justify-center text-charcoal-500 hover:bg-charcoal-100 cursor-pointer shrink-0">
                <i class="ph ph-x text-base"></i>
              </button>
            </div>

            <div v-if="searchable" class="p-3 pb-2 border-b border-charcoal-100 shrink-0">
              <div class="relative">
                <i class="ph ph-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-400 text-sm"></i>
                <input
                  ref="searchInputRef"
                  v-model="optionQuery"
                  type="text"
                  :placeholder="searchPlaceholder"
                  class="w-full h-11 pl-9 pr-3 rounded-2xl border border-charcoal-200 bg-offwhite text-xs text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-charcoal-900"
                />
              </div>
            </div>

            <div class="p-2 space-y-1 overflow-y-auto flex-1 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                v-for="opt in filteredOptions"
                :key="'m-' + String(opt.value)"
                type="button"
                @click="selectOption(opt)"
                class="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl text-left flex items-center gap-3 transition-all cursor-pointer"
                :class="isSelected(opt.value) ? 'bg-[#18181B] text-white' : 'hover:bg-charcoal-50 text-charcoal-800'">
                <i
                  v-if="opt.icon || icon"
                  :class="[
                    'ph text-base shrink-0',
                    opt.icon || icon,
                    isSelected(opt.value) ? 'text-white' : 'text-charcoal-500'
                  ]"></i>
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-bold leading-tight truncate">{{ opt.label }}</p>
                  <p
                    v-if="opt.subtitle"
                    class="text-[11px] mt-0.5 truncate font-medium"
                    :class="isSelected(opt.value) ? 'text-charcoal-300' : 'text-charcoal-400'">
                    {{ opt.subtitle }}
                  </p>
                </div>
                <i v-if="isSelected(opt.value)" class="ph ph-check text-xs text-emerald-400 shrink-0"></i>
              </button>

              <div v-if="!filteredOptions.length" class="py-6 px-3 text-center text-xs text-charcoal-400">
                Sin coincidencias
              </div>
            </div>
          </div>
        </div>
      </Teleport>
    </div>
  `
};
