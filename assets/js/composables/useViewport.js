// Composable: useViewport
// Singleton reactivo basado en window.matchMedia para breakpoints consistentes:
// - Mobile:  < 768px
// - Tablet:  768px .. 1179px
// - Desktop: >= 1180px
// - Compact: < 1180px (Mobile + Tablet)

import { ref, computed } from 'vue';

const MOBILE_MAX = 767;
const DESKTOP_MIN = 1180;

const width = ref(typeof window !== 'undefined' ? window.innerWidth : 1440);
const isMobile = computed(() => width.value <= MOBILE_MAX);
const isTablet = computed(() => width.value > MOBILE_MAX && width.value < DESKTOP_MIN);
const isDesktop = computed(() => width.value >= DESKTOP_MIN);
const isCompact = computed(() => width.value < DESKTOP_MIN);

let initialized = false;

function syncWidth() {
  if (typeof window === 'undefined') return;
  width.value = window.innerWidth;
}

function initViewportListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  syncWidth();

  window.addEventListener('resize', syncWidth, { passive: true });

  if (typeof window.matchMedia === 'function') {
    const mqMobile = window.matchMedia(`(max-width: ${MOBILE_MAX}px)`);
    const mqDesktop = window.matchMedia(`(min-width: ${DESKTOP_MIN}px)`);
    const onMatchChange = () => syncWidth();

    if (typeof mqMobile.addEventListener === 'function') {
      mqMobile.addEventListener('change', onMatchChange);
      mqDesktop.addEventListener('change', onMatchChange);
    } else if (typeof mqMobile.addListener === 'function') {
      mqMobile.addListener(onMatchChange);
      mqDesktop.addListener(onMatchChange);
    }
  }
}

export function useViewport() {
  initViewportListeners();
  return {
    width,
    isMobile,
    isTablet,
    isDesktop,
    isCompact
  };
}
