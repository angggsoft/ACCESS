// Component: ViewOrgChart
// Vista completa de módulo para el Organigrama Jerárquico por Empresa (Árbol con empleados desplegados en ramas + Lista + Editor de Jerarquía)

import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useViewport } from '../composables/useViewport.js';

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function slugifyFilename(str) {
  return String(str || 'organigrama')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'organigrama';
}

function buildOrgSvgFromDom(rootEl, currentZoom = 1) {
  if (!rootEl) return null;
  const scale = Math.max(0.1, Number(currentZoom) || 1);
  const cards = Array.from(rootEl.querySelectorAll('[data-org-card]'));
  if (!cards.length) return null;

  const colStacks = Array.from(rootEl.querySelectorAll('[data-org-col-stack]'));
  const allMeasureEls = [...cards, ...colStacks];
  const rawRects = new Map();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of allMeasureEls) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    rawRects.set(el, r);
    if (r.left < minX) minX = r.left;
    if (r.top < minY) minY = r.top;
    if (r.right > maxX) maxX = r.right;
    if (r.bottom > maxY) maxY = r.bottom;
  }

  if (!Number.isFinite(minX)) return null;

  const pad = 36;
  const toBox = (el) => {
    const r = rawRects.get(el);
    if (!r) return null;
    const w = r.width / scale;
    let h = r.height / scale;
    if (el.dataset && el.dataset.orgCard === 'area') {
      const hasBoss = el.dataset.orgHasBoss === '1';
      const hasRole = Boolean(el.dataset.orgRole);
      const hasCode = Boolean(el.dataset.orgCode);
      let compactH = 58;
      if (hasBoss) {
        compactH = 56 + (hasRole ? 16 : 0) + (hasCode ? 15 : 0);
      }
      h = Math.min(h, compactH);
    }
    return {
      x: (r.left - minX) / scale + pad,
      y: (r.top - minY) / scale + pad,
      w,
      h
    };
  };

  const svgW = Math.ceil((maxX - minX) / scale + pad * 2);
  const svgH = Math.ceil((maxY - minY) / scale + pad * 2);

  const connectorPaths = [];
  const liCandidates = [];
  if (rootEl.tagName === 'LI') {
    liCandidates.push(rootEl);
  }
  liCandidates.push(...Array.from(rootEl.querySelectorAll('li')));

  for (const li of liCandidates) {
    const parentCard = li.querySelector(':scope > [data-org-card]');
    const childUl = li.querySelector(':scope > ul');
    if (!parentCard || !childUl) continue;
    const parentBox = toBox(parentCard);
    if (!parentBox) continue;

    const childLis = Array.from(childUl.querySelectorAll(':scope > li'));
    const childBoxes = [];
    for (const cli of childLis) {
      const anchor = cli.querySelector(':scope > [data-org-card], :scope > [data-org-col-stack]');
      const box = anchor ? toBox(anchor) : null;
      if (box) childBoxes.push(box);
    }
    if (!childBoxes.length) continue;

    const px = parentBox.x + parentBox.w / 2;
    const py = parentBox.y + parentBox.h;
    const minChildTop = Math.min(...childBoxes.map(b => b.y));
    const midY = py + Math.max(10, (minChildTop - py) / 2);

    if (childBoxes.length === 1) {
      const cb = childBoxes[0];
      const cx = cb.x + cb.w / 2;
      if (Math.abs(px - cx) < 1.5) {
        connectorPaths.push(`M ${px.toFixed(1)} ${py.toFixed(1)} L ${cx.toFixed(1)} ${cb.y.toFixed(1)}`);
      } else {
        connectorPaths.push(
          `M ${px.toFixed(1)} ${py.toFixed(1)} L ${px.toFixed(1)} ${midY.toFixed(1)} L ${cx.toFixed(1)} ${midY.toFixed(1)} L ${cx.toFixed(1)} ${cb.y.toFixed(1)}`
        );
      }
    } else {
      const centers = childBoxes.map(b => b.x + b.w / 2);
      const firstX = Math.min(...centers);
      const lastX = Math.max(...centers);
      const rCorner = Math.min(8, Math.max(2, (minChildTop - py) / 4));
      connectorPaths.push(`M ${px.toFixed(1)} ${py.toFixed(1)} L ${px.toFixed(1)} ${midY.toFixed(1)}`);
      connectorPaths.push(
        `M ${(firstX + rCorner).toFixed(1)} ${midY.toFixed(1)} L ${(lastX - rCorner).toFixed(1)} ${midY.toFixed(1)}`
      );
      for (const cb of childBoxes) {
        const cx = cb.x + cb.w / 2;
        if (Math.abs(cx - firstX) < 1) {
          connectorPaths.push(
            `M ${(cx + rCorner).toFixed(1)} ${midY.toFixed(1)} Q ${cx.toFixed(1)} ${midY.toFixed(1)} ${cx.toFixed(1)} ${(midY + rCorner).toFixed(1)} L ${cx.toFixed(1)} ${cb.y.toFixed(1)}`
          );
        } else if (Math.abs(cx - lastX) < 1) {
          connectorPaths.push(
            `M ${(cx - rCorner).toFixed(1)} ${midY.toFixed(1)} Q ${cx.toFixed(1)} ${midY.toFixed(1)} ${cx.toFixed(1)} ${(midY + rCorner).toFixed(1)} L ${cx.toFixed(1)} ${cb.y.toFixed(1)}`
          );
        } else {
          connectorPaths.push(`M ${cx.toFixed(1)} ${midY.toFixed(1)} L ${cx.toFixed(1)} ${cb.y.toFixed(1)}`);
        }
      }
    }
  }

  // Conectores de bus lateral izquierdo con codos redondeados para cada columna vertical
  for (const stackEl of colStacks) {
    const sb = toBox(stackEl);
    if (!sb) continue;
    const memberEls = Array.from(stackEl.querySelectorAll('[data-org-card="member"]'));
    const memberBoxes = memberEls.map(toBox).filter(Boolean);
    if (!memberBoxes.length) continue;

    const topCenterX = sb.x + sb.w / 2;
    const railX = sb.x;
    const topY = sb.y;
    const lastCenterY = memberBoxes[memberBoxes.length - 1].y + memberBoxes[memberBoxes.length - 1].h / 2;
    const rc = 8;

    // Codo superior desde el centro hacia el riel izquierdo y bajada hasta el último ítem
    connectorPaths.push(
      `M ${topCenterX.toFixed(1)} ${topY.toFixed(1)} L ${(railX + rc).toFixed(1)} ${topY.toFixed(1)} Q ${railX.toFixed(1)} ${topY.toFixed(1)} ${railX.toFixed(1)} ${(topY + rc).toFixed(1)} L ${railX.toFixed(1)} ${(lastCenterY - rc).toFixed(1)}`
    );
    // Ramita horizontal redondeada hacia cada tarjeta de colaborador
    for (const mb of memberBoxes) {
      const cy = mb.y + mb.h / 2;
      connectorPaths.push(
        `M ${railX.toFixed(1)} ${(cy - rc).toFixed(1)} Q ${railX.toFixed(1)} ${cy.toFixed(1)} ${(railX + rc).toFixed(1)} ${cy.toFixed(1)} L ${mb.x.toFixed(1)} ${cy.toFixed(1)}`
      );
    }
  }

  const defsSvg = [
    `<pattern id="org-dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1" fill="#E4E4E7" /></pattern>`,
    `<filter id="card-shadow" x="-12%" y="-12%" width="124%" height="132%">
      <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#18181B" flood-opacity="0.06" />
    </filter>`,
    `<filter id="dark-shadow" x="-12%" y="-12%" width="124%" height="136%">
      <feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#18181B" flood-opacity="0.16" />
    </filter>`
  ];
  const cardsSvg = [];
  let clipIdx = 0;

  for (const el of cards) {
    const b = toBox(el);
    if (!b) continue;
    const type = el.dataset.orgCard;
    const clipId = `org-clip-${++clipIdx}`;
    defsSvg.push(
      `<clipPath id="${clipId}"><rect x="${(b.x + 12).toFixed(1)}" y="${b.y.toFixed(1)}" width="${Math.max(10, b.w - 24).toFixed(1)}" height="${b.h.toFixed(1)}" /></clipPath>`
    );

    if (type === 'company') {
      const title = escapeXml(el.dataset.orgTitle || '');
      const subtitle = escapeXml(el.dataset.orgSubtitle || '');
      const midYCard = b.y + b.h / 2;
      cardsSvg.push(`
        <g filter="url(#dark-shadow)">
          <rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" rx="16" fill="#18181B" />
          <rect x="${(b.x + 18).toFixed(1)}" y="${(midYCard - 6.5).toFixed(1)}" width="12" height="13" rx="2" fill="none" stroke="#FFFFFF" stroke-width="1.5" />
          <path d="M ${(b.x + 21.5).toFixed(1)} ${(midYCard - 2).toFixed(1)} h 5 M ${(b.x + 21.5).toFixed(1)} ${(midYCard + 1.8).toFixed(1)} h 5" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round" />
          <g clip-path="url(#${clipId})">
            <text x="${(b.x + 40).toFixed(1)}" y="${(midYCard - 2).toFixed(1)}" font-family="'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">${title}</text>
            <text x="${(b.x + 40).toFixed(1)}" y="${(midYCard + 13).toFixed(1)}" font-family="'JetBrains Mono', monospace" font-size="10" fill="#D4D4D8">${subtitle}</text>
          </g>
        </g>
      `);
    } else if (type === 'branch') {
      const title = escapeXml((el.dataset.orgTitle || '').toUpperCase());
      const subtitle = escapeXml(el.dataset.orgSubtitle || '');
      const midYCard = b.y + b.h / 2;
      cardsSvg.push(`
        <g filter="url(#card-shadow)">
          <rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" rx="14" fill="#F4F4F5" stroke="#D4D4D8" stroke-width="1.15" />
          <g clip-path="url(#${clipId})">
            <text x="${(b.x + b.w / 2).toFixed(1)}" y="${(midYCard - 2).toFixed(1)}" text-anchor="middle" font-family="'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="11" font-weight="700" letter-spacing="0.7" fill="#18181B">${title}</text>
            ${subtitle ? `<text x="${(b.x + b.w / 2).toFixed(1)}" y="${(midYCard + 12).toFixed(1)}" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-size="9.5" fill="#71717A">${subtitle}</text>` : ''}
          </g>
        </g>
      `);
    } else if (type === 'area') {
      const areaTitle = escapeXml((el.dataset.orgTitle || '').toUpperCase());
      const person = escapeXml(el.dataset.orgPerson || 'Sin jefe asignado');
      const role = escapeXml(el.dataset.orgRole || '');
      const code = escapeXml(el.dataset.orgCode || '');
      const hasBoss = el.dataset.orgHasBoss === '1';

      const lines = [
        { text: areaTitle, dy: 0, size: 9, weight: 700, fill: '#71717A', family: "'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", spacing: '0.7' },
        { text: person, dy: 16, size: 13, weight: 700, fill: hasBoss ? '#18181B' : '#71717A', family: "'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", spacing: '0' }
      ];
      if (role) {
        lines.push({ text: role, dy: 32, size: 11, weight: 400, fill: '#52525B', family: "'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", spacing: '0' });
      }
      if (code) {
        lines.push({ text: code, dy: role ? 47 : 32, size: 9.5, weight: 500, fill: '#71717A', family: "'JetBrains Mono', monospace", spacing: '0' });
      }
      const blockH = lines[lines.length - 1].dy + 2;
      const startY = b.y + (b.h - blockH) / 2 + 5;

      cardsSvg.push(`
        <g filter="url(#card-shadow)">
          <rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" rx="16" fill="#FFFFFF" stroke="#D4D4D8" stroke-width="1.15" />
          <g clip-path="url(#${clipId})">
            ${lines.map(ln => `<text x="${(b.x + 14).toFixed(1)}" y="${(startY + ln.dy).toFixed(1)}" font-family="${ln.family}" font-size="${ln.size}" font-weight="${ln.weight}" letter-spacing="${ln.spacing}" fill="${ln.fill}">${ln.text}</text>`).join('\n            ')}
          </g>
        </g>
      `);
    } else if (type === 'member') {
      const person = escapeXml(el.dataset.orgPerson || '');
      const role = escapeXml(el.dataset.orgRole || '');
      const code = escapeXml(el.dataset.orgCode || '');
      const lines = [
        { text: person, dy: 0, size: 12, weight: 700, fill: '#18181B', family: "'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }
      ];
      if (role) {
        lines.push({ text: role, dy: 15, size: 10.5, weight: 400, fill: '#52525B', family: "'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" });
      }
      if (code) {
        lines.push({ text: code, dy: role ? 30 : 15, size: 9.5, weight: 500, fill: '#71717A', family: "'JetBrains Mono', monospace" });
      }
      const blockH = lines[lines.length - 1].dy + 2;
      const startY = b.y + (b.h - blockH) / 2 + 5;

      cardsSvg.push(`
        <g filter="url(#card-shadow)">
          <rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" rx="14" fill="#FFFFFF" stroke="#E4E4E7" stroke-width="1.15" />
          <g clip-path="url(#${clipId})">
            ${lines.map(ln => `<text x="${(b.x + 12).toFixed(1)}" y="${(startY + ln.dy).toFixed(1)}" font-family="${ln.family}" font-size="${ln.size}" font-weight="${ln.weight}" fill="${ln.fill}">${ln.text}</text>`).join('\n            ')}
          </g>
        </g>
      `);
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const finalH = svgH + 16;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${finalH}" width="${svgW}" height="${finalH}">
  <defs>
    ${defsSvg.join('\n    ')}
  </defs>
  <rect width="100%" height="100%" fill="#F9FAFB" />
  <rect width="100%" height="100%" fill="url(#org-dots)" />
  <g fill="none" stroke="#CBD5E1" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    ${connectorPaths.map(d => `<path d="${d}" />`).join('\n    ')}
  </g>
  <g>
    ${cardsSvg.join('\n')}
  </g>
  <text x="${(svgW - 20).toFixed(1)}" y="${(finalH - 12).toFixed(1)}" text-anchor="end" font-family="'JetBrains Mono', monospace" font-size="9" fill="#A1A1AA">Access · Organigrama · ${todayStr}</text>
</svg>`;
}

function getInitials(name) {
  const parts = String(name || 'AC').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (parts[0] || 'AC').slice(0, 2).toUpperCase();
}

function memberMatchesQuery(member, q) {
  if (!q || !member) return false;
  return (
    String(member.nombre || '').toLowerCase().includes(q) ||
    String(member.puesto || '').toLowerCase().includes(q) ||
    String(member.codigo_empleado || '').toLowerCase().includes(q)
  );
}

function nodeMatchesQuery(node, q) {
  if (!q) return false;
  const fields = [
    node.nombre,
    node.codigo,
    node.sucursal_nombre,
    node.jefe?.nombre,
    node.jefe?.puesto,
    node.jefe?.codigo_empleado,
    ...(node.miembros || []).flatMap(m => [m.nombre, m.puesto, m.codigo_empleado])
  ];
  return fields.some(f => String(f || '').toLowerCase().includes(q));
}

function branchHasMatch(node, q) {
  if (!q) return false;
  if (nodeMatchesQuery(node, q)) return true;
  return (node.children || []).some(ch => branchHasMatch(ch, q));
}

const OrgChartNode = {
  name: 'OrgChartNode',
  props: {
    node: { type: Object, required: true },
    mode: { type: String, default: 'tree' },
    memberLayout: { type: String, default: 'auto' },
    searchQuery: { type: String, default: '' },
    expandSignal: { type: Number, default: 0 },
    collapseSignal: { type: Number, default: 0 },
    showBranchBadge: { type: Boolean, default: false }
  },
  emits: ['edit-hierarchy', 'open-context-menu'],
  setup(props) {
    const membersOpen = ref(false);
    const childrenOpen = ref(true);

    const normalizedQuery = computed(() => String(props.searchQuery || '').trim().toLowerCase());

    const isDirectMatch = computed(() => nodeMatchesQuery(props.node, normalizedQuery.value));
    const hasBranchMatch = computed(() => branchHasMatch(props.node, normalizedQuery.value));

    const filteredMembers = computed(() => {
      const members = props.node.miembros || [];
      const q = normalizedQuery.value;
      if (!q) return members;
      const areaOrBossMatch =
        String(props.node.nombre || '').toLowerCase().includes(q) ||
        String(props.node.codigo || '').toLowerCase().includes(q) ||
        String(props.node.jefe?.nombre || '').toLowerCase().includes(q) ||
        String(props.node.jefe?.puesto || '').toLowerCase().includes(q);
      if (areaOrBossMatch) return members;
      return members.filter(m => memberMatchesQuery(m, q));
    });

    const effectiveMemberCols = computed(() => {
      const count = filteredMembers.value.length;
      if (props.memberLayout === 'row') return 0;
      if (props.memberLayout === '1') return 1;
      if (props.memberLayout === '2') return 2;
      if (props.memberLayout === '3') return 3;
      // Modo automático: <= 4 en fila horizontal, 5..10 en 2 cols, > 10 en 3 cols
      if (count <= 4) return 0;
      if (count <= 10) return 2;
      return 3;
    });

    const memberColumns = computed(() => {
      const cols = effectiveMemberCols.value;
      const list = filteredMembers.value;
      if (cols <= 0 || !list.length) return [];
      const actualCols = Math.min(cols, list.length);
      const perCol = Math.ceil(list.length / actualCols);
      const result = [];
      for (let i = 0; i < actualCols; i++) {
        const chunk = list.slice(i * perCol, (i + 1) * perCol);
        if (chunk.length) result.push(chunk);
      }
      return result;
    });

    const hasTreeBranch = computed(() => {
      const showMembers = membersOpen.value && filteredMembers.value.length > 0;
      const showChildren = childrenOpen.value && (props.node.children || []).length > 0;
      return showMembers || showChildren;
    });

    watch(normalizedQuery, (q) => {
      if (!q) return;
      if (hasBranchMatch.value) {
        childrenOpen.value = true;
      }
      if ((props.node.miembros || []).some(m => memberMatchesQuery(m, q))) {
        membersOpen.value = true;
      }
    });

    watch(() => props.expandSignal, () => {
      if ((props.node.miembros || []).length > 0) membersOpen.value = true;
      childrenOpen.value = true;
    });

    watch(() => props.collapseSignal, () => {
      membersOpen.value = false;
    });

    function isMemberHighlighted(m) {
      return Boolean(normalizedQuery.value && memberMatchesQuery(m, normalizedQuery.value));
    }

    return {
      membersOpen,
      childrenOpen,
      normalizedQuery,
      isDirectMatch,
      filteredMembers,
      effectiveMemberCols,
      memberColumns,
      hasTreeBranch,
      isMemberHighlighted,
      getInitials
    };
  },
  template: `
    <li v-if="mode === 'tree'" :data-org-area-li="node.id">
      <div
        data-org-card="area"
        :data-org-area-id="node.id"
        :data-org-title="node.nombre"
        :data-org-person="node.jefe ? node.jefe.nombre : 'Sin jefe asignado'"
        :data-org-role="node.jefe ? node.jefe.puesto : ''"
        :data-org-code="node.jefe ? ('ID ' + node.jefe.codigo_empleado) : ''"
        :data-org-has-boss="node.jefe ? '1' : '0'"
        @contextmenu.prevent.stop="$emit('open-context-menu', { event: $event, node })"
        class="w-[228px] bg-white rounded-2xl border p-3.5 transition-all text-left flex flex-col"
        :class="isDirectMatch
          ? 'border-charcoal-900 ring-2 ring-charcoal-900/15 shadow-md'
          : 'border-charcoal-200 shadow-2xs hover:border-charcoal-300'">

        <!-- Fila superior: Área + acción de jerarquía -->
        <div class="flex items-center justify-between gap-2">
          <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 truncate" :title="node.nombre">
            {{ node.nombre }}
          </span>
          <button
            type="button"
            @click.stop="$emit('edit-hierarchy', node)"
            title="Configurar jefe y dependencia"
            aria-label="Configurar jerarquía del área"
            class="w-6 h-6 -mr-1 rounded-full flex items-center justify-center text-charcoal-400 hover:text-charcoal-900 hover:bg-charcoal-100 transition-colors cursor-pointer shrink-0">
            <i class="ph ph-sliders-horizontal text-xs"></i>
          </button>
        </div>

        <!-- Bloque principal: Jefe de Área -->
        <div v-if="node.jefe" class="mt-1">
          <p class="text-[13px] font-bold text-charcoal-900 truncate leading-snug" :title="node.jefe.nombre">{{ node.jefe.nombre }}</p>
          <p class="text-[11px] text-charcoal-500 truncate mt-0.5" :title="node.jefe.puesto">{{ node.jefe.puesto }}</p>
          <span class="text-[10px] mono-code text-charcoal-400 block mt-0.5">ID {{ node.jefe.codigo_empleado }}</span>
        </div>

        <div v-else class="mt-1.5 flex items-center justify-between gap-2">
          <span class="text-xs font-medium text-charcoal-400 truncate">Sin jefe asignado</span>
          <button
            type="button"
            @click.stop="$emit('edit-hierarchy', node)"
            class="text-[11px] font-bold text-charcoal-900 hover:underline cursor-pointer shrink-0">
            Asignar
          </button>
        </div>

        <!-- Controles de despliegue (solo si tiene equipo o sub-áreas) -->
        <div
          v-if="(node.miembros || []).length > 0 || (node.children || []).length > 0"
          class="mt-3 pt-2.5 border-t border-charcoal-100 flex items-center gap-1.5">
          <button
            v-if="(node.miembros || []).length > 0"
            type="button"
            @click.stop="membersOpen = !membersOpen"
            class="flex-1 py-1 px-2 rounded-lg text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
            :class="membersOpen
              ? 'bg-[#18181B] text-white'
              : 'bg-charcoal-100/80 hover:bg-charcoal-200/80 text-charcoal-800'">
            <span>Equipo ({{ filteredMembers.length }})</span>
            <i class="ph text-[10px]" :class="membersOpen ? 'ph-caret-up' : 'ph-caret-down'"></i>
          </button>

          <button
            v-if="(node.children || []).length > 0"
            type="button"
            @click.stop="childrenOpen = !childrenOpen"
            class="py-1 px-2 rounded-lg text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
            :class="childrenOpen
              ? 'bg-charcoal-100 text-charcoal-800 hover:bg-charcoal-200/80'
              : 'bg-offwhite hover:bg-charcoal-100 text-charcoal-500'"
            :title="childrenOpen ? 'Ocultar sub-áreas' : 'Mostrar sub-áreas'">
            <span>Sub-áreas ({{ node.children.length }})</span>
            <i class="ph text-[10px]" :class="childrenOpen ? 'ph-caret-up' : 'ph-caret-down'"></i>
          </button>
        </div>
      </div>

      <!-- RAMA HIJA: Colaboradores (fila horizontal o rejilla de 1/2/3 columnas) + Sub-áreas -->
      <ul v-if="hasTreeBranch">
        <template v-if="membersOpen && filteredMembers.length > 0">
          <!-- Modo Fila Horizontal (Árbol clásico) -->
          <template v-if="effectiveMemberCols === 0">
            <li v-for="m in filteredMembers" :key="'tree-m-' + node.id + '-' + m.id">
              <div
                data-org-card="member"
                :data-org-person="m.nombre"
                :data-org-role="m.puesto"
                :data-org-code="'ID ' + m.codigo_empleado"
                class="w-[180px] bg-white rounded-2xl border p-3 transition-all text-left"
                :class="isMemberHighlighted(m)
                  ? 'border-charcoal-900 ring-2 ring-charcoal-900/15 shadow-md'
                  : 'border-charcoal-200 shadow-2xs hover:border-charcoal-300'">
                <p class="text-xs font-bold text-charcoal-900 truncate" :title="m.nombre">{{ m.nombre }}</p>
                <p class="text-[11px] text-charcoal-600 truncate mt-0.5" :title="m.puesto">{{ m.puesto }}</p>
                <span class="text-[10px] mono-code text-charcoal-400 block mt-0.5">ID {{ m.codigo_empleado }}</span>
              </div>
            </li>
          </template>

          <!-- Modo Columnas de Árbol (1, 2 o 3 columnas conectadas como ramas del árbol) -->
          <template v-else>
            <li
              v-for="(col, colIdx) in memberColumns"
              :key="'tree-col-' + node.id + '-' + colIdx"
              class="org-col-li">
              <div data-org-col-stack="1" class="org-col-stack">
                <div
                  v-for="m in col"
                  :key="'tree-mc-' + node.id + '-' + m.id"
                  class="org-col-item">
                  <div
                    data-org-card="member"
                    :data-org-person="m.nombre"
                    :data-org-role="m.puesto"
                    :data-org-code="'ID ' + m.codigo_empleado"
                    class="w-[184px] bg-white rounded-2xl border p-3 transition-all text-left"
                    :class="isMemberHighlighted(m)
                      ? 'border-charcoal-900 ring-2 ring-charcoal-900/15 shadow-md'
                      : 'border-charcoal-200 shadow-2xs hover:border-charcoal-300'">
                    <p class="text-xs font-bold text-charcoal-900 truncate" :title="m.nombre">{{ m.nombre }}</p>
                    <p class="text-[11px] text-charcoal-600 truncate mt-0.5" :title="m.puesto">{{ m.puesto }}</p>
                    <span class="text-[10px] mono-code text-charcoal-400 block mt-0.5">ID {{ m.codigo_empleado }}</span>
                  </div>
                </div>
              </div>
            </li>
          </template>
        </template>

        <template v-if="childrenOpen && (node.children || []).length > 0">
          <OrgChartNode
            v-for="ch in node.children"
            :key="'tree-ch-' + ch.id"
            :node="ch"
            mode="tree"
            :member-layout="memberLayout"
            :search-query="searchQuery"
            :expand-signal="expandSignal"
            :collapse-signal="collapseSignal"
            :show-branch-badge="showBranchBadge"
            @edit-hierarchy="$emit('edit-hierarchy', $event)"
            @open-context-menu="$emit('open-context-menu', $event)"
          />
        </template>
      </ul>
    </li>

    <!-- MODO LISTA JERÁRQUICA (Móvil y vista alternativa) -->
    <div v-else class="space-y-2.5">
      <div
        class="bg-white rounded-2xl border p-4 transition-all"
        :class="isDirectMatch ? 'border-charcoal-900 ring-1 ring-charcoal-900/15 shadow-sm' : 'border-charcoal-200 shadow-2xs'">

        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block truncate">{{ node.nombre }}</span>
            <template v-if="node.jefe">
              <p class="text-sm font-bold text-charcoal-900 truncate mt-0.5">{{ node.jefe.nombre }}</p>
              <p class="text-[11px] text-charcoal-500 truncate">{{ node.jefe.puesto }}</p>
              <span class="text-[10px] mono-code text-charcoal-400 block mt-0.5">ID {{ node.jefe.codigo_empleado }}</span>
            </template>
            <div v-else class="mt-1 flex items-center gap-2">
              <span class="text-xs font-medium text-charcoal-400">Sin jefe asignado</span>
              <button
                type="button"
                @click="$emit('edit-hierarchy', node)"
                class="text-xs font-bold text-charcoal-900 hover:underline cursor-pointer">
                Asignar
              </button>
            </div>
          </div>

          <button
            type="button"
            @click="$emit('edit-hierarchy', node)"
            title="Configurar jerarquía"
            aria-label="Configurar jerarquía del área"
            class="w-8 h-8 rounded-full flex items-center justify-center text-charcoal-400 hover:text-charcoal-900 hover:bg-charcoal-100 cursor-pointer shrink-0">
            <i class="ph ph-sliders-horizontal text-sm"></i>
          </button>
        </div>

        <div v-if="(node.miembros || []).length > 0" class="mt-3 pt-2.5 border-t border-charcoal-100">
          <button
            type="button"
            @click="membersOpen = !membersOpen"
            class="py-1.5 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            :class="membersOpen
              ? 'bg-[#18181B] text-white'
              : 'bg-charcoal-100/80 hover:bg-charcoal-200/80 text-charcoal-800'">
            <span>Equipo ({{ filteredMembers.length }})</span>
            <i class="ph text-xs" :class="membersOpen ? 'ph-caret-up' : 'ph-caret-down'"></i>
          </button>
        </div>
      </div>

      <!-- Rama indentada de colaboradores del área -->
      <div
        v-if="membersOpen && filteredMembers.length > 0"
        class="pl-4 sm:pl-6 ml-3 border-l-2 border-charcoal-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        <div
          v-for="m in filteredMembers"
          :key="'ml-' + node.id + '-' + m.id"
          class="p-2.5 rounded-2xl bg-white border"
          :class="isMemberHighlighted(m) ? 'border-charcoal-900 ring-1 ring-charcoal-900/15' : 'border-charcoal-200'">
          <p class="text-xs font-bold text-charcoal-900 truncate">{{ m.nombre }}</p>
          <div class="flex items-center justify-between gap-1 text-[10px] text-charcoal-500 mt-0.5">
            <span class="truncate">{{ m.puesto }}</span>
            <span class="mono-code text-charcoal-400 shrink-0">{{ m.codigo_empleado }}</span>
          </div>
        </div>
      </div>

      <!-- Sub-áreas en modo lista -->
      <div v-if="(node.children || []).length > 0" class="pl-4 sm:pl-6 ml-3 border-l-2 border-charcoal-200 space-y-2.5">
        <OrgChartNode
          v-for="ch in node.children"
          :key="'list-ch-' + ch.id"
          :node="ch"
          mode="list"
          :search-query="searchQuery"
          :expand-signal="expandSignal"
          :collapse-signal="collapseSignal"
          :show-branch-badge="showBranchBadge"
          @edit-hierarchy="$emit('edit-hierarchy', $event)"
        />
      </div>
    </div>
  `
};

export default {
  name: 'ViewOrgChart',
  components: {
    OrgChartNode
  },
  props: {
    company: { type: Object, required: true }
  },
  emits: ['back', 'updated', 'toast'],
  setup(props, { emit }) {
    const { isMobile } = useViewport();
    const isLoading = ref(true);
    const errorMsg = ref('');
    const orgData = ref(null);
    const selectedBranchId = ref(0);
    const searchQuery = ref('');
    const viewMode = ref(isMobile.value ? 'list' : 'tree');
    const memberLayout = ref('auto');
    const MEMBER_LAYOUT_OPTIONS = [
      { value: 'auto', label: 'Auto' },
      { value: 'row', label: 'Fila' },
      { value: '1', label: '1 col' },
      { value: '2', label: '2 cols' },
      { value: '3', label: '3 cols' }
    ];
    const contextMenu = ref(null);

    const canvasRef = ref(null);
    const treeRef = ref(null);
    const zoom = ref(1);
    const panX = ref(0);
    const panY = ref(0);
    const isDragging = ref(false);
    const isAnimatingTransform = ref(false);
    let dragStartX = 0;
    let dragStartY = 0;
    let dragOriginX = 0;
    let dragOriginY = 0;
    let pointerDownActive = false;
    let animTimer = null;

    // Estado para gestos táctiles (1 dedo = paneo, 2 dedos = pinch-to-zoom)
    let touchMode = null; // 'pan' | 'pinch' | null
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let pinchMidX = 0;
    let pinchMidY = 0;

    const MIN_ZOOM = 0.25;
    const MAX_ZOOM = 2.0;

    const expandSignal = ref(0);
    const collapseSignal = ref(0);
    const showUnassigned = ref(false);

    // Estado del editor rápido de jerarquía
    const editingArea = ref(null);
    const editManagerId = ref(null);
    const editParentAreaId = ref(null);
    const editManagerSearch = ref('');
    const isSavingHierarchy = ref(false);

    async function loadOrgChart() {
      if (!props.company?.id) return;
      isLoading.value = true;
      errorMsg.value = '';
      try {
        const qs = selectedBranchId.value > 0 ? `?sucursal_id=${selectedBranchId.value}` : '';
        const res = await fetch(`/api/companies/${props.company.id}/org-chart${qs}`);
        const data = await res.json();
        if (!res.ok) {
          errorMsg.value = data.detail || 'No se pudo cargar el organigrama.';
          return;
        }
        orgData.value = data.org_chart;
      } catch (e) {
        errorMsg.value = 'Error de conexión al cargar el organigrama.';
      } finally {
        isLoading.value = false;
      }
    }

    onMounted(loadOrgChart);

    watch(() => props.company?.id, () => {
      selectedBranchId.value = 0;
      resetViewport();
      loadOrgChart();
    });

    watch(selectedBranchId, () => {
      resetViewport();
      loadOrgChart();
    });

    function triggerSmoothTransform() {
      isAnimatingTransform.value = true;
      if (animTimer) clearTimeout(animTimer);
      animTimer = setTimeout(() => {
        isAnimatingTransform.value = false;
      }, 180);
    }

    function clampZoom(val) {
      return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, val));
    }

    function zoomAtPoint(nextZoom, clientX, clientY, smooth = false) {
      const clamped = Number(clampZoom(nextZoom).toFixed(3));
      const el = canvasRef.value;
      if (!el || clamped === zoom.value) {
        if (smooth) triggerSmoothTransform();
        zoom.value = clamped;
        return;
      }
      const rect = el.getBoundingClientRect();
      // El origen de transform es 'top center' respecto al centro superior del contenido
      const originX = rect.left + rect.width / 2;
      const originY = rect.top + 28;
      const dx = clientX - originX - panX.value;
      const dy = clientY - originY - panY.value;
      const scaleRatio = clamped / zoom.value;
      if (smooth) triggerSmoothTransform();
      panX.value = panX.value - dx * (scaleRatio - 1);
      panY.value = panY.value - dy * (scaleRatio - 1);
      zoom.value = clamped;
    }

    function resetViewport() {
      triggerSmoothTransform();
      zoom.value = 1;
      panX.value = 0;
      panY.value = 0;
    }

    function fitToScreen() {
      const canvasEl = canvasRef.value;
      const contentEl = treeRef.value;
      if (!canvasEl || !contentEl) {
        resetViewport();
        return;
      }
      const prevZoom = zoom.value;
      const cRect = canvasEl.getBoundingClientRect();
      const tWidth = contentEl.scrollWidth || contentEl.offsetWidth || 1;
      const tHeight = contentEl.scrollHeight || contentEl.offsetHeight || 1;
      const availW = Math.max(200, cRect.width - 64);
      const availH = Math.max(200, cRect.height - 96);
      const fitZoom = clampZoom(Math.min(availW / tWidth, availH / tHeight, 1.1));
      triggerSmoothTransform();
      zoom.value = Number(fitZoom.toFixed(2));
      panX.value = 0;
      panY.value = 12;
      if (prevZoom === zoom.value && panX.value === 0) {
        panY.value = 12;
      }
    }

    function zoomIn() {
      const el = canvasRef.value;
      if (!el) {
        triggerSmoothTransform();
        zoom.value = clampZoom(Number((zoom.value + 0.15).toFixed(2)));
        return;
      }
      const r = el.getBoundingClientRect();
      zoomAtPoint(zoom.value * 1.18, r.left + r.width / 2, r.top + r.height / 2, true);
    }

    function zoomOut() {
      const el = canvasRef.value;
      if (!el) {
        triggerSmoothTransform();
        zoom.value = clampZoom(Number((zoom.value - 0.15).toFixed(2)));
        return;
      }
      const r = el.getBoundingClientRect();
      zoomAtPoint(zoom.value / 1.18, r.left + r.width / 2, r.top + r.height / 2, true);
    }

    function onCanvasWheel(e) {
      if (viewMode.value !== 'tree') return;
      isAnimatingTransform.value = false;
      // Soportar rueda normal y pinch de trackpad (ctrlKey) con sensibilidad adaptativa
      const delta = e.ctrlKey ? -e.deltaY * 0.01 : -e.deltaY * 0.0018;
      const factor = Math.exp(delta);
      zoomAtPoint(zoom.value * factor, e.clientX, e.clientY, false);
    }

    function onCanvasPointerDown(e) {
      if (e.button !== 0 || viewMode.value !== 'tree') return;
      if (e.target.closest('button, input, select')) return;
      pointerDownActive = true;
      isDragging.value = false;
      isAnimatingTransform.value = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragOriginX = panX.value;
      dragOriginY = panY.value;
    }

    function onCanvasPointerMove(e) {
      if (!pointerDownActive) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (!isDragging.value && Math.hypot(dx, dy) > 4) {
        isDragging.value = true;
      }
      if (isDragging.value) {
        panX.value = dragOriginX + dx;
        panY.value = dragOriginY + dy;
      }
    }

    function onCanvasPointerUp() {
      pointerDownActive = false;
      isDragging.value = false;
    }

    function onCanvasDblClick(e) {
      if (viewMode.value !== 'tree') return;
      if (e.target.closest('button, input, select')) return;
      if (zoom.value < 1.15) {
        zoomAtPoint(Math.min(1.35, zoom.value * 1.35), e.clientX, e.clientY, true);
      } else {
        resetViewport();
      }
    }

    function getTouchDist(t1, t2) {
      return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    }

    function onCanvasTouchStart(e) {
      if (viewMode.value !== 'tree') return;
      if (e.target.closest('button, input, select')) return;
      isAnimatingTransform.value = false;
      if (e.touches.length === 1) {
        touchMode = 'pan';
        dragStartX = e.touches[0].clientX;
        dragStartY = e.touches[0].clientY;
        dragOriginX = panX.value;
        dragOriginY = panY.value;
      } else if (e.touches.length === 2) {
        touchMode = 'pinch';
        pinchStartDist = getTouchDist(e.touches[0], e.touches[1]) || 1;
        pinchStartZoom = zoom.value;
        pinchMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        pinchMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      }
    }

    function onCanvasTouchMove(e) {
      if (viewMode.value !== 'tree' || !touchMode) return;
      if (touchMode === 'pan' && e.touches.length === 1) {
        panX.value = dragOriginX + (e.touches[0].clientX - dragStartX);
        panY.value = dragOriginY + (e.touches[0].clientY - dragStartY);
      } else if (e.touches.length === 2) {
        touchMode = 'pinch';
        const dist = getTouchDist(e.touches[0], e.touches[1]) || 1;
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const nextZ = pinchStartZoom * (dist / pinchStartDist);
        panX.value += (midX - pinchMidX);
        panY.value += (midY - pinchMidY);
        pinchMidX = midX;
        pinchMidY = midY;
        zoomAtPoint(nextZ, midX, midY, false);
      }
    }

    function onCanvasTouchEnd(e) {
      if (e.touches.length === 1) {
        touchMode = 'pan';
        dragStartX = e.touches[0].clientX;
        dragStartY = e.touches[0].clientY;
        dragOriginX = panX.value;
        dragOriginY = panY.value;
      } else if (e.touches.length === 0) {
        touchMode = null;
      }
    }

    const sucursales = computed(() => orgData.value?.sucursales || []);
    const stats = computed(() => orgData.value?.stats || {
      total_empleados: 0,
      empleados_activos: 0,
      total_areas: 0,
      areas_con_jefe: 0,
      total_sucursales: 0,
      sin_area_count: 0
    });
    const treeRoots = computed(() => orgData.value?.tree || []);
    const branchTrees = computed(() => orgData.value?.branch_trees || []);
    const unassignedEmployees = computed(() => orgData.value?.unassigned_employees || []);
    const showBranchBadge = computed(() => false);

    const filteredEditEmployees = computed(() => {
      const list = orgData.value?.employees_catalog || [];
      const q = editManagerSearch.value.trim().toLowerCase();
      if (!q) return list;
      return list.filter(e =>
        String(e.nombre || '').toLowerCase().includes(q) ||
        String(e.puesto || '').toLowerCase().includes(q) ||
        String(e.codigo_empleado || '').toLowerCase().includes(q)
      );
    });

    const availableParentAreasForEdit = computed(() => {
      const allAreas = orgData.value?.areas_flat || [];
      if (!editingArea.value) return allAreas;
      const selfId = Number(editingArea.value.id);
      const selfBranchId = Number(editingArea.value.sucursal_id || 0);
      const sameBranchAreas = allAreas.filter(a => Number(a.sucursal_id || 0) === selfBranchId);
      const childrenByParent = new Map();
      for (const a of sameBranchAreas) {
        const pid = a.area_padre_id != null ? Number(a.area_padre_id) : null;
        if (pid !== null) {
          if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
          childrenByParent.get(pid).push(Number(a.id));
        }
      }
      const forbidden = new Set([selfId]);
      const queue = [selfId];
      while (queue.length) {
        const curr = queue.shift();
        for (const chId of (childrenByParent.get(curr) || [])) {
          if (!forbidden.has(chId)) {
            forbidden.add(chId);
            queue.push(chId);
          }
        }
      }
      return sameBranchAreas.filter(a => !forbidden.has(Number(a.id)));
    });

    function openHierarchyEditor(node) {
      editingArea.value = node;
      editManagerId.value = node.responsable_empleado_id ?? null;
      editParentAreaId.value = node.area_padre_id ?? null;
      editManagerSearch.value = '';
    }

    function closeHierarchyEditor() {
      editingArea.value = null;
      editManagerSearch.value = '';
    }

    async function saveHierarchyEditor() {
      if (!editingArea.value) return;
      isSavingHierarchy.value = true;
      try {
        const res = await fetch(`/api/areas/${editingArea.value.id}/hierarchy`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            responsable_empleado_id: editManagerId.value,
            area_padre_id: editParentAreaId.value
          })
        });
        const data = await res.json();
        if (!res.ok) {
          emit('toast', data.detail || 'No se pudo actualizar la jerarquía del área.', 'error');
          return;
        }
        emit('toast', data.message || 'Jerarquía del área actualizada');
        closeHierarchyEditor();
        await loadOrgChart();
        emit('updated');
      } catch (e) {
        emit('toast', 'Error de conexión al guardar jerarquía.', 'error');
      } finally {
        isSavingHierarchy.value = false;
      }
    }

    function closeContextMenu() {
      contextMenu.value = null;
    }

    function openContextMenu({ event, node, branch }) {
      if (!event || (!node && !branch)) return;
      const menuW = 240;
      const menuH = 140;
      const x = Math.min(Math.max(12, event.clientX), Math.max(12, window.innerWidth - menuW - 12));
      const y = Math.min(Math.max(12, event.clientY), Math.max(12, window.innerHeight - menuH - 12));
      contextMenu.value = { x, y, node: node || null, branch: branch || null };
    }

    function downloadBranchOrgSvg(branch) {
      closeContextMenu();
      if (!branch) return;
      if (viewMode.value !== 'tree' || !treeRef.value) {
        emit('toast', 'Cambia a Vista Árbol para descargar el organigrama de la sucursal en SVG.', 'error');
        return;
      }
      const branchLi = treeRef.value.querySelector(`li[data-org-branch-li="${branch.id}"]`);
      if (!branchLi) {
        emit('toast', 'No se encontró la rama de la sucursal en el tablero actual.', 'error');
        return;
      }
      const svg = buildOrgSvgFromDom(branchLi, zoom.value);
      if (!svg) {
        emit('toast', 'No se pudo generar el SVG de esta sucursal.', 'error');
        return;
      }
      const compSlug = slugifyFilename(orgData.value?.company?.nombre || props.company?.nombre || 'empresa');
      const brSlug = slugifyFilename(branch.nombre || 'sucursal');
      triggerSvgDownload(svg, `organigrama-${compSlug}-${brSlug}.svg`);
      emit('toast', `Organigrama de "${branch.nombre}" descargado en SVG`);
    }

    function triggerSvgDownload(svgString, filename) {
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function downloadFullOrgSvg() {
      closeContextMenu();
      if (viewMode.value !== 'tree' || !treeRef.value) {
        emit('toast', 'Cambia a Vista Árbol para descargar el organigrama en SVG.', 'error');
        return;
      }
      const svg = buildOrgSvgFromDom(treeRef.value, zoom.value);
      if (!svg) {
        emit('toast', 'No se pudo generar el SVG del organigrama.', 'error');
        return;
      }
      const compSlug = slugifyFilename(orgData.value?.company?.nombre || props.company?.nombre || 'empresa');
      triggerSvgDownload(svg, `organigrama-${compSlug}.svg`);
      emit('toast', 'Organigrama descargado en formato SVG escalable');
    }

    function downloadAreaOrgSvg(node) {
      closeContextMenu();
      if (!node) return;
      if (viewMode.value !== 'tree' || !treeRef.value) {
        emit('toast', 'Cambia a Vista Árbol para descargar el sub-organigrama en SVG.', 'error');
        return;
      }
      const areaLi = treeRef.value.querySelector(`li[data-org-area-li="${node.id}"]`);
      if (!areaLi) {
        emit('toast', 'No se encontró el nodo del área en el tablero actual.', 'error');
        return;
      }
      const svg = buildOrgSvgFromDom(areaLi, zoom.value);
      if (!svg) {
        emit('toast', 'No se pudo generar el SVG de esta área.', 'error');
        return;
      }
      const compSlug = slugifyFilename(orgData.value?.company?.nombre || props.company?.nombre || 'empresa');
      const areaSlug = slugifyFilename(node.nombre || 'area');
      triggerSvgDownload(svg, `organigrama-${compSlug}-${areaSlug}.svg`);
      emit('toast', `Sub-organigrama de "${node.nombre}" descargado en SVG`);
    }

    function handleGlobalKeydown(e) {
      if (e.key === 'Escape' && contextMenu.value) {
        closeContextMenu();
      }
    }

    onMounted(() => {
      window.addEventListener('click', closeContextMenu);
      window.addEventListener('keydown', handleGlobalKeydown);
    });

    onUnmounted(() => {
      window.removeEventListener('click', closeContextMenu);
      window.removeEventListener('keydown', handleGlobalKeydown);
    });

    return {
      isLoading,
      errorMsg,
      orgData,
      selectedBranchId,
      searchQuery,
      viewMode,
      memberLayout,
      MEMBER_LAYOUT_OPTIONS,
      contextMenu,
      openContextMenu,
      closeContextMenu,
      downloadFullOrgSvg,
      downloadAreaOrgSvg,
      downloadBranchOrgSvg,
      canvasRef,
      treeRef,
      zoom,
      panX,
      panY,
      isDragging,
      isAnimatingTransform,
      expandSignal,
      collapseSignal,
      showUnassigned,
      sucursales,
      stats,
      treeRoots,
      branchTrees,
      unassignedEmployees,
      showBranchBadge,
      editingArea,
      editManagerId,
      editParentAreaId,
      editManagerSearch,
      isSavingHierarchy,
      filteredEditEmployees,
      availableParentAreasForEdit,
      loadOrgChart,
      resetViewport,
      fitToScreen,
      zoomIn,
      zoomOut,
      onCanvasWheel,
      onCanvasDblClick,
      onCanvasPointerDown,
      onCanvasPointerMove,
      onCanvasPointerUp,
      onCanvasTouchStart,
      onCanvasTouchMove,
      onCanvasTouchEnd,
      openHierarchyEditor,
      closeHierarchyEditor,
      saveHierarchyEditor,
      getInitials
    };
  },
  template: `
    <div class="w-full flex-1 flex flex-col gap-4 min-h-0 text-xs animate-in fade-in duration-150">

      <!-- CABECERA DEL MÓDULO CON BOTÓN VOLVER + FILTROS -->
      <div class="bg-white rounded-3xl px-4 sm:px-6 py-4 border border-charcoal-200 shadow-sm space-y-3.5 shrink-0">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div class="flex items-start sm:items-center gap-3 min-w-0">
            <button
              type="button"
              @click="$emit('back')"
              class="min-h-[40px] px-3.5 py-2 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-900 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0">
              <i class="ph ph-arrow-left text-sm"></i>
              <span>Volver</span>
            </button>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <i class="ph ph-tree-structure text-lg text-charcoal-400 shrink-0"></i>
                <h3 class="text-sm sm:text-base font-bold text-charcoal-900 truncate">
                  Organigrama · {{ company?.nombre || 'Empresa' }}
                </h3>
              </div>
              <p class="text-[11px] text-charcoal-500 mt-0.5 truncate">
                {{ company?.industria || 'Estructura organizacional' }}
                <span v-if="company?.codigo_invitacion"> · Código <b class="mono-code text-charcoal-700">{{ company.codigo_invitacion }}</b></span>
              </p>
            </div>
          </div>

          <!-- Pills de resumen -->
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-3 py-1 rounded-full bg-offwhite border border-charcoal-200 font-bold text-charcoal-900 mono-code text-[11px] inline-flex items-center gap-1.5">
              <i class="ph ph-users text-sm text-charcoal-400"></i>
              {{ stats.total_empleados }} colaboradores
            </span>
            <span class="px-3 py-1 rounded-full bg-offwhite border border-charcoal-200 font-bold text-charcoal-900 mono-code text-[11px] inline-flex items-center gap-1.5">
              <i class="ph ph-tree-structure text-sm text-charcoal-400"></i>
              {{ stats.total_areas }} áreas
            </span>
            <span
              class="px-3 py-1 rounded-full font-bold mono-code text-[11px] inline-flex items-center gap-1.5 border"
              :class="stats.total_areas > 0 && stats.areas_con_jefe === stats.total_areas
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-offwhite text-charcoal-700 border-charcoal-200'">
              <i class="ph ph-user-check text-sm"></i>
              {{ stats.areas_con_jefe }}/{{ stats.total_areas }} con jefe
            </span>
          </div>
        </div>

        <!-- Barra de búsqueda, sucursal y modo de visualización -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-charcoal-100">
          <div class="relative flex-1 sm:max-w-sm">
            <i class="ph ph-magnifying-glass text-sm text-charcoal-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Buscar colaborador, puesto o área..."
              class="w-full h-9 pl-8 pr-7 rounded-xl border border-charcoal-200 bg-offwhite focus:bg-white text-xs focus:outline-none focus:ring-2 focus:ring-charcoal-900 transition-colors" />
            <button
              v-if="searchQuery"
              type="button"
              @click="searchQuery = ''"
              aria-label="Limpiar búsqueda"
              class="absolute right-2 top-1/2 -translate-y-1/2 text-charcoal-400 hover:text-charcoal-700 cursor-pointer">
              <i class="ph ph-x text-xs"></i>
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <select
              v-if="sucursales.length > 1"
              v-model.number="selectedBranchId"
              aria-label="Filtrar por sucursal"
              class="h-9 px-3 rounded-xl border border-charcoal-200 bg-white text-xs font-semibold text-charcoal-800 focus:outline-none focus:ring-2 focus:ring-charcoal-900 cursor-pointer">
              <option :value="0">Todas las sucursales ({{ sucursales.length }})</option>
              <option v-for="s in sucursales" :key="'org-suc-' + s.id" :value="s.id">
                {{ s.nombre }} ({{ s.empleados_count }})
              </option>
            </select>

            <div class="inline-flex p-1 rounded-xl bg-charcoal-100/90 border border-charcoal-200/70">
              <button
                type="button"
                @click="viewMode = 'tree'"
                class="px-3 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer"
                :class="viewMode === 'tree' ? 'bg-white text-charcoal-900 shadow-2xs' : 'text-charcoal-600 hover:text-charcoal-900'">
                <i class="ph ph-tree-structure text-xs"></i>
                <span>Árbol</span>
              </button>
              <button
                type="button"
                @click="viewMode = 'list'"
                class="px-3 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer"
                :class="viewMode === 'list' ? 'bg-white text-charcoal-900 shadow-2xs' : 'text-charcoal-600 hover:text-charcoal-900'">
                <i class="ph ph-list-bullets text-xs"></i>
                <span>Lista</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- CONTENIDO PRINCIPAL -->
      <div v-if="isLoading" class="flex-1 min-h-[360px] bg-white rounded-3xl border border-charcoal-200 shadow-sm flex flex-col items-center justify-center text-charcoal-400 gap-2">
        <i class="ph ph-spinner-gap text-3xl animate-spin"></i>
        <span class="text-xs font-medium">Construyendo organigrama...</span>
      </div>

      <div v-else-if="errorMsg" class="p-6 rounded-3xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <i class="ph ph-warning-circle text-lg text-rose-600 shrink-0"></i>
          <span class="font-medium">{{ errorMsg }}</span>
        </div>
        <button
          type="button"
          @click="loadOrgChart"
          class="px-3.5 py-1.5 rounded-full bg-white border border-rose-200 text-rose-800 font-bold text-xs cursor-pointer">
          Reintentar
        </button>
      </div>

      <div v-else-if="!treeRoots.length" class="flex-1 min-h-[360px] p-10 rounded-3xl bg-white border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center">
        <i class="ph ph-tree-structure text-4xl text-charcoal-300 mb-2"></i>
        <h4 class="text-sm font-bold text-charcoal-900">Aún no hay áreas registradas para armar el organigrama</h4>
        <p class="text-xs text-charcoal-500 mt-1 max-w-md">
          Crea las áreas de la empresa en el apartado "Áreas y Turnos" y selecciona al empleado responsable de cada una.
        </p>
      </div>

      <template v-else>
        <!-- VISTA ÁRBOL A PANTALLA COMPLETA DEL MÓDULO -->
        <div
          v-if="viewMode === 'tree'"
          ref="canvasRef"
          class="flex-1 min-h-[520px] h-[calc(100dvh-250px)] relative rounded-3xl border border-charcoal-200 org-canvas-dots shadow-sm overflow-hidden flex flex-col select-none touch-none"
          :class="isDragging ? 'cursor-grabbing' : 'cursor-grab'"
          @wheel.prevent="onCanvasWheel"
          @dblclick="onCanvasDblClick"
          @mousedown="onCanvasPointerDown"
          @mousemove="onCanvasPointerMove"
          @mouseup="onCanvasPointerUp"
          @mouseleave="onCanvasPointerUp"
          @touchstart.passive="onCanvasTouchStart"
          @touchmove.prevent="onCanvasTouchMove"
          @touchend="onCanvasTouchEnd"
          @touchcancel="onCanvasTouchEnd">

          <!-- Controles flotantes -->
          <div class="px-4 pt-3.5 pb-1 flex flex-wrap items-center justify-between gap-2 pointer-events-none z-10 shrink-0">
            <div class="flex flex-wrap items-center gap-2 pointer-events-auto">
              <div class="inline-flex items-center gap-1 p-1 rounded-full bg-white/95 backdrop-blur-sm border border-charcoal-200 shadow-sm">
                <button
                  type="button"
                  @click="expandSignal++"
                  class="px-3 py-1 rounded-full hover:bg-charcoal-100 text-[11px] font-semibold text-charcoal-700 cursor-pointer inline-flex items-center gap-1">
                  <i class="ph ph-arrows-out-simple text-xs"></i>
                  <span>Expandir</span>
                </button>
                <button
                  type="button"
                  @click="collapseSignal++"
                  class="px-3 py-1 rounded-full hover:bg-charcoal-100 text-[11px] font-semibold text-charcoal-700 cursor-pointer inline-flex items-center gap-1">
                  <i class="ph ph-arrows-in-simple text-xs"></i>
                  <span>Contraer</span>
                </button>
              </div>

              <!-- Toggle de distribución de equipos (Auto / Fila / 1 / 2 / 3 cols) -->
              <div
                class="inline-flex items-center gap-0.5 p-1 rounded-full bg-white/95 backdrop-blur-sm border border-charcoal-200 shadow-sm"
                title="Distribución de tarjetas de colaboradores al desplegar un área">
                <button
                  v-for="opt in MEMBER_LAYOUT_OPTIONS"
                  :key="'layout-' + opt.value"
                  type="button"
                  @click="memberLayout = opt.value"
                  class="px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer"
                  :class="memberLayout === opt.value
                    ? 'bg-[#18181B] text-white'
                    : 'text-charcoal-600 hover:bg-charcoal-100 hover:text-charcoal-900'">
                  {{ opt.label }}
                </button>
              </div>
            </div>

            <div class="inline-flex items-center gap-1 p-1 rounded-full bg-white/95 backdrop-blur-sm border border-charcoal-200 shadow-sm pointer-events-auto">
              <button
                type="button"
                @click="zoomOut"
                aria-label="Alejar"
                class="w-7 h-7 rounded-full hover:bg-charcoal-100 text-charcoal-700 flex items-center justify-center cursor-pointer">
                <i class="ph ph-minus text-xs"></i>
              </button>
              <span class="px-1.5 text-[11px] mono-code font-bold text-charcoal-800 min-w-[44px] text-center">{{ Math.round(zoom * 100) }}%</span>
              <button
                type="button"
                @click="zoomIn"
                aria-label="Acercar"
                class="w-7 h-7 rounded-full hover:bg-charcoal-100 text-charcoal-700 flex items-center justify-center cursor-pointer">
                <i class="ph ph-plus text-xs"></i>
              </button>
              <span class="w-px h-4 bg-charcoal-200 mx-0.5"></span>
              <button
                type="button"
                @click="fitToScreen"
                title="Ajustar todo el organigrama a la pantalla"
                class="px-2.5 py-1 rounded-full hover:bg-charcoal-100 text-[11px] font-semibold text-charcoal-700 cursor-pointer inline-flex items-center gap-1">
                <i class="ph ph-frame-corners text-xs"></i>
                <span>Ajustar</span>
              </button>
              <button
                type="button"
                @click="resetViewport"
                title="Restablecer zoom al 100% y centrar"
                class="px-2.5 py-1 rounded-full hover:bg-charcoal-100 text-[11px] font-semibold text-charcoal-700 cursor-pointer">
                100%
              </button>
              <span class="w-px h-4 bg-charcoal-200 mx-0.5"></span>
              <button
                type="button"
                @click="downloadFullOrgSvg"
                title="Descargar organigrama actual en formato SVG escalable"
                class="px-3 py-1 rounded-full bg-[#18181B] hover:bg-black text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                <i class="ph ph-download-simple text-xs"></i>
                <span>SVG</span>
              </button>
            </div>
          </div>

          <!-- Lienzo infinito libre con nodo Empresa raíz y ramas -->
          <div class="flex-1 relative overflow-visible pt-4 pb-10 flex justify-center items-start">
            <div
              ref="treeRef"
              class="org-tree origin-top will-change-transform"
              :class="isAnimatingTransform ? 'transition-transform duration-150 ease-out' : ''"
              :style="{ transform: 'translate3d(' + panX + 'px, ' + panY + 'px, 0) scale(' + zoom + ')' }">
              <ul>
                <li>
                  <div
                    data-org-card="company"
                    :data-org-title="orgData?.company?.nombre || ''"
                    :data-org-subtitle="selectedBranchId > 0 ? (sucursales.find(s => s.id === selectedBranchId)?.nombre || 'Sucursal') : (stats.total_sucursales + ' sucursal(es)')"
                    class="px-4 py-3 rounded-2xl bg-[#18181B] text-white shadow-sm flex items-center gap-2.5">
                    <i class="ph ph-buildings text-lg text-white shrink-0"></i>
                    <div class="text-left">
                      <div class="text-xs font-bold tracking-tight">{{ orgData?.company?.nombre }}</div>
                      <div class="text-[10px] mono-code text-white/70">
                        {{ selectedBranchId > 0 ? (sucursales.find(s => s.id === selectedBranchId)?.nombre || 'Sucursal') : (stats.total_sucursales + ' sucursal(es)') }}
                      </div>
                    </div>
                  </div>

                  <!-- Ramas separadas por sucursal con título de sucursal -->
                  <ul v-if="branchTrees.length > 0">
                    <li
                      v-for="branch in branchTrees"
                      :key="'tree-branch-' + branch.id"
                      :data-org-branch-li="branch.id">
                      <div
                        data-org-card="branch"
                        :data-org-title="branch.nombre"
                        :data-org-subtitle="branch.areas_count + ' área(s) · ' + branch.empleados_count + ' colab.'"
                        @contextmenu.prevent.stop="openContextMenu({ event: $event, branch })"
                        class="px-5 py-2.5 rounded-2xl bg-charcoal-100 border border-charcoal-200 text-center shadow-2xs min-w-[190px]">
                        <div class="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-charcoal-900">
                          <i class="ph ph-map-pin text-xs text-charcoal-500"></i>
                          <span>{{ branch.nombre }}</span>
                        </div>
                        <div class="text-[10px] mono-code text-charcoal-500 mt-0.5">
                          {{ branch.areas_count }} área(s) · {{ branch.empleados_count }} colab.
                        </div>
                      </div>

                      <ul>
                        <OrgChartNode
                          v-for="root in branch.roots"
                          :key="'tree-root-' + root.id"
                          :node="root"
                          mode="tree"
                          :member-layout="memberLayout"
                          :search-query="searchQuery"
                          :expand-signal="expandSignal"
                          :collapse-signal="collapseSignal"
                          :show-branch-badge="showBranchBadge"
                          @edit-hierarchy="openHierarchyEditor"
                          @open-context-menu="openContextMenu"
                        />
                      </ul>
                    </li>
                  </ul>
                </li>
              </ul>
            </div>
          </div>

          <!-- Ayuda discreta de navegación -->
          <div class="pointer-events-none absolute bottom-3 right-3 hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-sm border border-charcoal-200/80 text-[10px] text-charcoal-500 shadow-2xs">
            <i class="ph ph-hand-grabbing text-xs text-charcoal-400"></i>
            <span>Arrastra para moverte · Rueda para zoom · Clic derecho en sucursal o área para descargar SVG</span>
          </div>
        </div>

        <!-- VISTA LISTA JERÁRQUICA -->
        <div v-else class="space-y-4">
          <div class="flex items-center justify-end gap-2">
            <button
              type="button"
              @click="expandSignal++"
              class="px-3.5 py-1.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-[11px] font-semibold cursor-pointer">
              Expandir equipos
            </button>
            <button
              type="button"
              @click="collapseSignal++"
              class="px-3.5 py-1.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-[11px] font-semibold cursor-pointer">
              Contraer equipos
            </button>
          </div>

          <div v-for="branch in branchTrees" :key="'list-branch-' + branch.id" class="space-y-3">
            <div class="px-4 py-2.5 rounded-2xl bg-charcoal-100/90 border border-charcoal-200 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <i class="ph ph-map-pin text-sm text-charcoal-500 shrink-0"></i>
                <span class="text-xs font-bold uppercase tracking-wider text-charcoal-900 truncate">{{ branch.nombre }}</span>
              </div>
              <span class="text-[10px] mono-code text-charcoal-500 shrink-0">
                {{ branch.areas_count }} área(s) · {{ branch.empleados_count }} colab.
              </span>
            </div>

            <OrgChartNode
              v-for="root in branch.roots"
              :key="'list-root-' + root.id"
              :node="root"
              mode="list"
              :search-query="searchQuery"
              :expand-signal="expandSignal"
              :collapse-signal="collapseSignal"
              :show-branch-badge="showBranchBadge"
              @edit-hierarchy="openHierarchyEditor"
              @open-context-menu="openContextMenu"
            />
          </div>
        </div>
      </template>

      <!-- PERSONAL SIN ÁREA ASIGNADA -->
      <div v-if="!isLoading && unassignedEmployees.length > 0" class="rounded-2xl bg-white border border-charcoal-200 shadow-2xs overflow-hidden shrink-0">
        <button
          type="button"
          @click="showUnassigned = !showUnassigned"
          class="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-offwhite transition-colors cursor-pointer">
          <div class="flex items-center gap-2 min-w-0">
            <i class="ph ph-user-circle-dashed text-base text-amber-600 shrink-0"></i>
            <span class="text-xs font-bold text-charcoal-900">Colaboradores sin área vinculada ({{ unassignedEmployees.length }})</span>
          </div>
          <i class="ph ph-caret-down text-xs text-charcoal-500 transition-transform" :class="{ 'rotate-180': showUnassigned }"></i>
        </button>

        <div v-if="showUnassigned" class="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <div
            v-for="emp in unassignedEmployees"
            :key="'unassigned-' + emp.id"
            class="p-2.5 rounded-xl bg-offwhite border border-charcoal-200">
            <p class="text-xs font-bold text-charcoal-900 truncate">{{ emp.nombre }}</p>
            <p class="text-[10px] text-charcoal-500 truncate mt-0.5">
              {{ emp.puesto }} · <span class="mono-code">{{ emp.codigo_empleado }}</span>
            </p>
          </div>
        </div>
      </div>

      <!-- SUB-MODAL COMPACTO DE EDICIÓN RÁPIDA DE JERARQUÍA DE ÁREA -->
      <div
        v-if="editingArea"
        class="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-[2px] p-0 sm:p-4"
        @click.self="closeHierarchyEditor">
        <div class="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-charcoal-200 shadow-2xl overflow-hidden animate-in fade-in duration-150">
          <div class="px-5 py-4 border-b border-charcoal-100 flex items-start justify-between gap-3">
            <div class="min-w-0">
              <h4 class="text-sm font-bold text-charcoal-900 truncate">Jerarquía · {{ editingArea.nombre }}</h4>
              <p class="text-[11px] text-charcoal-500 mt-0.5">Selecciona al jefe del área y, opcionalmente, el área superior a la que reporta.</p>
            </div>
            <button
              type="button"
              @click="closeHierarchyEditor"
              aria-label="Cerrar editor de jerarquía"
              class="w-8 h-8 rounded-full flex items-center justify-center text-charcoal-400 hover:text-charcoal-800 hover:bg-charcoal-100 cursor-pointer shrink-0">
              <i class="ph ph-x text-base"></i>
            </button>
          </div>

          <div class="p-5 space-y-4 text-xs max-h-[70vh] overflow-y-auto">
            <!-- Selector de Jefe de Área -->
            <div class="space-y-2">
              <label class="block font-bold text-charcoal-800">Jefe / Responsable del Área</label>
              <input
                v-model="editManagerSearch"
                type="text"
                placeholder="Filtrar empleados por nombre, puesto o código..."
                class="w-full h-9 px-3 rounded-xl border border-charcoal-200 bg-offwhite text-xs focus:outline-none focus:ring-2 focus:ring-charcoal-900" />

              <div class="max-h-48 overflow-y-auto rounded-2xl border border-charcoal-200 p-1.5 space-y-1 bg-white">
                <button
                  type="button"
                  @click="editManagerId = null"
                  class="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  :class="editManagerId === null ? 'bg-[#18181B] text-white' : 'hover:bg-charcoal-50 text-charcoal-700'">
                  <span class="font-semibold">Sin jefe asignado</span>
                  <i v-if="editManagerId === null" class="ph ph-check text-sm"></i>
                </button>

                <button
                  v-for="emp in filteredEditEmployees"
                  :key="'mgr-opt-' + emp.id"
                  type="button"
                  @click="editManagerId = emp.id"
                  class="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  :class="Number(editManagerId) === Number(emp.id) ? 'bg-[#18181B] text-white' : 'hover:bg-charcoal-50 text-charcoal-800'">
                  <div class="min-w-0">
                    <div class="font-bold truncate">{{ emp.nombre }}</div>
                    <div
                      class="text-[10px] truncate"
                      :class="Number(editManagerId) === Number(emp.id) ? 'text-white/75' : 'text-charcoal-500'">
                      {{ emp.puesto }} · <span class="mono-code">{{ emp.codigo_empleado }}</span>
                      <span v-if="emp.sucursal_nombre"> · {{ emp.sucursal_nombre }}</span>
                    </div>
                  </div>
                  <i v-if="Number(editManagerId) === Number(emp.id)" class="ph ph-check text-sm shrink-0"></i>
                </button>
              </div>
            </div>

            <!-- Selector de Área Superior -->
            <div class="space-y-1.5">
              <label class="block font-bold text-charcoal-800">Depende de / Área superior (Opcional)</label>
              <select
                v-model="editParentAreaId"
                class="w-full h-10 px-3 rounded-xl border border-charcoal-200 bg-white font-semibold text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-charcoal-900 cursor-pointer">
                <option :value="null">Ninguna (Nivel raíz / Dirección)</option>
                <option
                  v-for="pa in availableParentAreasForEdit"
                  :key="'pa-' + pa.id"
                  :value="pa.id">
                  {{ pa.nombre }}{{ pa.sucursal_nombre ? ' (' + pa.sucursal_nombre + ')' : '' }}
                </option>
              </select>
            </div>
          </div>

          <div class="px-5 py-4 border-t border-charcoal-100 bg-offwhite flex items-center justify-end gap-2.5">
            <button
              type="button"
              @click="closeHierarchyEditor"
              class="px-5 py-2 rounded-full border border-charcoal-300 text-charcoal-700 hover:bg-white text-xs font-semibold cursor-pointer">
              Cancelar
            </button>
            <button
              type="button"
              :disabled="isSavingHierarchy"
              @click="saveHierarchyEditor"
              class="px-6 py-2 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold cursor-pointer disabled:opacity-50">
              {{ isSavingHierarchy ? 'Guardando...' : 'Guardar Jerarquía' }}
            </button>
          </div>
        </div>
      </div>

      <!-- MENÚ CONTEXTUAL (CLIC DERECHO EN ÁREA O SUCURSAL) -->
      <div
        v-if="contextMenu"
        @click.stop
        :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
        class="fixed z-[70] w-64 bg-white rounded-2xl border border-charcoal-200 shadow-2xl p-1.5 text-xs animate-in fade-in duration-100">
        <div class="px-3 py-2 border-b border-charcoal-100 mb-1">
          <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block truncate">
            {{ contextMenu.branch ? ('Sucursal · ' + contextMenu.branch.nombre) : contextMenu.node?.nombre }}
          </span>
        </div>

        <template v-if="contextMenu.branch">
          <button
            type="button"
            @click="downloadBranchOrgSvg(contextMenu.branch)"
            class="w-full text-left px-3 py-2 rounded-xl hover:bg-charcoal-100 text-charcoal-900 font-semibold flex items-center gap-2.5 transition-colors cursor-pointer">
            <i class="ph ph-download-simple text-sm text-charcoal-500 shrink-0"></i>
            <span>Descargar sucursal (SVG)</span>
          </button>
        </template>

        <template v-else-if="contextMenu.node">
          <button
            type="button"
            @click="downloadAreaOrgSvg(contextMenu.node)"
            class="w-full text-left px-3 py-2 rounded-xl hover:bg-charcoal-100 text-charcoal-900 font-semibold flex items-center gap-2.5 transition-colors cursor-pointer">
            <i class="ph ph-download-simple text-sm text-charcoal-500 shrink-0"></i>
            <span>Descargar sub-organigrama (SVG)</span>
          </button>

          <button
            type="button"
            @click="openHierarchyEditor(contextMenu.node); closeContextMenu()"
            class="w-full text-left px-3 py-2 rounded-xl hover:bg-charcoal-100 text-charcoal-800 font-semibold flex items-center gap-2.5 transition-colors cursor-pointer">
            <i class="ph ph-sliders-horizontal text-sm text-charcoal-500 shrink-0"></i>
            <span>Configurar jerarquía</span>
          </button>
        </template>
      </div>

    </div>
  `
};
