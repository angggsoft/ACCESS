// Component: GooeyTooltip
// Smart liquid/gooey tooltip with hover-intent delay, group warmup, pointer-click suppression,
// multi-placement viewport clamping, and automatic parent surface color adaptation.

import { ref, computed, watch, nextTick, onUnmounted } from 'vue';

let nextTooltipId = 0;

// Shared per-group hover-intent state so scanning neighboring items feels fluid
// while initial/incidental pass-throughs never flash tooltips.
const tooltipGroups = new Map();

function getGroupState(groupName) {
  const key = groupName || 'default';
  if (!tooltipGroups.has(key)) {
    tooltipGroups.set(key, { activeInstanceId: null, lastClosedAt: 0 });
  }
  return tooltipGroups.get(key);
}

function resolveParentBgColor(el) {
  let curr = el ? el.parentElement : null;
  while (curr) {
    const bg = window.getComputedStyle(curr).backgroundColor;
    if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
      const m = bg.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
      if (!m || m[4] === undefined || parseFloat(m[4]) > 0.1) {
        return bg;
      }
    }
    curr = curr.parentElement;
  }
  return '#FFFFFF';
}

function isColorDark(colorStr) {
  if (!colorStr) return false;
  const m = colorStr.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) {
    const luminance = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
    return luminance < 140;
  }
  if (colorStr.startsWith('#')) {
    const hex = colorStr.slice(1);
    const full = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
    if (full.length === 6) {
      const r = parseInt(full.slice(0, 2), 16);
      const g = parseInt(full.slice(2, 4), 16);
      const b = parseInt(full.slice(4, 6), 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) < 140;
    }
  }
  return false;
}

