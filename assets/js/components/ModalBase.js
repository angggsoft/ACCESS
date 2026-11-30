// Component: ModalBase
// Shared modal shell: backdrop, header, content area, footer button tray
// Mobile (< 768px): bottom/full sheet; Compact (< 1180px): always allows vertical scroll even if noScroll=true

import { computed } from 'vue';
import { useViewport } from '../composables/useViewport.js';

export const morphCollapseHooks = {
  onBeforeEnter(el) {
    if (el._morphTimer) {
      clearTimeout(el._morphTimer);
      el._morphTimer = null;
    }
    el.style.transition = '';
    el.style.height = '0px';
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px) scale(0.97)';
    el.style.filter = 'blur(2px)';
    el.style.overflow = 'hidden';
  },
  onEnter(el, done) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      done();
      return;
    }
    void el.offsetHeight;
    const targetH = el.scrollHeight;
    el.style.transition = [
      'height 400ms cubic-bezier(0.32, 1.2, 0.64, 1)',
      'opacity 220ms cubic-bezier(0.16, 1, 0.3, 1) 60ms',
      'transform 340ms cubic-bezier(0.32, 1.25, 0.64, 1) 40ms',
      'filter 220ms ease 50ms'
    ].join(', ');
    el.style.height = `${targetH}px`;
    el.style.opacity = '1';
    el.style.transform = 'translateY(0) scale(1)';
    el.style.filter = 'blur(0px)';
    el._morphTimer = setTimeout(() => {
      el._morphTimer = null;
      done();
    }, 420);
  },
  onAfterEnter(el) {
    if (el._morphTimer) {
      clearTimeout(el._morphTimer);
      el._morphTimer = null;
    }
    el.style.height = '';
    el.style.opacity = '';
    el.style.transform = '';
    el.style.filter = '';
    el.style.overflow = '';
    el.style.transition = '';
  },
  onEnterCancelled(el) {
    if (el._morphTimer) {
      clearTimeout(el._morphTimer);
      el._morphTimer = null;
    }
  },
  onBeforeLeave(el) {
    if (el._morphTimer) {
      clearTimeout(el._morphTimer);
      el._morphTimer = null;
    }
    const currH = Math.ceil(el.getBoundingClientRect().height) || el.scrollHeight;
    el.style.transition = '';
    el.style.height = `${currH}px`;
    el.style.overflow = 'hidden';
  },
  onLeave(el, done) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      done();
      return;
    }
    void el.offsetHeight;
    el.style.transition = [
      'height 340ms cubic-bezier(0.32, 1.12, 0.64, 1)',
      'opacity 120ms cubic-bezier(0.4, 0, 1, 1)',
      'transform 160ms cubic-bezier(0.4, 0, 1, 1)',
      'filter 120ms ease'
    ].join(', ');
    el.style.height = '0px';
    el.style.opacity = '0';
    el.style.transform = 'translateY(-4px) scale(0.97)';
    el.style.filter = 'blur(2px)';
    el._morphTimer = setTimeout(() => {
      el._morphTimer = null;
      done();
    }, 360);
  },
  onAfterLeave(el) {
    if (el._morphTimer) {
      clearTimeout(el._morphTimer);
      el._morphTimer = null;
    }
    el.style.height = '';
    el.style.opacity = '';
    el.style.transform = '';
    el.style.filter = '';
    el.style.overflow = '';
    el.style.transition = '';
  },
  onLeaveCancelled(el) {
    if (el._morphTimer) {
      clearTimeout(el._morphTimer);
      el._morphTimer = null;
    }
  }
};

