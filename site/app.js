import { api, esc, initials, parseRoute, toast } from './lib.js';
import { views } from './views.js';

const state = {
  me: null,
  org: null,
  authMode: 'login',
  redirect: null,
  agents: [],
  groups: {},
  lastOrchestration: null,
  lastAgentRun: null,
  lastDocResult: null,
  lastDeadline: null,
};

/* ---------------- Tema ---------------- */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const dark = theme === 'dark';
  const sun = document.getElementById('iconSun');
  const moon = document.getElementById('iconMoon');
  const label = document.getElementById('themeLabel');
  if (sun) sun.style.display = dark ? 'none' : 'block';
  if (moon) moon.style.display = dark ? 'block' : 'none';
  if (label) label.textContent = dark ? 'Diurno' : 'Nocturno';
  try {
    localStorage.setItem('lexia-theme', theme);
  } catch {
    /* almacenamiento no disponible */
  }
}

function setupTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem('lexia-theme');
  } catch {
    saved = null;
  }
  applyTheme(saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
}

/* ---------------- Sesión ---------------- */
async function refreshMe() {
  try {
    const data = await api('/auth/me');
    state.me = data.user;
    state.org = data.org;
    state.me.permissions = data.permissions;
  } catch {
    state.me = null;
    state.org = null;
  }
  updateChrome();
}

function updateChrome() {
  const chip = document.getElementById('userChip');
  const side = document.getElementById('sideNav');
  const orgName = document.getElementById('orgName');
  if (state.me) {
    chip.hidden = false;
    side.hidden = false;
    document.getElementById('userName').textContent = state.me.name;
    document.getElementById('userRole').textContent = state.me.role;
    document.getElementById('userInitial').textContent = initials(state.me.name);
    orgName.textContent = state.org?.name || '';
  } else {
    chip.hidden = true;
    side.hidden = true;
    orgName.textContent = '';
  }
}

/* ---------------- Router ---------------- */
function markNav(path) {
  document.querySelectorAll('[data-nav]').forEach((link) => {
    link.classList.toggle('active', link.dataset.nav === path);
  });
}

async function render() {
  const route = parseRoute();
  document.body.classList.toggle('auth-mode', !state.me);
  if (!state.me && route.path !== 'acceso') {
    state.redirect = location.hash;
    location.hash = '#/acceso';
    return;
  }
  if (state.me && route.path === 'acceso') {
    const target = state.redirect || '#/panel';
    state.redirect = null;
    location.hash = target;
    return;
  }
  const view = views[route.path] || views.panel;
  try {
    const html = await view(state, route);
    document.getElementById('view').innerHTML = html;
    markNav(route.path);
    if (route.path !== 'acceso') window.scrollTo({ top: 0 });
  } catch (error) {
    if (error.status === 401) {
      state.me = null;
      updateChrome();
      location.hash = '#/acceso';
      return;
    }
    document.getElementById('view').innerHTML = `<div class="card"><h2>No se pudo cargar la vista</h2><p class="muted">${esc(error.message)}</p><div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-action="reload">Reintentar</button></div></div>`;
  }
}

/* ---------------- Utilidades de formularios ---------------- */
function readForm(form) {
  const data = {};
  for (const field of form.elements) {
    if (!field.name) continue;
    if (field.type === 'checkbox') data[field.name] = field.checked;
    else data[field.name] = field.value;
  }
  return data;
}

function setBusy(button, busy, text) {
  if (!button) return;
  if (busy) {
    button.dataset.label = button.textContent;
    button.disabled = true;
    button.textContent = text || 'Procesando…';
  } else {
    button.disabled = false;
    if (button.dataset.label) button.textContent = button.dataset.label;
  }
}

