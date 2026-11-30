// Component: AppSidebar (Wrapper)
// Delega en AppSidebarDesktop (>= 1180px) o AppDrawerMobile (< 1180px) según useViewport()

import { useViewport } from '../composables/useViewport.js';
import AppSidebarDesktop from './shell/AppSidebarDesktop.js';
import AppDrawerMobile from './shell/AppDrawerMobile.js';

export { MODULES_NAV, ADMIN_MODULES_NAV } from './shell/navModules.js';

export default {
  name: 'AppSidebar',
  components: {
    AppSidebarDesktop,
    AppDrawerMobile
  },
  props: {
    activeModule: { type: String, default: 'inicio' },
    isCollapsed: { type: Boolean, default: false },
    isMobileDrawerOpen: { type: Boolean, default: false },
    isAdminSaas: { type: Boolean, default: false },
    companyName: { type: String, default: 'Mi Empresa' },
    branchName: { type: String, default: 'Sucursal Principal' },
    branchSubtitle: { type: String, default: 'One-Way Push' }
  },
  emits: ['select-module', 'quick-action', 'close-drawer'],
  setup() {
    const { isCompact } = useViewport();
    return { isCompact };
  },
  template: `
    <AppDrawerMobile
      v-if="isCompact"
      :is-open="isMobileDrawerOpen"
      :active-module="activeModule"
      :is-admin-saas="isAdminSaas"
      :company-name="companyName"
      :branch-name="branchName"
      @close="$emit('close-drawer')"
      @select-module="$emit('select-module', $event)"
      @quick-action="$emit('quick-action', $event)"
    />
    <AppSidebarDesktop
      v-else
      :active-module="activeModule"
      :is-collapsed="isCollapsed"
      :is-admin-saas="isAdminSaas"
      :company-name="companyName"
      :branch-name="branchName"
      :branch-subtitle="branchSubtitle"
      @select-module="$emit('select-module', $event)"
      @quick-action="$emit('quick-action', $event)"
    />
  `
};