export default {
  name: 'ModalBase',
  props: {
    title: { type: String, required: true },
    subtitle: { type: String, default: '' },
    confirmLabel: { type: String, default: 'Guardar' },
    cancelLabel: { type: String, default: 'Cancelar' },
    confirmDisabled: { type: Boolean, default: false },
    hideConfirm: { type: Boolean, default: false },
    hideHeader: { type: Boolean, default: false },
    hideFooter: { type: Boolean, default: false },
    size: { type: String, default: 'md' },
    noScroll: { type: Boolean, default: false }
  },
  emits: ['close', 'confirm'],
  setup(props) {
    const { isCompact } = useViewport();
    const effectiveNoScroll = computed(() => props.noScroll && !isCompact.value);
    const sizeMap = {
      sm: 'max-w-md',
      md: 'max-w-2xl',
      lg: 'max-w-3xl',
      xl: 'max-w-4xl',
      wide: 'max-w-7xl'
    };
    return { sizeMap, effectiveNoScroll };
  },
  template: `
    <div
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-transparent modal-backdrop-anim"
      :class="size === 'wide' ? 'p-0 sm:p-5 lg:p-8' : 'p-0 sm:p-6 md:p-10 lg:p-12'"
      @click.self="$emit('close')">

      <div
        class="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-charcoal-200/90 w-full flex flex-col modal-card-anim transition-all duration-200"
        :class="[
          sizeMap[size] || 'max-w-2xl',
          effectiveNoScroll ? 'overflow-visible' : 'overflow-hidden',
          effectiveNoScroll ? '' : (size === 'wide' ? 'max-h-[92dvh] sm:max-h-[calc(100dvh-3rem)] lg:max-h-[calc(100vh-5rem)]' : 'max-h-[92dvh] sm:max-h-[calc(100dvh-5rem)] lg:max-h-[calc(100vh-6rem)]')
        ]">

        <div
          v-if="!hideHeader"
          class="border-b border-charcoal-100 flex items-start justify-between gap-3 sm:gap-6 shrink-0"
          :class="effectiveNoScroll
            ? 'px-4 py-4 sm:px-7 sm:py-4 lg:px-8 lg:py-4'
            : (size === 'wide' ? 'px-4 py-4 sm:px-8 sm:py-6 lg:px-10 lg:py-7' : 'px-4 py-4 sm:px-8 sm:py-6 lg:px-10 lg:py-7')">
          <div class="min-w-0">
            <h3 class="text-lg sm:text-xl font-bold text-charcoal-900 tracking-tight">{{ title }}</h3>
            <p v-if="subtitle" class="text-xs text-charcoal-500 mt-1 leading-relaxed">{{ subtitle }}</p>
          </div>
          <button
            type="button"
            @click="$emit('close')"
            aria-label="Cerrar diálogo"
            class="min-w-[44px] min-h-[44px] w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-charcoal-400 hover:text-charcoal-700 hover:bg-charcoal-100 transition-colors cursor-pointer text-xl shrink-0">
            <i class="ph ph-x"></i>
          </button>
        </div>

        <div
          class="flex-1 min-h-0"
          :class="[
            effectiveNoScroll ? 'overflow-visible px-4 py-4 sm:px-7 sm:py-4 lg:px-8 lg:py-4 space-y-4' : 'overflow-y-auto',
            !effectiveNoScroll && (size === 'wide' ? 'px-4 py-5 sm:px-8 sm:py-6 lg:px-10 lg:py-7 space-y-5' : 'px-4 py-5 sm:px-8 sm:py-6 lg:px-10 lg:py-8 space-y-6')
          ]">
          <slot></slot>
        </div>

        <div
          v-if="!hideFooter"
          class="border-t border-charcoal-100 bg-white rounded-b-none sm:rounded-b-3xl shrink-0 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5 lg:pb-6"
          :class="effectiveNoScroll
            ? 'px-4 py-4 sm:px-7 sm:py-4 lg:px-8 lg:py-4 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3'
            : (size === 'wide'
              ? 'px-4 py-4 sm:px-8 sm:py-5 lg:px-10 lg:py-6 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3'
              : 'px-4 py-4 sm:px-8 sm:py-5 lg:px-10 lg:py-6 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3')">
          <div>
            <slot name="footer-left"></slot>
          </div>
          <div class="flex items-center justify-end gap-2.5 sm:gap-3 flex-wrap">
            <button
              type="button"
              @click="$emit('close')"
              class="min-h-[44px] sm:min-h-0 flex-1 sm:flex-none px-6 py-2.5 rounded-full border border-charcoal-300 text-charcoal-700 hover:bg-charcoal-50 text-sm font-semibold transition-all cursor-pointer">
              {{ cancelLabel }}
            </button>
            <button
              v-if="!hideConfirm"
              type="button"
              :disabled="confirmDisabled"
              @click="$emit('confirm')"
              class="min-h-[44px] sm:min-h-0 flex-1 sm:flex-none px-7 py-2.5 rounded-full bg-[#18181B] hover:bg-black text-white text-sm font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50">
              {{ confirmLabel }}
            </button>
          </div>
        </div>

      </div>
    </div>
  `
};