async function handleForm(form) {
  const kind = form.dataset.form;
  const data = readForm(form);
  const submit = form.querySelector('button[type=submit]');
  try {
    if (kind === 'login') {
      setBusy(submit, true);
      await api('/auth/login', { method: 'POST', body: { email: data.email, password: data.password } });
      await refreshMe();
      toast('Sesión iniciada.');
      const target = state.redirect || '#/panel';
      state.redirect = null;
      location.hash = target;
      return;
    }
    if (kind === 'register') {
      setBusy(submit, true);
      await api('/auth/register', {
        method: 'POST',
        body: { orgName: data.orgName, name: data.name, email: data.email, password: data.password },
      });
      await refreshMe();
      toast('Espacio creado. Ya puede cargar fuentes y expedientes.');
      const target = state.redirect || '#/panel';
      state.redirect = null;
      location.hash = target;
      return;
    }
    if (kind === 'orchestrate') {
      setBusy(submit, true, 'Ejecutando plan…');
      const result = await api('/orchestrator/run', {
        method: 'POST',
        body: { query: data.query, matter: data.matter || null, case_id: data.case_id || null },
      });
      state.lastOrchestration = result;
      toast(`Plan ejecutado: ${result.verification.verified}/${result.verification.total} citas verificadas.`);
      await render();
      return;
    }
    if (kind === 'agent-run') {
      const agentId = form.dataset.agent;
      let agent = state.agents.find((a) => a.agent_id === agentId);
      if (!agent) agent = (await api(`/agents/${agentId}`)).agent;
      const input = {};
      for (const [key, schema] of Object.entries(agent.input_schema.properties)) {
        const field = form.elements[key];
        if (!field) continue;
        if (schema.type === 'boolean') {
          input[key] = Boolean(field.checked);
          continue;
        }
        const raw = String(field.value || '').trim();
        if (raw === '') continue;
        input[key] = schema.type === 'number' || schema.type === 'integer' ? Number(raw) : raw;
      }
      setBusy(submit, true, 'Ejecutando…');
      const result = await api(`/agents/${agentId}/run`, { method: 'POST', body: { input } });
      state.lastAgentRun = { agent, ...result };
      toast(result.review ? 'Resultado generado y enviado a revisión humana.' : 'Ejecución completada.');
      await render();
      return;
    }
    if (kind === 'case-create') {
      setBusy(submit, true);
      const created = await api('/cases', { method: 'POST', body: data });
      toast('Expediente creado.');
      location.hash = `#/expedientes/${created.id}`;
      return;
    }
    if (kind === 'case-edit') {
      setBusy(submit, true);
      await api(`/cases/${form.dataset.id}`, { method: 'PATCH', body: data });
      toast('Expediente actualizado.');
      await render();
      return;
    }
    if (kind === 'case-search' || kind === 'source-search') {
      const base = kind === 'case-search' ? '#/expedientes' : '#/fuentes';
      location.hash = `${base}?q=${encodeURIComponent(data.q || '')}`;
      return;
    }
    if (kind === 'doc-create') {
      setBusy(submit, true);
      await api('/documents', { method: 'POST', body: data });
      toast('Documento cargado.');
      state.lastDocResult = null;
      await render();
      return;
    }
    if (kind === 'source-create') {
      setBusy(submit, true);
      await api('/sources', { method: 'POST', body: data });
      toast('Fuente agregada al corpus.');
      await render();
      return;
    }
    if (kind === 'task-create') {
      setBusy(submit, true);
      await api('/tasks', { method: 'POST', body: data });
      toast('Tarea creada.');
      await render();
      return;
    }
    if (kind === 'deadline-create') {
      setBusy(submit, true);
      const result = await api('/deadlines', {
        method: 'POST',
        body: {
          start_date: data.start_date,
          days: Number(data.days),
          business_days: Boolean(data.business_days),
          rule: data.rule,
          case_id: data.case_id || null,
        },
      });
      state.lastDeadline = result;
      toast(`Vencimiento calculado: ${result.due_date}.`);
      await render();
      return;
    }
    if (kind === 'member-create') {
      setBusy(submit, true);
      await api('/org/members', { method: 'POST', body: data });
      toast('Usuario creado.');
      await render();
      return;
    }
    if (kind === 'holiday-create') {
      setBusy(submit, true);
      await api('/org/holidays', { method: 'POST', body: data });
      toast('Feriado agregado.');
      await render();
      return;
    }
    if (kind === 'password') {
      setBusy(submit, true);
      await api('/auth/password', { method: 'POST', body: { current: data.current, next: data.next } });
      form.reset();
      toast('Contraseña actualizada. Las otras sesiones se cerraron.');
      return;
    }
  } catch (error) {
    toast(error.message, 'err');
    if (error.status === 401) {
      state.me = null;
      updateChrome();
      location.hash = '#/acceso';
    }
  } finally {
    setBusy(submit, false);
  }
}

