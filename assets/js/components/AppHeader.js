// Component: AppHeader (Wrapper)
// Delega en AppHeaderDesktop (>= 1180px) o AppHeaderMobile (< 1180px) según useViewport()

import { useViewport } from '../composables/useViewport.js';
import AppHeaderDesktop from './shell/AppHeaderDesktop.js';
import AppHeaderMobile from './shell/AppHeaderMobile.js';

export default {
  name: 'AppHeader',
  components: {
    AppHeaderDesktop,
    AppHeaderMobile
  },
  props: {
    title: { type: String, default: 'Inicio' },
    activeModule: { type: String, default: 'inicio' },
    moduleIcon: { type: String, default: 'ph-house' },
    user: {
      type: Object,
      default: () => ({
        name: 'Operador RH',
        role: 'Director de RH y Operaciones',
        role_type: 'CLIENTE_RH',
        avatar: 'RH'
      })
    },
    companyName: { type: String, default: '' },
    branchName: { type: String, default: '' },
    companies: { type: Array, default: () => [] },
    selectedCompanyId: { type: [Number, String, null], default: null },
    period: { type: String, default: '14d' },
    liveCount: { type: Number, default: 0 },
    branches: { type: Array, default: () => [] },
    selectedBranchId: { type: [Number, String, null], default: null },
    activity: { type: Object, default: null },
    isSyncing: { type: Boolean, default: false },
    branchIp: { type: String, default: '' },
    isSidebarCollapsed: { type: Boolean, default: false }
  },
  emits: ['toggle-sidebar', 'open-config', 'open-companies', 'select-company', 'navigate', 'select-branch', 'quick-action', 'update:period'],
  setup() {
    const { isCompact } = useViewport();
    return { isCompact };
  },
  template: `
    <component
      :is="isCompact ? 'AppHeaderMobile' : 'AppHeaderDesktop'"
      :title="title"
      :active-module="activeModule"
      :module-icon="moduleIcon"
      :user="user"
      :company-name="companyName"
      :branch-name="branchName"
      :companies="companies"
      :selected-company-id="selectedCompanyId"
      :period="period"
      :live-count="liveCount"
      :branches="branches"
      :selected-branch-id="selectedBranchId"
      :activity="activity"
      :is-syncing="isSyncing"
      :branch-ip="branchIp"
      :is-sidebar-collapsed="isSidebarCollapsed"
      @toggle-sidebar="$emit('toggle-sidebar')"
      @open-config="$emit('open-config', $event)"
      @open-companies="$emit('open-companies', $event)"
      @select-company="$emit('select-company', $event)"
      @navigate="$emit('navigate', $event)"
      @select-branch="$emit('select-branch', $event)"
      @quick-action="$emit('quick-action', $event)"
      @update:period="$emit('update:period', $event)"
    />
  `
};
