// Component: MorphDropdown
// Contenedor estilo iOS/Dynamic Island: el propio botón selector se transforma con física de resorte en su panel de opciones,
// garantizando el espacio mínimo para su contenido y empujando suavemente a los componentes aledaños al expandirse.

import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue';

let nextMorphId = 1;

export default {
  name: 'MorphDropdown',
  props: {
    align: { type: String, default: 'left' }, // 'left' | 'right'
    expandedWidth: { type: Number, default: 240 },
    maxWidth: { type: Number, default: 420 },
    closedClass: { type: String, default: 'rounded-2xl bg-white hover:bg-charcoal-50 border border-charcoal-200 hover:border-charcoal-300 shadow-xs hover:shadow-sm' },
    openClass: { type: String, default: 'rounded-2xl bg-white border border-charcoal-200 shadow-2xl' },
    triggerClass: { type: String, default: 'h-10 px-3.5' },
    bodyClass: { type: String, default: 'p-1.5' },
    ariaLabel: { type: String, default: '' }
  },
  emits: ['open-change'],
  setup(props, { emit }) {
    const instanceId = nextMorphId++;
    const isOpen = ref(false);
    const isClosing = ref(false);
    const rootRef = ref(null);
    const sizerRef = ref(null);
    const triggerBtnRef = ref(null);
    const bodyRef = ref(null);

    const cardWidth = ref(null);
    const cardHeight = ref(40);
    let closeTimer = null;
    let bodyResizeObserver = null;

    function syncOpenHeight() {
      if (!isOpen.value || !bodyRef.value) return;
      const triggerH = triggerBtnRef.value ? Math.ceil(triggerBtnRef.value.offsetHeight) : 40;
      const bodyH = Math.ceil(bodyRef.value.offsetHeight);
      cardHeight.value = triggerH + bodyH + 4;
    }

    const wrapStyle = computed(() => (
      cardWidth.value !== null ? { width: `${cardWidth.value}px` } : {}
    ));

    const cardStyle = computed(() => ({
      width: cardWidth.value !== null ? `${cardWidth.value}px` : '100%',
      height: `${cardHeight.value}px`
    }));

    function measureClosedWidth() {
      if (!sizerRef.value) return 140;
      return Math.max(40, Math.ceil(sizerRef.value.getBoundingClientRect().width));
    }

    async function open() {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      isClosing.value = false;
      const closedW = measureClosedWidth();
      cardWidth.value = closedW;
      cardHeight.value = 40;
      isOpen.value = true;
      emit('open-change', true);
      window.dispatchEvent(new CustomEvent('header-morph:open', { detail: instanceId }));

      await nextTick();
      let targetW = Math.max(closedW, props.expandedWidth);
      let triggerH = triggerBtnRef.value ? Math.ceil(triggerBtnRef.value.offsetHeight) : 40;
      let bodyH = 0;

      if (bodyRef.value) {
        const prevWidth = bodyRef.value.style.width;
        const prevMinWidth = bodyRef.value.style.minWidth;
        bodyRef.value.style.width = 'max-content';
        bodyRef.value.style.minWidth = `${props.expandedWidth}px`;
        const naturalBodyW = Math.ceil(bodyRef.value.getBoundingClientRect().width) + 14;
        targetW = Math.min(props.maxWidth, Math.max(closedW, props.expandedWidth, naturalBodyW));

        bodyRef.value.style.width = `${Math.max(targetW - 2, 120)}px`;
        bodyRef.value.style.minWidth = '';
        bodyH = Math.ceil(bodyRef.value.offsetHeight);
        bodyRef.value.style.width = prevWidth;
        bodyRef.value.style.minWidth = prevMinWidth;
      }

      const targetH = triggerH + bodyH + 4;
      if (typeof ResizeObserver !== 'undefined' && bodyRef.value) {
        if (bodyResizeObserver) bodyResizeObserver.disconnect();
        bodyResizeObserver = new ResizeObserver(() => syncOpenHeight());
        bodyResizeObserver.observe(bodyRef.value);
      }
      requestAnimationFrame(() => {
        if (!isOpen.value) return;
        cardWidth.value = targetW;
        cardHeight.value = targetH;
      });
    }

    function close() {
      if (!isOpen.value) return;
      if (bodyResizeObserver) {
        bodyResizeObserver.disconnect();
        bodyResizeObserver = null;
      }
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      const closedW = measureClosedWidth();
      isClosing.value = true;
      isOpen.value = false;
      emit('open-change', false);
      cardWidth.value = closedW;
      cardHeight.value = 40;

      closeTimer = setTimeout(() => {
        isClosing.value = false;
        cardWidth.value = null;
        closeTimer = null;
      }, 400);
    }

    function toggle(e) {
      if (e) e.stopPropagation();
      if (isOpen.value) {
        close();
      } else {
        open();
      }
    }

    function handleClickOutside(e) {
      if (isOpen.value && rootRef.value && !rootRef.value.contains(e.target)) {
        close();
      }
    }

    function handleOtherOpen(e) {
      if (e.detail !== instanceId && isOpen.value) {
        close();
      }
    }

    function handleKeydown(e) {
      if (e.key === 'Escape' && isOpen.value) {
        close();
      }
    }

    onMounted(() => {
      window.addEventListener('click', handleClickOutside);
      window.addEventListener('header-morph:open', handleOtherOpen);
      window.addEventListener('keydown', handleKeydown);
    });

    onUnmounted(() => {
      if (closeTimer) clearTimeout(closeTimer);
      if (bodyResizeObserver) bodyResizeObserver.disconnect();
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('header-morph:open', handleOtherOpen);
      window.removeEventListener('keydown', handleKeydown);
    });

    return {
      isOpen,
      isClosing,
      rootRef,
      sizerRef,
      triggerBtnRef,
      bodyRef,
      wrapStyle,
      cardStyle,
      toggle,
      close
    };
  },
  template: `
    <div
      ref="rootRef"
      :style="wrapStyle"
      class="header-morph-wrap relative inline-block h-10 shrink-0"
      :class="(isOpen || isClosing) ? 'z-50' : 'z-10'">

      <!-- Sizer invisible en flujo con el mismo layout que el botón para reservar el ancho exacto sin recortar texto -->
      <div
        ref="sizerRef"
        aria-hidden="true"
        class="invisible pointer-events-none inline-flex items-center justify-between gap-2 text-xs whitespace-nowrap select-none border border-transparent"
        :class="triggerClass">
        <slot name="trigger" :isOpen="false"></slot>
      </div>

      <!-- Única superficie que se expande y empuja lateralmente a sus vecinos mientras despliega sus opciones -->
      <div
        :style="cardStyle"
        class="header-morph-card absolute top-0"
        :class="[
          align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left',
          (isOpen || isClosing) ? openClass : closedClass
        ]">
        <button
          ref="triggerBtnRef"
          type="button"
          @click="toggle"
          :aria-expanded="isOpen"
          :aria-label="ariaLabel"
          class="header-morph-trigger w-full flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer whitespace-nowrap"
          :class="[
            triggerClass,
            isOpen ? 'bg-charcoal-50/70' : ''
          ]">
          <slot name="trigger" :isOpen="isOpen"></slot>
        </button>

        <Transition name="morph-body">
          <div
            v-if="isOpen"
            ref="bodyRef"
            class="border-t border-charcoal-100"
            :class="bodyClass">
            <slot :close="close"></slot>
          </div>
        </Transition>
      </div>
    </div>
  `
};