export default {
  name: 'GooeyTooltip',
  props: {
    title: { type: String, default: '' },
    description: { type: String, default: '' },
    icon: { type: String, default: '' },
    active: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    placement: {
      type: String,
      default: 'right',
      validator: (v) => ['right', 'left', 'top', 'bottom'].includes(v)
    },
    offset: { type: Number, default: 14 },
    delay: { type: Number, default: 480 },
    warmDelay: { type: Number, default: 140 },
    warmWindow: { type: Number, default: 340 },
    hideOnClick: { type: Boolean, default: true },
    whenTruncated: { type: Boolean, default: false },
    block: { type: Boolean, default: false },
    group: { type: String, default: 'default' },
    color: { type: String, default: '' }
  },
  setup(props, { slots }) {
    const instanceId = ++nextTooltipId;
    const filterId = `gooey-tooltip-filter-${instanceId}`;

    const triggerRef = ref(null);
    const stageRef = ref(null);
    const isRendered = ref(false);
    const isOpen = ref(false);
    const isClosing = ref(false);

    const coords = ref({ top: 0, left: 0 });
    const arrowPos = ref({ x: null, y: null });
    const resolvedBgColor = ref('#FFFFFF');
    const isDarkSurface = ref(false);

    let showTimer = null;
    let closeTimer = null;
    let openRaf1 = null;
    let openRaf2 = null;
    let suppressUntil = 0;

    function clearShowTimer() {
      if (showTimer) {
        clearTimeout(showTimer);
        showTimer = null;
      }
    }

    function clearCloseTimer() {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
    }

    function clearRafs() {
      if (typeof cancelAnimationFrame === 'function') {
        if (openRaf1) {
          cancelAnimationFrame(openRaf1);
          openRaf1 = null;
        }
        if (openRaf2) {
          cancelAnimationFrame(openRaf2);
          openRaf2 = null;
        }
      }
    }

    function clearAllTimers() {
      clearShowTimer();
      clearCloseTimer();
      clearRafs();
    }

    function hasContent() {
      return Boolean(props.title || props.description || slots.content);
    }

    function isTriggerTruncated() {
      const root = triggerRef.value;
      if (!root) return false;
      const targets = root.querySelectorAll('.truncate, [data-tooltip-truncate]');
      const candidates = targets.length ? Array.from(targets) : [root];
      return candidates.some((node) => node.scrollWidth > node.clientWidth + 1);
    }

    function isAnyModalBlocking() {
      const modal = document.querySelector('[role="dialog"], [aria-modal="true"], .modal-backdrop-anim');
      if (!modal || !triggerRef.value) return false;
      return !modal.contains(triggerRef.value);
    }

    function isExpandedTrigger() {
      const root = triggerRef.value;
      if (!root) return false;
      if (root.getAttribute('aria-expanded') === 'true') return true;
      return Boolean(root.querySelector('[aria-expanded="true"]'));
    }

    function shouldSuppress() {
      if (props.disabled || !hasContent()) return true;
      if (Date.now() < suppressUntil) return true;
      if (isExpandedTrigger()) return true;
      if (isAnyModalBlocking()) return true;
      if (props.whenTruncated && !isTriggerTruncated()) return true;
      return false;
    }

    function updatePosition() {
      const el = triggerRef.value;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const stageEl = stageRef.value;
      const cardW = stageEl ? stageEl.offsetWidth : 220;
      const cardH = stageEl ? stageEl.offsetHeight : 56;
      const margin = 12;

      if (props.placement === 'bottom' || props.placement === 'top') {
        const centerX = rect.left + rect.width / 2;
        const clampedLeft = Math.max(
          margin,
          Math.min(window.innerWidth - cardW - margin, centerX - cardW / 2)
        );
        const arrowX = Math.max(22, Math.min(cardW - 22, centerX - clampedLeft));

        const top = props.placement === 'bottom'
          ? Math.min(window.innerHeight - cardH - margin, rect.bottom + props.offset)
          : Math.max(margin + cardH, rect.top - props.offset);

        coords.value = {
          top: Math.round(top),
          left: Math.round(clampedLeft)
        };
        arrowPos.value = { x: Math.round(arrowX) + 'px', y: null };
        return;
      }

      // 'right' or 'left'
      const centerY = rect.top + rect.height / 2;
      const clampedTop = Math.max(
        margin + cardH / 2,
        Math.min(window.innerHeight - margin - cardH / 2, centerY)
      );
      const cardTopEdge = clampedTop - cardH / 2;
      const arrowY = Math.max(18, Math.min(cardH - 18, centerY - cardTopEdge));

      const left = props.placement === 'right'
        ? Math.min(window.innerWidth - cardW - margin, rect.right + props.offset)
        : Math.max(margin + cardW, rect.left - props.offset);

      coords.value = {
        top: Math.round(clampedTop),
        left: Math.round(left)
      };
      arrowPos.value = { x: null, y: Math.round(arrowY) + 'px' };
    }

    function handleViewportChange() {
      if (!isRendered.value) return;
      if (shouldSuppress()) {
        forceHide();
        return;
      }
      updatePosition();
    }

    function handleGlobalKeydown(e) {
      if (e.key === 'Escape') {
        suppressUntil = Date.now() + 300;
        forceHide();
      }
    }

    function handleWindowBlur() {
      forceHide();
    }

    function attachGlobalListeners() {
      window.addEventListener('resize', handleViewportChange);
      window.addEventListener('scroll', handleViewportChange, true);
      window.addEventListener('keydown', handleGlobalKeydown);
      window.addEventListener('blur', handleWindowBlur);
    }

    function detachGlobalListeners() {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('keydown', handleGlobalKeydown);
      window.removeEventListener('blur', handleWindowBlur);
    }

    function openNow() {
      if (shouldSuppress()) return;
      clearCloseTimer();
      clearRafs();

      const bg = props.color || resolveParentBgColor(triggerRef.value);
      resolvedBgColor.value = bg;
      isDarkSurface.value = isColorDark(bg);
      isClosing.value = false;

      const groupState = getGroupState(props.group);
      groupState.activeInstanceId = instanceId;

      if (isRendered.value && isOpen.value) {
        updatePosition();
        return;
      }

      isOpen.value = false;
      isRendered.value = true;
      updatePosition();
      attachGlobalListeners();

      nextTick(() => {
        if (shouldSuppress() || !isRendered.value) {
          forceHide();
          return;
        }
        updatePosition();

        if (typeof requestAnimationFrame === 'function') {
          openRaf1 = requestAnimationFrame(() => {
            openRaf1 = null;
            openRaf2 = requestAnimationFrame(() => {
              openRaf2 = null;
              if (!shouldSuppress() && isRendered.value) {
                updatePosition();
                isOpen.value = true;
              } else {
                forceHide();
              }
            });
          });
        } else {
          isOpen.value = true;
        }
      });
    }

    function scheduleShow(delayMs) {
      clearShowTimer();
      if (shouldSuppress()) return;

      if (delayMs <= 0) {
        openNow();
        return;
      }
      showTimer = setTimeout(() => {
        showTimer = null;
        openNow();
      }, delayMs);
    }

    function onPointerEnter(e) {
      if (e && e.buttons > 0) return;
      if (shouldSuppress()) return;

      const groupState = getGroupState(props.group);
      const isWarm =
        (groupState.activeInstanceId !== null && groupState.activeInstanceId !== instanceId) ||
        (Date.now() - groupState.lastClosedAt) <= props.warmWindow;

      scheduleShow(isWarm ? props.warmDelay : props.delay);
    }

    function onPointerLeave() {
      clearShowTimer();
      hide();
    }

    function onFocusIn(e) {
      const target = e && e.target;
      const isKeyboardFocus = Boolean(target && typeof target.matches === 'function' && target.matches(':focus-visible'));
      if (!isKeyboardFocus) return;
      if (shouldSuppress()) return;
      scheduleShow(Math.min(props.delay, 180));
    }

    function onFocusOut() {
      clearShowTimer();
      hide();
    }

    function onPointerDown() {
      if (!props.hideOnClick) return;
      suppressUntil = Date.now() + 750;
      const groupState = getGroupState(props.group);
      if (groupState.activeInstanceId === instanceId) {
        groupState.activeInstanceId = null;
      }
      groupState.lastClosedAt = 0;
      forceHide();
    }

    function hide() {
      clearShowTimer();
      clearRafs();
      if (!isRendered.value) return;

      const groupState = getGroupState(props.group);
      if (groupState.activeInstanceId === instanceId) {
        groupState.activeInstanceId = null;
        groupState.lastClosedAt = Date.now();
      }

      isOpen.value = false;
      isClosing.value = true;
      clearCloseTimer();
      closeTimer = setTimeout(() => {
        isRendered.value = false;
        isClosing.value = false;
        closeTimer = null;
        detachGlobalListeners();
      }, 190);
    }

    function forceHide() {
      clearAllTimers();
      const groupState = getGroupState(props.group);
      if (groupState.activeInstanceId === instanceId) {
        groupState.activeInstanceId = null;
        groupState.lastClosedAt = Date.now();
      }
      isOpen.value = false;
      isClosing.value = false;
      isRendered.value = false;
      detachGlobalListeners();
    }

    watch(() => props.disabled, (disabled) => {
      if (disabled) {
        forceHide();
      }
    });

    onUnmounted(() => {
      forceHide();
    });

    const containerStyle = computed(() => {
      const base = {
        top: coords.value.top + 'px',
        left: coords.value.left + 'px',
        '--gooey-bg': resolvedBgColor.value
      };
      if (arrowPos.value.x) base['--gooey-arrow-x'] = arrowPos.value.x;
      if (arrowPos.value.y) base['--gooey-arrow-y'] = arrowPos.value.y;

      if (props.placement === 'right') {
        base.transform = 'translateY(-50%)';
      } else if (props.placement === 'left') {
        base.transform = 'translate(-100%, -50%)';
      } else if (props.placement === 'top') {
        base.transform = 'translateY(-100%)';
      }
      return base;
    });

    return {
      triggerRef,
      stageRef,
      isRendered,
      isOpen,
      isClosing,
      resolvedBgColor,
      isDarkSurface,
      filterId,
      containerStyle,
      onPointerEnter,
      onPointerLeave,
      onFocusIn,
      onFocusOut,
      onPointerDown
    };
  },
  template: `
    <div
      ref="triggerRef"
      :class="block ? 'w-full' : 'inline-flex shrink-0'"
      @mouseenter="onPointerEnter"
      @mouseleave="onPointerLeave"
      @focusin="onFocusIn"
      @focusout="onFocusOut"
      @pointerdown="onPointerDown">
      <slot />

      <Teleport to="body">
        <div
          v-if="isRendered"
          class="fixed z-[90] pointer-events-none select-none"
          :style="containerStyle"
          role="tooltip">

          <!-- Inline SVG Gooey Metaball Filter (kept out of display:none so Chromium/Firefox apply it reliably) -->
          <svg
            aria-hidden="true"
            width="0"
            height="0"
            class="fixed pointer-events-none opacity-0 overflow-hidden">
            <defs>
              <filter
                :id="filterId"
                x="-30%"
                y="-40%"
                width="160%"
                height="180%"
                color-interpolation-filters="sRGB">
                <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur" />
                <feColorMatrix
                  in="blur"
                  mode="matrix"
                  values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"
                  result="goo"
                />
                <feComposite in="SourceGraphic" in2="goo" operator="atop" />
              </filter>
            </defs>
          </svg>

          <div
            ref="stageRef"
            class="gooey-tooltip-stage relative"
            :class="[
              'placement-' + placement,
              {
                'is-open': isOpen,
                'is-closing': isClosing
              }
            ]">

            <!-- Shadow wrapper isolated from crisp text & SVG threshold -->
            <div class="gooey-tooltip-shadow-wrap" :class="{ 'is-dark': isDarkSurface }">
              <div
                class="gooey-tooltip-bg"
                :style="{ filter: 'url(#' + filterId + ')' }">
                <span class="gooey-tooltip-drop"></span>
                <span class="gooey-tooltip-neck"></span>
                <div class="gooey-tooltip-body"></div>
              </div>
            </div>

            <!-- Crisp, unfiltered foreground content -->
            <div class="gooey-tooltip-content relative z-10 px-3.5 py-2.5 min-w-[196px] max-w-[260px]">
              <div class="flex items-center gap-2">
                <i
                  v-if="icon"
                  :class="[
                    'ph',
                    icon,
                    'text-sm shrink-0',
                    isDarkSurface ? 'text-charcoal-300' : (active ? 'text-charcoal-900' : 'text-charcoal-600')
                  ]"></i>
                <span
                  class="text-xs font-bold tracking-tight leading-tight"
                  :class="isDarkSurface ? 'text-white' : 'text-charcoal-900'">
                  {{ title }}
                </span>
                <span
                  v-if="active"
                  class="ml-auto w-1.5 h-1.5 rounded-full shrink-0"
                  :class="isDarkSurface ? 'bg-emerald-400' : 'bg-emerald-500'">
                </span>
              </div>
              <p
                v-if="description"
                class="text-[11px] leading-snug mt-1 font-normal"
                :class="isDarkSurface ? 'text-charcoal-300' : 'text-charcoal-500'">
                {{ description }}
              </p>
              <slot name="content" />
            </div>

          </div>
        </div>
      </Teleport>
    </div>
  `
};
