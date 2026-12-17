export const MATTERS = [
  'constitucional', 'civil', 'procesal civil', 'penal', 'procesal penal', 'laboral', 'comercial',
  'administrativo', 'tributario', 'niñez y adolescencia', 'familia', 'agrario',
  'propiedad intelectual', 'tecnología y derecho digital',
];

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function icon(name, cls = 'ic') {
  return `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

export function initials(name) {
  return String(name || 'L').trim().slice(0, 1).toUpperCase();
}

export function fmtDate(value, withTime = false) {
  if (!value) return '—';
  const date = new Date(String(value).length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('es-PY', { day: '2-digit', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
}

export async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'x-lexia-client': 'app',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const error = new Error(data?.error?.message || `Error ${response.status}`);
    error.code = data?.error?.code || 'ERROR';
    error.status = response.status;
    throw error;
  }
  return data;
}

let toastTimer = null;
export function toast(message, kind = 'ok') {
  const node = document.getElementById('toast');
  if (!node) return;
  node.textContent = message;
  node.className = `toast show${kind === 'err' ? ' err' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.className = 'toast';
  }, 3600);
}

export function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(queryPart || ''));
  return { segments, params, path: segments[0] || 'panel', id: segments[1] || null };
}

const STATUS = {
  operativo_verificado: { label: 'Operativo verificado', cls: 'ok' },
  parcial: { label: 'Parcial', cls: 'pend' },
  bloqueado_por_dependencia_externa: { label: 'Bloqueado por dependencia', cls: 'bad' },
  implementado_no_probado: { label: 'Sin pruebas', cls: '' },
  en_pruebas: { label: 'En pruebas', cls: 'pend' },
  completado: { label: 'Completado', cls: 'ok' },
  error: { label: 'Error', cls: 'bad' },
  rechazado: { label: 'Rechazado', cls: 'bad' },
  pendiente: { label: 'Pendiente', cls: 'pend' },
  aprobado: { label: 'Aprobado', cls: 'ok' },
  rechazado_revision: { label: 'Rechazado', cls: 'bad' },
  requiere_datos: { label: 'Requiere datos', cls: 'pend' },
};

export function statusPill(status, extra = '') {
  const info = STATUS[status] || { label: status || '—', cls: '' };
  return `<span class="pill ${info.cls}"><span class="dot"></span>${esc(info.label)}${extra ? ` · ${esc(extra)}` : ''}</span>`;
}

export function priorityPill(priority) {
  return `<span class="pill gold">${esc(priority)}</span>`;
}

export function renderResult(output, { agent, meta = '' } = {}) {
  if (!output) return '';
  const findings = (output.findings || [])
    .map((f) => `<div class="finding"><b>${esc(f.title)}</b><span>${esc(f.detail)}</span>${f.basis ? `<div class="tiny muted">${esc(f.basis)}</div>` : ''}</div>`)
    .join('');
  const citations = (output.citations || [])
    .map(
      (c) => `<div class="cite"><span class="ref">${esc(c.reference)}${c.detail ? `<div class="tiny muted">${esc(c.detail)}</div>` : ''}</span>${
        c.status === 'verificada' ? '<span class="pill ok">Verificada</span>' : c.status === 'sin_fuente' ? '<span class="pill bad">Sin fuente</span>' : '<span class="pill pend">No verificada</span>'
      }</div>`
    )
    .join('');
  const warnings = (output.warnings || []).map((w) => `<li>${esc(w)}</li>`).join('');
  const steps = (output.next_steps || []).map((s, i) => `<li><span class="n">${i + 1}</span><span>${esc(s)}</span></li>`).join('');
  return `
    <div class="result">
      <h3>${esc(agent?.display_name || 'Resultado')} ${statusPill(output.status || 'completado')} ${meta ? `<span class="tiny muted">${esc(meta)}</span>` : ''}</h3>
      <p class="summary">${esc(output.summary)}</p>
      ${findings ? `<h4 class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em;margin-bottom:8px">Hallazgos</h4>${findings}` : ''}
      ${citations ? `<h4 class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em;margin:16px 0 4px">Citas</h4>${citations}` : ''}
      ${warnings ? `<h4 class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em;margin:16px 0 6px">Advertencias</h4><ul class="warn-list">${warnings}</ul>` : ''}
      ${steps ? `<h4 class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em;margin:16px 0 6px">Siguientes pasos</h4><ul class="steps">${steps}</ul>` : ''}
      ${output.draft ? `<h4 class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em;margin:16px 0 6px">Borrador</h4><pre class="draft">${esc(output.draft)}</pre>` : ''}
      ${Array.isArray(output.tasks_created) && output.tasks_created.length ? `<h4 class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em;margin:16px 0 6px">Tareas creadas</h4><ul class="steps">${output.tasks_created.map((t) => `<li><span class="n">✓</span><span>${esc(t.title)} ${t.due_date ? `· vence ${esc(t.due_date)}` : ''}</span></li>`).join('')}</ul>` : ''}
      ${Array.isArray(output.items) && output.items.length ? `<h4 class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em;margin:16px 0 6px">Agenda</h4><ul class="steps">${output.items.map((t) => `<li><span class="n">•</span><span>${esc(t.due_date)} · ${esc(t.title)}</span></li>`).join('')}</ul>` : ''}
    </div>`;
}

export function matterOptions(selected = '') {
  return MATTERS.map((m) => `<option value="${esc(m)}"${m === selected ? ' selected' : ''}>${esc(m)}</option>`).join('');
}

export function emptyState(text) {
  return `<div class="empty">${esc(text)}</div>`;
}