async function handleAction(element) {
  const action = element.dataset.action;
  try {
    if (action === 'logout') {
      await api('/auth/logout', { method: 'POST', body: {} });
      state.me = null;
      updateChrome();
      location.hash = '#/acceso';
      return;
    }
    if (action === 'reload') {
      await render();
      return;
    }
    if (action === 'auth-mode') {
      state.authMode = element.dataset.mode;
      await render();
      return;
    }
    if (action === 'selftest') {
      if (!confirm('Se ejecutarán las pruebas de aceptación de los 54 agentes. ¿Continuar?')) return;
      setBusy(element, true, 'Ejecutando pruebas…');
      const result = await api('/agents/selftest', { method: 'POST', body: {} });
      toast(`${result.verified} agentes verificados · ${result.partial} parciales · ${result.blocked} bloqueados.`);
      await render();
      return;
    }
    if (action === 'focus-create') {
      const target = document.getElementById(element.dataset.target);
      if (target) {
        target.hidden = false;
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        target.querySelector('input')?.focus();
      }
      return;
    }
    if (action === 'delete-case') {
      if (!confirm('¿Eliminar el expediente? Solo se elimina si no tiene documentos, tareas ni plazos.')) return;
      await api(`/cases/${element.dataset.id}`, { method: 'DELETE' });
      toast('Expediente eliminado.');
      location.hash = '#/expedientes';
      return;
    }
    if (action === 'delete-doc') {
      if (!confirm('¿Eliminar el documento?')) return;
      await api(`/documents/${element.dataset.id}`, { method: 'DELETE' });
      toast('Documento eliminado.');
      await render();
      return;
    }
    if (action === 'delete-source') {
      if (!confirm('¿Eliminar la fuente del corpus?')) return;
      await api(`/sources/${element.dataset.id}`, { method: 'DELETE' });
      toast('Fuente eliminada.');
      await render();
      return;
    }
    if (action === 'delete-task') {
      if (!confirm('¿Eliminar la tarea?')) return;
      await api(`/tasks/${element.dataset.id}`, { method: 'DELETE' });
      toast('Tarea eliminada.');
      await render();
      return;
    }
    if (action === 'delete-deadline') {
      if (!confirm('¿Eliminar el plazo?')) return;
      await api(`/deadlines/${element.dataset.id}`, { method: 'DELETE' });
      toast('Plazo eliminado.');
      await render();
      return;
    }
    if (action === 'delete-holiday') {
      await api(`/org/holidays/${element.dataset.id}`, { method: 'DELETE' });
      toast('Feriado eliminado.');
      await render();
      return;
    }
    if (action === 'toggle-task') {
      const next = element.dataset.status === 'completada' ? 'pendiente' : 'completada';
      await api(`/tasks/${element.dataset.id}`, { method: 'PATCH', body: { status: next } });
      await render();
      return;
    }
    if (action === 'verify-source') {
      await api(`/sources/${element.dataset.id}`, {
        method: 'PATCH',
        body: { validity: 'vigente', checked_at: new Date().toISOString().slice(0, 10) },
      });
      toast('Fuente marcada como vigente con fecha de verificación.');
      await render();
      return;
    }
    if (action === 'doc-agent') {
      setBusy(element, true, 'Ejecutando…');
      const result = await api(`/agents/${element.dataset.agent}/run`, {
        method: 'POST',
        body: { input: { document_id: element.dataset.doc } },
      });
      const names = {
        'document-summarization': 'Resumen documental',
        'document-classification': 'Clasificación documental',
        'document-extraction': 'Extracción de campos',
      };
      state.lastDocResult = { output: result.output, agent: { display_name: names[element.dataset.agent] || element.dataset.agent }, documentName: element.dataset.name };
      toast('Análisis documental completado.');
      await render();
      return;
    }
    if (action === 'decide-review') {
      const note = document.getElementById(`note-${element.dataset.id}`)?.value || '';
      await api(`/reviews/${element.dataset.id}/decide`, {
        method: 'POST',
        body: { decision: element.dataset.decision, note },
      });
      toast(element.dataset.decision === 'aprobado' ? 'Revisión aprobada.' : 'Revisión rechazada.');
      await render();
      return;
    }
  } catch (error) {
    toast(error.message, 'err');
    if (error.status === 401) {
      state.me = null;
      updateChrome();
      location.hash = '#/acceso';
    }
  } finally {
    if (element.tagName === 'BUTTON') setBusy(element, false);
  }
}

function filterAgents() {
  const search = (document.getElementById('agentSearch')?.value || '').trim().toLowerCase();
  const group = document.getElementById('agentGroup')?.value || '';
  const status = document.getElementById('agentStatus')?.value || '';
  let visible = 0;
  document.querySelectorAll('[data-agent-card]').forEach((card) => {
    const matches =
      (!search || card.dataset.search.includes(search)) &&
      (!group || card.dataset.group === group) &&
      (!status || card.dataset.status === status);
    card.style.display = matches ? '' : 'none';
    if (matches) visible += 1;
  });
  const empty = document.getElementById('agentEmpty');
  if (empty) empty.hidden = visible > 0;
}

/* ---------------- Eventos globales ---------------- */
document.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  await handleForm(form);
});

document.addEventListener('click', async (event) => {
  const actionEl = event.target.closest('[data-action]');
  if (actionEl && actionEl.tagName !== 'SELECT') {
    event.preventDefault();
    await handleAction(actionEl);
  }
});

document.addEventListener('change', async (event) => {
  const fileInput = event.target.closest('[data-read-into]');
  if (fileInput && fileInput.files?.[0]) {
    const file = fileInput.files[0];
    const target = document.getElementById(fileInput.dataset.readInto);
    const nameInput = fileInput.closest('form')?.querySelector('input[name="name"]');
    try {
      const text = await file.text();
      if (target) target.value = text;
      if (nameInput && !nameInput.value) nameInput.value = file.name;
      toast(`Archivo cargado: ${file.name}`);
    } catch {
      toast('No se pudo leer el archivo.', 'err');
    }
    return;
  }
  const roleSelect = event.target.closest('select[data-action="member-role"]');
  if (roleSelect) {
    try {
      await api(`/org/members/${roleSelect.dataset.id}`, { method: 'PATCH', body: { role: roleSelect.value } });
      toast('Rol actualizado.');
      await render();
    } catch (error) {
      toast(error.message, 'err');
    }
  }
});

document.addEventListener('input', (event) => {
  if (event.target.matches('[data-filter-agents]')) filterAgents();
});

document.getElementById('themeToggle')?.addEventListener('click', () => {
  applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
});

window.addEventListener('hashchange', () => {
  render();
});

/* ---------------- Arranque ---------------- */
setupTheme();
await refreshMe();
await render();
