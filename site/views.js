import {
  api,
  emptyState,
  esc,
  fmtDate,
  icon,
  initials,
  matterOptions,
  priorityPill,
  renderResult,
  statusPill,
} from './lib.js';

function pageHead(kicker, title, description, actions = '') {
  return `<div class="page-head"><div><div class="kicker">${esc(kicker)}</div><h1>${esc(title)}</h1>${description ? `<p>${esc(description)}</p>` : ''}</div><div class="row">${actions}</div></div>`;
}

function caseOptions(cases, selected = '', includeEmpty = true) {
  return `${includeEmpty ? '<option value="">Sin expediente</option>' : ''}${cases
    .map((c) => `<option value="${esc(c.id)}"${c.id === selected ? ' selected' : ''}>${esc(c.code)} · ${esc(c.title)}</option>`)
    .join('')}`;
}

function authView(state) {
  const mode = state.authMode || 'login';
  return `
  <div class="auth">
    <div class="auth-media">
      <img src="assets/hero-palacio.jpg" alt="Palacio de justicia al crepúsculo">
      <div class="auth-quote">
        <h2>El derecho paraguayo, respondido con trazabilidad.</h2>
        <p>54 agentes jurídicos sobre un núcleo compartido: corpus autorizado, citas verificables, revisión humana y auditoría de cada ejecución.</p>
      </div>
    </div>
    <div class="auth-panel">
      <div class="auth-box">
        <a class="brand" href="/">
          <span class="seal">${icon('scales')}</span>
          <span><b>LEXIA AI</b><small>Derecho paraguayo · Asunción</small></span>
        </a>
        <h1>${mode === 'login' ? 'Acceso profesional' : 'Crear un espacio'}</h1>
        <p>${mode === 'login' ? 'Ingrese a su espacio de trabajo jurídico.' : 'Cada espacio mantiene sus expedientes, documentos y ejecuciones aislados.'}</p>
        <div class="auth-tabs" role="tablist">
          <button type="button" class="${mode === 'login' ? 'active' : ''}" data-action="auth-mode" data-mode="login">Iniciar sesión</button>
          <button type="button" class="${mode === 'register' ? 'active' : ''}" data-action="auth-mode" data-mode="register">Crear espacio</button>
        </div>
        ${
          mode === 'login'
            ? `<form data-form="login">
                <div class="field"><label for="loginEmail">Correo electrónico</label><input id="loginEmail" name="email" type="email" autocomplete="username" required></div>
                <div class="field"><label for="loginPassword">Contraseña</label><input id="loginPassword" name="password" type="password" autocomplete="current-password" required></div>
                <div class="form-actions"><button class="btn btn-gold" type="submit">${icon('arrow', 'ic-sm')} Entrar</button></div>
              </form>`
            : `<form data-form="register">
                <div class="field"><label for="regOrg">Nombre del despacho <span class="req">*</span></label><input id="regOrg" name="orgName" type="text" required maxlength="120" placeholder="Estudio Jurídico Asunción"></div>
                <div class="field"><label for="regName">Nombre y apellido <span class="req">*</span></label><input id="regName" name="name" type="text" required maxlength="120"></div>
                <div class="field"><label for="regEmail">Correo electrónico <span class="req">*</span></label><input id="regEmail" name="email" type="email" autocomplete="username" required></div>
                <div class="field"><label for="regPassword">Contraseña (mínimo 10 caracteres) <span class="req">*</span></label><input id="regPassword" name="password" type="password" autocomplete="new-password" minlength="10" required></div>
                <div class="form-actions"><button class="btn btn-gold" type="submit">${icon('plus', 'ic-sm')} Crear espacio</button></div>
              </form>`
        }
        <p class="auth-note">El motor funciona de forma local: los documentos no se envían a proveedores externos. Los resultados son asistencia de trabajo y requieren revisión profesional. <a href="/">Volver a la portada</a>.</p>
      </div>
    </div>
  </div>`;
}

async function panelView(state) {
  const [analytics, statusData, history, reviews] = await Promise.all([
    api('/analytics'),
    api('/agents/status'),
    api('/orchestrator/history?limit=5'),
    api('/reviews'),
  ]);
  const c = analytics.counts;
  const s = statusData.summary;
  return `
    ${pageHead('Panel', `Buen día, ${state.me.name.split(' ')[0]}`, 'Estado del espacio, del catálogo de agentes y de las revisiones pendientes.', `<a class="btn btn-gold btn-sm" href="#/consulta">${icon('chat', 'ic-sm')} Nueva consulta</a><a class="btn btn-ghost btn-sm" href="#/documentos">${icon('plus', 'ic-sm')} Cargar documento</a>`)}
    <div class="grid grid-4">
      <div class="stat"><b>${c.cases}</b><span>Expedientes</span></div>
      <div class="stat"><b>${c.documents}</b><span>Documentos</span></div>
      <div class="stat"><b>${c.sources}</b><span>Fuentes en el corpus</span></div>
      <div class="stat"><b>${c.runs}</b><span>Ejecuciones de agentes</span></div>
      <div class="stat ${c.pending_reviews ? 'warn' : ''}"><b>${c.pending_reviews}</b><span>Revisiones pendientes</span></div>
      <div class="stat ${c.overdue_tasks ? 'warn' : ''}"><b>${c.overdue_tasks}</b><span>Tareas vencidas</span></div>
      <div class="stat"><b>${s.operativo_verificado}</b><span>Agentes verificados de ${s.total}</span></div>
      <div class="stat"><b>${c.new_leads}</b><span>Consultas del sitio público</span></div>
    </div>
    <div class="split" style="margin-top:18px">
      <div class="stack">
        <section class="card">
          <div class="row"><h3>Catálogo de agentes</h3><span class="spacer"></span><a class="btn btn-ghost btn-sm" href="#/agentes">Ver los 54</a></div>
          <p class="small muted" style="margin:6px 0 14px">El estado se calcula desde las pruebas de aceptación de cada perfil, no se escribe a mano.</p>
          <div class="row" style="gap:18px">
            <div><span class="pill ok"><span class="dot"></span>${s.operativo_verificado} verificados</span></div>
            <div><span class="pill pend"><span class="dot"></span>${s.parcial} parciales</span></div>
            <div><span class="pill bad"><span class="dot"></span>${s.bloqueado} bloqueados</span></div>
            <div><span class="pill"><span class="dot"></span>${s.sin_pruebas} sin pruebas</span></div>
          </div>
          <div class="row" style="margin-top:16px">
            <a class="btn btn-ghost btn-sm" href="#/agentes">Abrir catálogo</a>
            ${state.me.permissions.can_admin ? `<button class="btn btn-ghost btn-sm" type="button" data-action="selftest">${icon('play', 'ic-sm')} Reejecutar pruebas</button>` : ''}
          </div>
        </section>
        <section class="card">
          <h3>Consultas recientes</h3>
          ${
            history.items.length
              ? `<div class="list" style="margin-top:10px">${history.items
                  .map(
                    (h) => `<div class="item"><div class="grow"><b>${esc(h.query)}</b><p>${esc(h.matter)} · ${fmtDate(h.created_at, true)} · ${h.verified}/${h.total} citas verificadas</p></div><a class="btn btn-ghost btn-sm" href="#/consulta/${esc(h.id)}">Abrir</a></div>`
                  )
                  .join('')}</div>`
              : emptyState('Todavía no hay consultas en este espacio.')
          }
        </section>
      </div>
      <div class="stack">
        <section class="card">
          <h3>Revisión humana</h3>
          ${
            reviews.pending.length
              ? `<div class="list" style="margin-top:10px">${reviews.pending
                  .map(
                    (r) => `<div class="item"><div class="grow"><b>${esc(r.agent_id)}</b><p>Solicitada por ${esc(r.requested_by_name || '—')} · ${fmtDate(r.created_at, true)}</p></div><a class="btn btn-gold btn-sm" href="#/revision">Revisar</a></div>`
                  )
                  .join('')}</div>`
              : emptyState('No hay resultados esperando aprobación.')
          }
        </section>
        <section class="card">
          <h3>Actividad de agentes</h3>
          ${
            analytics.by_agent.length
              ? `<div class="list" style="margin-top:10px">${analytics.by_agent
                  .slice(0, 6)
                  .map((a) => `<div class="item"><div class="grow"><b>${esc(a.agent_id)}</b><p>${a.ok} correctas de ${a.total} ejecuciones</p></div></div>`)
                  .join('')}</div>`
              : emptyState('Sin ejecuciones registradas.')
          }
        </section>
      </div>
    </div>`;
}

async function consultaView(state, route) {
  const [cases, history] = await Promise.all([api('/cases'), api('/orchestrator/history?limit=8')]);
  let detail = null;
  if (route.id) detail = await api(`/orchestrator/${route.id}`);
  else if (state.lastOrchestration) detail = state.lastOrchestration;
  const prefill = route.params.q || '';
  return `
    ${pageHead('Consulta jurídica', 'Investigar, verificar y dejar rastro', 'El orquestador selecciona los módulos necesarios y cada cita se contrasta con el corpus de su organización.', `<a class="btn btn-ghost btn-sm" href="#/fuentes">${icon('book', 'ic-sm')} Cargar fuentes</a>`)}
    <div class="split">
      <div class="stack">
        <section class="card">
          <form data-form="orchestrate">
            <div class="field">
              <label for="query">Consulta <span class="req">*</span></label>
              <textarea id="query" name="query" class="tall" required minlength="5" maxlength="4000" placeholder="Ej.: ¿Cuáles son los requisitos y plazos para contestar una demanda ordinaria?">${esc(prefill)}</textarea>
              <div class="hint">Se ejecuta sobre el corpus autorizado de su organización. Si no hay evidencia suficiente, el sistema lo dirá.</div>
            </div>
            <div class="form-grid">
              <div class="field"><label for="matter">Materia</label><select id="matter" name="matter"><option value="">Detección automática</option>${matterOptions()}</select></div>
              <div class="field"><label for="caseId">Expediente (opcional)</label><select id="caseId" name="case_id">${caseOptions(cases.items)}</select></div>
            </div>
            <div class="form-actions"><button class="btn btn-gold" type="submit">${icon('search', 'ic-sm')} Ejecutar consulta</button><span class="tiny muted">Máximo 8 módulos por consulta.</span></div>
          </form>
        </section>
        ${detail ? orchestrationResult(detail, state) : state.lastOrchestrationError ? `<div class="card"><p class="muted">${esc(state.lastOrchestrationError)}</p></div>` : ''}
      </div>
      <aside class="card">
        <h3>Historial</h3>
        ${
          history.items.length
            ? `<div class="list" style="margin-top:10px">${history.items
                .map(
                  (h) => `<div class="item"><div class="grow"><b>${esc(h.query)}</b><p>${esc(h.matter)} · ${fmtDate(h.created_at)} · ${h.verified}/${h.total} citas</p></div><a class="btn btn-ghost btn-sm" href="#/consulta/${esc(h.id)}">Abrir</a></div>`
                )
                .join('')}</div>`
            : emptyState('Sin consultas previas.')
        }
      </aside>
    </div>`;
}

function orchestrationResult(detail, state) {
  const runs = detail.runs
    .map((run) => {
      const output = run.output;
      const body = output
        ? renderResult(output, { agent: { display_name: run.display_name }, meta: run.run_id ? `ejecución ${run.run_id}` : '' })
        : `<p class="small muted">${esc(run.detail || run.error?.message || 'Sin resultado.')}</p>`;
      return `<details class="plan" ${run.status === 'completado' ? '' : 'open'}>
        <summary>${statusPill(run.status)} <span>${esc(run.display_name || run.agent_id)}</span></summary>
        ${body}
      </details>`;
    })
    .join('');
  const citations = (detail.citations || [])
    .map(
      (c) => `<div class="cite"><span class="ref">${esc(c.reference)}${c.detail ? `<div class="tiny muted">${esc(c.detail)}</div>` : ''}</span>${
        c.status === 'verificada' ? '<span class="pill ok">Verificada</span>' : '<span class="pill pend">No verificada</span>'
      }</div>`
    )
    .join('');
  return `
    <section class="result" style="margin-top:0">
      <h3>Consulta ${detail.risk?.high ? '<span class="pill pend"><span class="dot"></span>Riesgo alto · revisión humana</span>' : '<span class="pill ok"><span class="dot"></span>Riesgo ordinario</span>'}</h3>
      <p class="summary">${esc(detail.query)}</p>
      <div class="row" style="margin-bottom:10px">
        <span class="pill gold">Materia: ${esc(detail.matter)}</span>
        <span class="pill">${detail.verification.verified}/${detail.verification.total} citas verificadas</span>
        ${detail.review ? `<a class="pill pend" href="#/revision">Revisión pendiente</a>` : ''}
        <span class="spacer"></span>
        <span class="tiny muted">${fmtDate(detail.created_at, true)}</span>
      </div>
      ${detail.warnings?.length ? `<ul class="warn-list" style="margin-bottom:14px">${detail.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
      ${citations ? `<h4 class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em;margin:12px 0 4px">Citas consolidadas</h4>${citations}` : ''}
      <h4 class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em;margin:16px 0 8px">Plan ejecutado</h4>
      ${runs}
      ${
        detail.next_steps?.length
          ? `<h4 class="tiny muted" style="text-transform:uppercase;letter-spacing:.12em;margin:16px 0 6px">Siguientes pasos</h4><ul class="steps">${detail.next_steps
              .map((s, i) => `<li><span class="n">${i + 1}</span><span>${esc(s)}</span></li>`)
              .join('')}</ul>`
          : ''
      }
    </section>`;
}

async function agentesView(state, route) {
  const data = await api('/agents');
  state.agents = data.agents;
  state.groups = data.groups;
  const groups = Object.entries(data.groups);
  const counts = data.agents.reduce(
    (acc, a) => {
      acc.total += 1;
      acc[a.status_info.status] = (acc[a.status_info.status] || 0) + 1;
      return acc;
    },
    { total: 0 }
  );
  return `
    ${pageHead('Catálogo', '54 agentes jurídicos, un núcleo compartido', 'Cada perfil declara su contrato, herramientas permitidas, nivel de autonomía y pruebas de aceptación. El estado se calcula desde esas pruebas.', `<button class="btn btn-ghost btn-sm" type="button" data-action="selftest">${icon('play', 'ic-sm')} Reejecutar pruebas</button>`)}
    <div class="row" style="margin-bottom:14px">
      <span class="pill ok"><span class="dot"></span>${counts.operativo_verificado || 0} verificados</span>
      <span class="pill pend"><span class="dot"></span>${counts.parcial || 0} parciales</span>
      <span class="pill bad"><span class="dot"></span>${counts.bloqueado_por_dependencia_externa || 0} bloqueados</span>
      <span class="pill"><span class="dot"></span>${counts.implementado_no_probado || 0} sin pruebas</span>
    </div>
    <div class="filters">
      <input type="search" id="agentSearch" placeholder="Buscar por nombre, función o materia" data-filter-agents>
      <select id="agentGroup" data-filter-agents><option value="">Todos los grupos</option>${groups
        .map(([id, name]) => `<option value="${id}">${id}. ${esc(name)}</option>`)
        .join('')}</select>
      <select id="agentStatus" data-filter-agents>
        <option value="">Todos los estados</option>
        <option value="operativo_verificado">Operativo verificado</option>
        <option value="parcial">Parcial</option>
        <option value="bloqueado_por_dependencia_externa">Bloqueado</option>
        <option value="implementado_no_probado">Sin pruebas</option>
      </select>
    </div>
    <div class="agent-grid" id="agentGrid">
      ${data.agents
        .map(
          (agent) => `<a class="agent-card" href="#/agentes/${esc(agent.agent_id)}" data-agent-card data-search="${esc(
            `${agent.name} ${agent.display_name} ${agent.description} ${agent.practice_areas.join(' ')}`
          ).toLowerCase()}" data-group="${agent.group}" data-status="${esc(agent.status_info.status)}">
            <div class="top"><div><span class="tag">${esc(agent.category.split(',')[0])}</span><h3>${esc(agent.display_name)}</h3></div>${statusPill(agent.status_info.status)}</div>
            <p>${esc(agent.description)}</p>
            <div class="meta">${priorityPill(agent.priority)}${agent.human_approval_required ? '<span class="pill pend">Revisión humana</span>' : ''}${agent.status_info.total ? `<span class="pill">${agent.status_info.passed}/${agent.status_info.total} pruebas</span>` : ''}</div>
            <div class="foot"><span class="tiny muted">${esc(agent.name)}</span><span class="btn btn-ghost btn-sm">Abrir ficha</span></div>
          </a>`
        )
        .join('')}
    </div>
    <p class="empty" id="agentEmpty" hidden>No hay agentes que coincidan con el filtro.</p>`;
}

function agentRunForm(agent, route) {
  const required = new Set(agent.input_schema.required || []);
  const fields = Object.entries(agent.input_schema.properties)
    .map(([key, schema]) => {
      const label = `${esc(schema.title || key)}${required.has(key) ? ' <span class="req">*</span>' : ''}`;
      const prefill = key === 'query' || key === 'text' || key === 'facts' ? route.params.q || '' : key === 'case_id' ? route.params.case_id || '' : '';
      let control;
      if (schema.type === 'boolean') {
        control = `<label class="check"><input type="checkbox" name="${esc(key)}" ${schema.title?.toLowerCase().includes('hábiles') ? 'checked' : ''}> ${esc(schema.title || key)}</label>`;
        return `<div class="field">${control}</div>`;
      }
      if (schema.enum) {
        control = `<select name="${esc(key)}" ${required.has(key) ? 'required' : ''}>${schema.enum.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select>`;
      } else if (schema.type === 'number' || schema.type === 'integer') {
        control = `<input type="number" name="${esc(key)}" ${required.has(key) ? 'required' : ''} min="${schema.minimum ?? 0}" max="${schema.maximum ?? ''}" step="1">`;
      } else if (key === 'start_date') {
        control = `<input type="date" name="start_date" required>`;
      } else if ((schema.maxLength || 0) > 200 || key === 'text' || key === 'facts') {
        control = `<textarea name="${esc(key)}" ${required.has(key) ? 'required' : ''} maxlength="${schema.maxLength || 20000}" placeholder="${esc(schema.title || '')}">${esc(prefill)}</textarea>`;
      } else {
        control = `<input type="text" name="${esc(key)}" ${required.has(key) ? 'required' : ''} maxlength="${schema.maxLength || 200}" value="${esc(prefill)}">`;
      }
      return `<div class="field"><label>${label}</label>${control}</div>`;
    })
    .join('');
  return `<form data-form="agent-run" data-agent="${esc(agent.agent_id)}">
    ${fields}
    <div class="form-actions"><button class="btn btn-gold" type="submit">${icon('play', 'ic-sm')} Ejecutar agente</button><span class="tiny muted">Timeout ${Math.round(agent.timeout_ms / 1000)} s · ${esc(agent.autonomy_level)}</span></div>
  </form>`;
}

async function agenteView(state, route) {
  const data = await api(`/agents/${route.id}`);
  const agent = data.agent;
  const last = state.lastAgentRun && state.lastAgentRun.agent.agent_id === agent.agent_id ? state.lastAgentRun : null;
  const tests = data.tests;
  return `
    <div class="row" style="margin-bottom:10px"><a class="btn btn-ghost btn-sm" href="#/agentes">← Volver al catálogo</a></div>
    ${pageHead(`Grupo ${agent.group} · ${agent.priority}`, agent.display_name, agent.description, statusPill(agent.status_info.status, agent.status_info.total ? `${agent.status_info.passed}/${agent.status_info.total} pruebas` : 'sin pruebas'))}
    <div class="detail-grid">
      <div class="stack">
        <section class="card">
          <h3>Ejecutar</h3>
          <p class="small muted" style="margin:4px 0 14px">Entrada validada por contrato. Las herramientas permitidas están en lista blanca.</p>
          ${agentRunForm(agent, route)}
        </section>
        ${last ? renderResult(last.output, { agent, meta: `ejecución ${last.run_id} · ${last.duration_ms} ms` }) : ''}
        <section class="card">
          <h3>Últimas ejecuciones</h3>
          ${
            data.runs.length
              ? `<div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Inicio</th><th>Estado</th><th>Usuario</th><th>Duración</th></tr></thead><tbody>${data.runs
                  .map(
                    (r) => `<tr><td>${fmtDate(r.started_at, true)}</td><td>${statusPill(r.status)}</td><td>${esc(r.user_name || '—')}</td><td>${r.duration_ms ?? '—'} ms</td></tr>`
                  )
                  .join('')}</tbody></table></div>`
              : emptyState('Este agente aún no se ejecutó en su organización.')
          }
        </section>
      </div>
      <aside class="stack">
        <section class="card contract">
          <h3>Contrato</h3>
          <dl>
            <dt>Identificador</dt><dd><code>${esc(agent.agent_id)}</code></dd>
            <dt>Catálogo</dt><dd>${esc(agent.catalog_ref)}</dd>
            <dt>Versión</dt><dd>${esc(agent.agent_version)} · ${esc(agent.updated_at)}</dd>
            <dt>Jurisdicción</dt><dd>${esc(agent.jurisdiction)}</dd>
            <dt>Materias</dt><dd>${esc(agent.practice_areas.join(', '))}</dd>
            <dt>Autonomía</dt><dd>${esc(agent.autonomy_level)}</dd>
            <dt>Aprobación</dt><dd>${agent.human_approval_required ? 'Revisión humana obligatoria' : 'No requiere aprobación previa'}</dd>
            <dt>Herramientas</dt><dd>${esc(agent.tools_allowed.join(', '))}</dd>
            <dt>Modelo</dt><dd>${esc(agent.model_policy.model)} · local, sin envío externo</dd>
            <dt>Límites</dt><dd>${agent.limits.max_input_chars} caracteres · ${agent.limits.max_sources} fuentes · ${agent.limits.max_steps} pasos</dd>
            <dt>Alcance</dt><dd>${esc(agent.tenant_scope)}</dd>
          </dl>
          ${agent.limitations ? `<p class="warn-list" style="margin-top:12px"><span>${esc(agent.limitations)}</span></p>` : ''}
          ${agent.external_dependency ? `<ul class="warn-list" style="margin-top:12px"><li>${esc(agent.external_dependency)}</li></ul>` : ''}
        </section>
        <section class="card">
          <h3>Pruebas de aceptación</h3>
          <p class="small muted" style="margin:4px 0 10px">${tests ? `${tests.passed}/${tests.total} superadas · ${fmtDate(tests.ran_at, true)}` : 'Sin ejecución registrada.'}</p>
          ${
            tests
              ? `<div class="list">${tests.results
                  .map(
                    (r) => `<div class="item"><div class="grow"><b>${esc(r.name)}</b><p>${esc(r.detail)}</p></div>${r.passed ? '<span class="pill ok">OK</span>' : '<span class="pill bad">Falla</span>'}</div>`
                  )
                  .join('')}</div>`
              : emptyState('Las pruebas se ejecutan al iniciar el servidor o desde el catálogo.')
          }
        </section>
      </aside>
    </div>`;
}

async function expedientesView(state, route) {
  const data = await api(`/cases?q=${encodeURIComponent(route.params.q || '')}`);
  return `
    ${pageHead('Expedientes', 'Gestión de causas', 'Cada expediente pertenece a su organización; documentos, tareas, plazos y ejecuciones quedan vinculados.', `<button class="btn btn-gold btn-sm" type="button" data-action="focus-create" data-target="caseCreate">${icon('plus', 'ic-sm')} Nuevo expediente</button>`)}
    <section class="card" id="caseCreate" hidden>
      <h3>Nuevo expediente</h3>
      <form data-form="case-create">
        <div class="form-grid">
          <div class="field"><label for="caseCode">Número de causa <span class="req">*</span></label><input id="caseCode" name="code" type="text" required maxlength="60" placeholder="123/2026"></div>
          <div class="field"><label for="caseTitle">Carátula <span class="req">*</span></label><input id="caseTitle" name="title" type="text" required maxlength="200" placeholder="Pérez c. Gómez s/ cobro de guaraníes"></div>
          <div class="field"><label for="caseMatter">Materia</label><select id="caseMatter" name="matter"><option value="">Sin materia</option>${matterOptions()}</select></div>
          <div class="field"><label for="caseCourt">Juzgado</label><input id="caseCourt" name="court" type="text" maxlength="160"></div>
          <div class="field"><label for="caseClient">Cliente</label><input id="caseClient" name="client" type="text" maxlength="160"></div>
          <div class="field"><label for="caseNotes">Observaciones</label><input id="caseNotes" name="notes" type="text" maxlength="4000"></div>
        </div>
        <div class="form-actions"><button class="btn btn-gold" type="submit">Crear expediente</button></div>
      </form>
    </section>
    <div class="filters">
      <form data-form="case-search" class="row" style="gap:8px"><input type="search" name="q" placeholder="Buscar por número, carátula o juzgado" value="${esc(route.params.q || '')}"><button class="btn btn-ghost btn-sm" type="submit">Buscar</button></form>
    </div>
    ${
      data.items.length
        ? `<div class="table-wrap"><table><thead><tr><th>Causa</th><th>Carátula</th><th>Materia</th><th>Estado</th><th>Docs</th><th>Tareas</th><th>Actualizado</th></tr></thead><tbody>${data.items
            .map(
              (c) => `<tr><td><a href="#/expedientes/${esc(c.id)}"><b>${esc(c.code)}</b></a></td><td>${esc(c.title)}<div class="tiny muted">${esc(c.court || '')}</div></td><td>${esc(c.matter || '—')}</td><td>${statusPill(c.status)}</td><td>${c.documents}</td><td>${c.open_tasks}</td><td>${fmtDate(c.updated_at)}</td></tr>`
            )
            .join('')}</tbody></table></div>`
        : emptyState('No hay expedientes todavía. Cree el primero.')
    }`;
}

async function expedienteView(state, route) {
  const data = await api(`/cases/${route.id}`);
  const c = data.case;
  return `
    <div class="row" style="margin-bottom:10px"><a class="btn btn-ghost btn-sm" href="#/expedientes">← Expedientes</a></div>
    ${pageHead(`Expediente ${c.code}`, c.title, `${c.matter || 'Sin materia'} · ${c.court || 'Juzgado no registrado'} · Cliente: ${c.client || '—'}`, statusPill(c.status))}
    <div class="detail-grid">
      <div class="stack">
        <section class="card">
          <h3>Datos del expediente</h3>
          <form data-form="case-edit" data-id="${esc(c.id)}">
            <div class="form-grid">
              <div class="field"><label>Carátula</label><input type="text" name="title" value="${esc(c.title)}" maxlength="200"></div>
              <div class="field"><label>Estado</label><select name="status">${['abierto', 'en_curso', 'suspendido', 'archivado', 'cerrado']
                .map((s) => `<option value="${s}"${c.status === s ? ' selected' : ''}>${s}</option>`)
                .join('')}</select></div>
              <div class="field"><label>Materia</label><select name="matter"><option value="">Sin materia</option>${matterOptions(c.matter || '')}</select></div>
              <div class="field"><label>Juzgado</label><input type="text" name="court" value="${esc(c.court || '')}" maxlength="160"></div>
              <div class="field"><label>Cliente</label><input type="text" name="client" value="${esc(c.client || '')}" maxlength="160"></div>
              <div class="field full"><label>Observaciones</label><textarea name="notes" maxlength="4000">${esc(c.notes || '')}</textarea></div>
            </div>
            <div class="form-actions"><button class="btn btn-gold btn-sm" type="submit">Guardar cambios</button></div>
          </form>
        </section>
        <section class="card">
          <div class="row"><h3>Documentos (${data.documents.length})</h3><span class="spacer"></span><a class="btn btn-ghost btn-sm" href="#/documentos?case_id=${esc(c.id)}">${icon('plus', 'ic-sm')} Cargar</a></div>
          ${
            data.documents.length
              ? `<div class="list" style="margin-top:10px">${data.documents
                  .map(
                    (d) => `<div class="item"><div class="grow"><b>${esc(d.name)}</b><p>${d.size} caracteres · ${d.pages} página(s) · ${fmtDate(d.created_at)}</p></div><a class="btn btn-ghost btn-sm" href="#/documentos?case_id=${esc(c.id)}">Ver</a></div>`
                  )
                  .join('')}</div>`
              : emptyState('Sin documentos cargados.')
          }
        </section>
        <section class="card">
          <h3>Plazos (${data.deadlines.length})</h3>
          ${
            data.deadlines.length
              ? `<div class="list" style="margin-top:10px">${data.deadlines
                  .map(
                    (d) => `<div class="item"><div class="grow"><b>${esc(d.rule)}</b><p>Vence ${fmtDate(d.due_date)} · ${d.days} ${d.business_days ? 'días hábiles' : 'días corridos'} · ${esc(d.rule_version)}</p></div><button class="btn btn-danger btn-sm" type="button" data-action="delete-deadline" data-id="${esc(d.id)}">Eliminar</button></div>`
                  )
                  .join('')}</div>`
              : emptyState('Sin plazos registrados.')
          }
          <form data-form="deadline-create" style="margin-top:14px">
            <input type="hidden" name="case_id" value="${esc(c.id)}">
            <div class="form-grid-3">
              <div class="field"><label>Inicio</label><input type="date" name="start_date" required></div>
              <div class="field"><label>Días</label><input type="number" name="days" min="1" max="365" value="5" required></div>
              <div class="field"><label>Regla</label><input type="text" name="rule" placeholder="Traslado de la demanda" required maxlength="300"></div>
            </div>
            <label class="check"><input type="checkbox" name="business_days" checked> Días hábiles (con feriados registrados)</label>
            <div class="form-actions"><button class="btn btn-ghost btn-sm" type="submit">Calcular y guardar</button></div>
          </form>
        </section>
      </div>
      <aside class="stack">
        <section class="card">
          <h3>Tareas (${data.tasks.length})</h3>
          ${
            data.tasks.length
              ? `<div class="list" style="margin-top:10px">${data.tasks
                  .map(
                    (t) => `<div class="item"><div class="grow"><b>${esc(t.title)}</b><p>${t.status} · vence ${fmtDate(t.due_date)}</p></div><button class="btn btn-ghost btn-sm" type="button" data-action="toggle-task" data-id="${esc(t.id)}" data-status="${t.status}">${t.status === 'completada' ? 'Reabrir' : 'Completar'}</button></div>`
                  )
                  .join('')}</div>`
              : emptyState('Sin tareas.')
          }
          <form data-form="task-create" style="margin-top:14px">
            <input type="hidden" name="case_id" value="${esc(c.id)}">
            <div class="field"><label>Título</label><input type="text" name="title" required maxlength="200"></div>
            <div class="form-grid"><div class="field"><label>Vence</label><input type="date" name="due_date"></div><div class="field"><label>Prioridad</label><select name="priority"><option value="media">Media</option><option value="alta">Alta</option><option value="baja">Baja</option></select></div></div>
            <div class="form-actions"><button class="btn btn-ghost btn-sm" type="submit">Crear tarea</button></div>
          </form>
        </section>
        <section class="card">
          <h3>Ejecuciones del expediente</h3>
          ${
            data.runs.length
              ? `<div class="list" style="margin-top:10px">${data.runs
                  .map((r) => `<div class="item"><div class="grow"><b>${esc(r.agent_id)}</b><p>${fmtDate(r.started_at, true)} · ${r.duration_ms ?? '—'} ms</p></div>${statusPill(r.status)}</div>`)
                  .join('')}</div>`
              : emptyState('Sin ejecuciones vinculadas.')
          }
        </section>
        ${state.me.permissions.can_admin ? `<button class="btn btn-danger" type="button" data-action="delete-case" data-id="${esc(c.id)}">Eliminar expediente</button>` : ''}
      </aside>
    </div>`;
}

async function documentosView(state, route) {
  const [docs, cases] = await Promise.all([api('/documents'), api('/cases')]);
  const selectedCase = route.params.case_id || '';
  const last = state.lastDocResult;
  return `
    ${pageHead('Documentos', 'Carga y análisis documental', 'El texto se extrae en el servidor y queda aislado por organización. Los archivos escaneados sin texto requieren OCR autorizado.', '')}
    <div class="split">
      <div class="stack">
        <section class="card">
          <h3>Cargar documento</h3>
          <form data-form="doc-create">
            <div class="form-grid">
              <div class="field"><label for="docName">Nombre <span class="req">*</span></label><input id="docName" name="name" type="text" required maxlength="160" placeholder="contrato.txt"></div>
              <div class="field"><label for="docCase">Expediente</label><select id="docCase" name="case_id">${caseOptions(cases.items, selectedCase)}</select></div>
            </div>
            <div class="field"><label for="docFile">Archivo de texto (.txt, .md, .csv, .json)</label><input id="docFile" type="file" accept=".txt,.md,.csv,.json,text/plain,text/markdown" data-read-into="docText"></div>
            <div class="field"><label for="docText">Contenido <span class="req">*</span></label><textarea id="docText" name="text" class="tall" required minlength="10" maxlength="200000" placeholder="Pegue el texto del documento o cargue un archivo de texto."></textarea></div>
            <div class="form-actions"><button class="btn btn-gold" type="submit">${icon('plus', 'ic-sm')} Cargar</button></div>
          </form>
        </section>
        ${last ? renderResult(last.output, { agent: last.agent, meta: last.documentName }) : ''}
        <section class="card">
          <h3>Documentos (${docs.items.length})</h3>
          ${
            docs.items.length
              ? `<div class="list" style="margin-top:10px">${docs.items
                  .map(
                    (d) => `<div class="item"><div class="grow"><b>${esc(d.name)}</b><p>${d.size} caracteres · ${d.pages} página(s) · ${fmtDate(d.created_at)}${d.case_id ? ' · con expediente' : ''}</p>
                      <div class="actions" style="margin-top:8px">
                        <button class="btn btn-ghost btn-sm" type="button" data-action="doc-agent" data-agent="document-summarization" data-doc="${esc(d.id)}" data-name="${esc(d.name)}">Resumir</button>
                        <button class="btn btn-ghost btn-sm" type="button" data-action="doc-agent" data-agent="document-classification" data-doc="${esc(d.id)}" data-name="${esc(d.name)}">Clasificar</button>
                        <button class="btn btn-ghost btn-sm" type="button" data-action="doc-agent" data-agent="document-extraction" data-doc="${esc(d.id)}" data-name="${esc(d.name)}">Extraer campos</button>
                      </div></div>
                      <button class="btn btn-danger btn-sm" type="button" data-action="delete-doc" data-id="${esc(d.id)}">Eliminar</button></div>`
                  )
                  .join('')}</div>`
              : emptyState('Todavía no hay documentos cargados.')
          }
        </section>
      </div>
      <aside class="card">
        <h3>Buenas prácticas</h3>
        <ul class="steps" style="margin-top:10px">
          <li><span class="n">1</span><span>Use el nombre real del archivo para conservar la trazabilidad.</span></li>
          <li><span class="n">2</span><span>Vincule el documento al expediente correspondiente.</span></li>
          <li><span class="n">3</span><span>Revise la extracción antes de usarla en un escrito.</span></li>
          <li><span class="n">4</span><span>Los PDF escaneados se marcan para OCR manual; no se reconstruye texto ilegible.</span></li>
        </ul>
      </aside>
    </div>`;
}

async function fuentesView(state, route) {
  const sources = await api(`/sources?q=${encodeURIComponent(route.params.q || '')}`);
  return `
    ${pageHead('Corpus y fuentes', 'Evidencia verificable', 'Los agentes solo citan lo que existe en este corpus. Cargue normas, sentencias y documentos con su referencia y fecha de verificación.', '')}
    <div class="split">
      <div class="stack">
        <section class="card">
          <h3>Agregar fuente</h3>
          <form data-form="source-create">
            <div class="form-grid">
              <div class="field full"><label for="srcTitle">Título <span class="req">*</span></label><input id="srcTitle" name="title" type="text" required minlength="5" maxlength="300" placeholder="Ley 1234/2020 — título oficial"></div>
              <div class="field"><label for="srcType">Tipo</label><select id="srcType" name="doc_type">${['ley', 'codigo', 'constitucion', 'decreto', 'resolucion', 'sentencia', 'acuerdo', 'resolucion_judicial', 'doctrina', 'documento']
                .map((t) => `<option value="${t}">${t}</option>`)
                .join('')}</select></div>
              <div class="field"><label for="srcOrgan">Órgano emisor</label><input id="srcOrgan" name="organ" type="text" maxlength="160"></div>
              <div class="field"><label for="srcNumber">Número</label><input id="srcNumber" name="number" type="text" maxlength="60" placeholder="1234/2020"></div>
              <div class="field"><label for="srcArticle">Artículo</label><input id="srcArticle" name="article" type="text" maxlength="30"></div>
              <div class="field"><label for="srcUrl">URL de la fuente</label><input id="srcUrl" name="url" type="url" maxlength="500" placeholder="https://"></div>
              <div class="field"><label for="srcChecked">Fecha de verificación</label><input id="srcChecked" name="checked_at" type="date"></div>
              <div class="field"><label for="srcValidity">Vigencia</label><select id="srcValidity" name="validity"><option value="no_verificada">No verificada</option><option value="vigente">Vigente</option><option value="derogada">Derogada</option></select></div>
              <div class="field"><label for="srcPublished">Fecha de publicación</label><input id="srcPublished" name="published_at" type="date"></div>
            </div>
            <div class="field"><label for="srcText">Texto <span class="req">*</span></label><textarea id="srcText" name="text" class="tall" required minlength="20" maxlength="200000" placeholder="Transcriba el artículo o la decisión. No invente el contenido."></textarea></div>
            <div class="form-actions"><button class="btn btn-gold" type="submit">${icon('plus', 'ic-sm')} Guardar fuente</button><span class="tiny muted">Una cita solo se marca verificada si la fuente está registrada como vigente y con fecha de verificación.</span></div>
          </form>
        </section>
        <section class="card">
          <div class="row"><h3>Fuentes (${sources.items.length})</h3><span class="spacer"></span><form data-form="source-search" class="row" style="gap:6px"><input type="search" name="q" placeholder="Buscar en el corpus" value="${esc(route.params.q || '')}"><button class="btn btn-ghost btn-sm" type="submit">Buscar</button></form></div>
          ${
            sources.items.length
              ? `<div class="list" style="margin-top:10px">${sources.items
                  .map(
                    (s) => `<div class="item"><div class="grow"><b>${esc(s.title)}</b><p>${esc(s.doc_type)}${s.number ? ` · ${esc(s.number)}` : ''}${s.article ? ` · art. ${esc(s.article)}` : ''}${s.organ ? ` · ${esc(s.organ)}` : ''}</p><p class="tiny">${esc(s.preview || '')}</p></div>
                      <div class="actions">${s.validity === 'vigente' && s.checked_at ? '<span class="pill ok">Verificada</span>' : '<span class="pill pend">Sin verificar</span>'}
                        <button class="btn btn-ghost btn-sm" type="button" data-action="verify-source" data-id="${esc(s.id)}">Marcar vigente</button>
                        ${state.me.permissions.can_admin ? `<button class="btn btn-danger btn-sm" type="button" data-action="delete-source" data-id="${esc(s.id)}">Eliminar</button>` : ''}
                      </div></div>`
                  )
                  .join('')}</div>`
              : emptyState('El corpus está vacío. Cargue una fuente para que los agentes puedan citar.')
          }
        </section>
      </div>
      <aside class="card">
        <h3>Regla de verdad</h3>
        <p class="small muted" style="margin:8px 0 12px">El sistema no declara vigente una norma sin fuente registrada y fecha de verificación. Si no hay evidencia suficiente, lo dice y pide el documento.</p>
        <ul class="steps">
          <li><span class="n">1</span><span>Registre el texto oficial con su número y artículo.</span></li>
          <li><span class="n">2</span><span>Indique el órgano emisor y la URL de origen.</span></li>
          <li><span class="n">3</span><span>Marque la vigencia solo después de contrastarla.</span></li>
          <li><span class="n">4</span><span>Las citas no localizadas quedan como “no verificadas”.</span></li>
        </ul>
      </aside>
    </div>`;
}

async function plazosView(state, route) {
  const [deadlines, cases] = await Promise.all([api('/deadlines'), api('/cases')]);
  const last = state.lastDeadline;
  return `
    ${pageHead('Plazos', 'Cálculo trazable de vencimientos', 'Días hábiles con feriados registrados y regla versionada. El resultado siempre exige verificación profesional.', '')}
    <div class="split">
      <div class="stack">
        <section class="card">
          <h3>Calcular plazo</h3>
          <form data-form="deadline-create">
            <div class="form-grid">
              <div class="field"><label>Fecha de inicio</label><input type="date" name="start_date" required></div>
              <div class="field"><label>Días</label><input type="number" name="days" min="1" max="365" value="5" required></div>
              <div class="field full"><label>Regla aplicada</label><input type="text" name="rule" required maxlength="300" placeholder="Traslado de la demanda (artículo y norma)"></div>
              <div class="field"><label>Expediente</label><select name="case_id">${caseOptions(cases.items)}</select></div>
              <div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" name="business_days" checked> Días hábiles</label></div>
            </div>
            <div class="form-actions"><button class="btn btn-gold" type="submit">Calcular</button></div>
          </form>
          ${last ? `<div class="result"><h3>Vencimiento ${statusPill('completado')}</h3><p class="summary">${esc(last.due_date)} · ${last.days} ${last.business_days ? 'días hábiles' : 'días corridos'}</p><p class="small muted">${esc(last.note || '')}</p>${last.holidays_applied?.length ? `<p class="small">Feriados considerados: ${esc(last.holidays_applied.join(', '))}</p>` : ''}</div>` : ''}
        </section>
        <section class="card">
          <h3>Plazos registrados (${deadlines.items.length})</h3>
          ${
            deadlines.items.length
              ? `<div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Vence</th><th>Regla</th><th>Días</th><th>Regla versión</th><th></th></tr></thead><tbody>${deadlines.items
                  .map(
                    (d) => `<tr><td><b>${fmtDate(d.due_date)}</b></td><td>${esc(d.rule)}</td><td>${d.days} ${d.business_days ? 'hábiles' : 'corridos'}</td><td>${esc(d.rule_version)}</td><td><button class="btn btn-danger btn-sm" type="button" data-action="delete-deadline" data-id="${esc(d.id)}">Eliminar</button></td></tr>`
                  )
                  .join('')}</tbody></table></div>`
              : emptyState('No hay plazos registrados.')
          }
        </section>
      </div>
      <aside class="card">
        <h3>Feriados</h3>
        <p class="small muted" style="margin:6px 0 12px">El cálculo usa el calendario de su organización. Gestione los feriados en Organización.</p>
        <a class="btn btn-ghost btn-sm" href="#/organizacion">Abrir calendario</a>
        <h3 style="margin-top:20px">Advertencia</h3>
        <p class="small muted">Ningún cálculo reemplaza la verificación de la regla procesal aplicable, el cómputo y los feriados oficiales.</p>
      </aside>
    </div>`;
}

async function tareasView(state, route) {
  const [tasks, cases] = await Promise.all([api('/tasks'), api('/cases')]);
  return `
    ${pageHead('Tareas', 'Trabajo del despacho', 'Tareas vinculadas a expedientes, con vencimiento y prioridad.', '')}
    <div class="split">
      <div class="stack">
        <section class="card">
          <h3>Nueva tarea</h3>
          <form data-form="task-create">
            <div class="form-grid">
              <div class="field full"><label>Título</label><input type="text" name="title" required maxlength="200"></div>
              <div class="field"><label>Expediente</label><select name="case_id">${caseOptions(cases.items)}</select></div>
              <div class="field"><label>Vence</label><input type="date" name="due_date"></div>
              <div class="field"><label>Prioridad</label><select name="priority"><option value="media">Media</option><option value="alta">Alta</option><option value="baja">Baja</option></select></div>
              <div class="field"><label>Detalle</label><input type="text" name="detail" maxlength="1000"></div>
            </div>
            <div class="form-actions"><button class="btn btn-gold" type="submit">Crear tarea</button></div>
          </form>
        </section>
        <section class="card">
          <h3>Tareas (${tasks.items.length})</h3>
          ${
            tasks.items.length
              ? `<div class="list" style="margin-top:10px">${tasks.items
                  .map(
                    (t) => `<div class="item"><div class="grow"><b>${esc(t.title)}</b><p>${t.status} · prioridad ${t.priority} · vence ${fmtDate(t.due_date)}</p>${t.detail ? `<p class="tiny muted">${esc(t.detail)}</p>` : ''}</div>
                      <div class="actions"><button class="btn btn-ghost btn-sm" type="button" data-action="toggle-task" data-id="${esc(t.id)}" data-status="${t.status}">${t.status === 'completada' ? 'Reabrir' : 'Completar'}</button><button class="btn btn-danger btn-sm" type="button" data-action="delete-task" data-id="${esc(t.id)}">Eliminar</button></div></div>`
                  )
                  .join('')}</div>`
              : emptyState('No hay tareas registradas.')
          }
        </section>
      </div>
      <aside class="card">
        <h3>Resumen</h3>
        <div class="grid grid-2" style="margin-top:10px">
          <div class="stat"><b>${tasks.items.filter((t) => t.status !== 'completada').length}</b><span>Abiertas</span></div>
          <div class="stat"><b>${tasks.items.filter((t) => t.status === 'completada').length}</b><span>Completadas</span></div>
        </div>
      </aside>
    </div>`;
}

async function revisionView(state, route) {
  const data = await api('/reviews');
  return `
    ${pageHead('Revisión humana', 'Aprobaciones y rechazos', 'Los resultados de alto impacto no avanzan sin una decisión registrada con responsable, fecha y nota.', '')}
    ${
      data.pending.length
        ? `<div class="stack">${data.pending
            .map((r) => {
              let output = null;
              try {
                output = JSON.parse(r.output_json);
              } catch {
                output = null;
              }
              return `<section class="card">
                <div class="row"><h3>${esc(r.agent_id)}</h3><span class="spacer"></span>${statusPill('pendiente')}<span class="tiny muted">${fmtDate(r.created_at, true)}</span></div>
                <p class="small muted">Solicitada por ${esc(r.requested_by_name || '—')}. Ejecución ${esc(r.run_id)}.</p>
                ${output ? `<p class="summary" style="margin:10px 0">${esc(output.summary)}</p>` : ''}
                <div class="field"><label>Nota de decisión</label><input type="text" id="note-${esc(r.id)}" maxlength="1000" placeholder="Alcance de la aprobación o motivo del rechazo"></div>
                <div class="form-actions"><button class="btn btn-gold btn-sm" type="button" data-action="decide-review" data-id="${esc(r.id)}" data-decision="aprobado">Aprobar</button><button class="btn btn-danger btn-sm" type="button" data-action="decide-review" data-id="${esc(r.id)}" data-decision="rechazado">Rechazar</button></div>
              </section>`;
            })
            .join('')}</div>`
        : emptyState('No hay revisiones pendientes.')
    }
    <section class="card" style="margin-top:16px">
      <h3>Decisiones recientes</h3>
      ${
        data.decided.length
          ? `<div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Agente</th><th>Decisión</th><th>Responsable</th><th>Fecha</th><th>Nota</th></tr></thead><tbody>${data.decided
              .map(
                (r) => `<tr><td>${esc(r.agent_id)}</td><td>${statusPill(r.status)}</td><td>${esc(r.decided_by_name || '—')}</td><td>${fmtDate(r.decided_at, true)}</td><td class="small muted">${esc(r.note || '')}</td></tr>`
              )
              .join('')}</tbody></table></div>`
          : emptyState('Sin decisiones registradas.')
      }
    </section>`;
}

async function auditoriaView(state, route) {
  const data = await api('/audit?limit=100');
  return `
    ${pageHead('Auditoría', 'Registro de acciones sensibles', 'Ejecuciones, accesos, cambios y aprobaciones de la organización. No se registran documentos completos.', '')}
    ${
      data.items.length
        ? `<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Acción</th><th>Entidad</th><th>Usuario</th></tr></thead><tbody>${data.items
            .map(
              (e) => `<tr><td>${fmtDate(e.created_at, true)}</td><td><b>${esc(e.action)}</b></td><td>${esc(e.entity || '—')}<div class="tiny muted">${esc(e.entity_id || '')}</div></td><td>${esc(e.user_name || 'sistema')}</td></tr>`
            )
            .join('')}</tbody></table></div>`
        : emptyState('Sin eventos registrados.')
    }`;
}

async function organizacionView(state, route) {
  const data = await api('/org');
  const isAdmin = state.me.permissions.can_admin;
  return `
    ${pageHead('Organización', data.org.name, 'Usuarios, roles, feriados y consultas recibidas desde el sitio público.', '')}
    <div class="split">
      <div class="stack">
        <section class="card">
          <h3>Perfil</h3>
          <dl class="contract" style="display:grid;grid-template-columns:140px 1fr;gap:7px 12px;font-size:12.5px;margin-top:8px">
            <dt class="muted">Nombre</dt><dd>${esc(state.me.name)}</dd>
            <dt class="muted">Correo</dt><dd>${esc(state.me.email)}</dd>
            <dt class="muted">Rol</dt><dd>${esc(state.me.role)}</dd>
            <dt class="muted">Espacio</dt><dd>${esc(data.org.slug)}</dd>
          </dl>
          <form data-form="password" style="margin-top:16px">
            <div class="form-grid">
              <div class="field"><label>Contraseña actual</label><input type="password" name="current" required autocomplete="current-password"></div>
              <div class="field"><label>Nueva contraseña</label><input type="password" name="next" required minlength="10" autocomplete="new-password"></div>
            </div>
            <div class="form-actions"><button class="btn btn-ghost btn-sm" type="submit">Cambiar contraseña</button></div>
          </form>
        </section>
        <section class="card">
          <h3>Miembros (${data.members.length})</h3>
          <div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th></tr></thead><tbody>${data.members
            .map(
              (m) => `<tr><td>${esc(m.name)}</td><td>${esc(m.email)}</td><td>${
                isAdmin && m.id !== state.me.id
                  ? `<select data-action="member-role" data-id="${esc(m.id)}">${['owner', 'admin', 'lawyer', 'assistant', 'viewer'].map((r) => `<option value="${r}"${m.role === r ? ' selected' : ''}>${r}</option>`).join('')}</select>`
                  : esc(m.role)
              }</td><td>${m.active ? '<span class="pill ok">Activo</span>' : '<span class="pill bad">Inactivo</span>'}</td></tr>`
            )
            .join('')}</tbody></table></div>
          ${
            isAdmin
              ? `<form data-form="member-create" style="margin-top:16px">
                  <div class="form-grid">
                    <div class="field"><label>Nombre</label><input type="text" name="name" required maxlength="120"></div>
                    <div class="field"><label>Correo</label><input type="email" name="email" required></div>
                    <div class="field"><label>Contraseña inicial</label><input type="password" name="password" required minlength="10" autocomplete="new-password"></div>
                    <div class="field"><label>Rol</label><select name="role"><option value="lawyer">Abogado</option><option value="assistant">Asistente jurídico</option><option value="viewer">Solo lectura</option><option value="admin">Administrador</option></select></div>
                  </div>
                  <div class="form-actions"><button class="btn btn-gold btn-sm" type="submit">Crear usuario</button></div>
                </form>`
              : ''
          }
        </section>
        <section class="card">
          <h3>Feriados del calendario</h3>
          <div class="list" style="margin-top:10px">${
            data.holidays.length
              ? data.holidays
                  .map(
                    (h) => `<div class="item"><div class="grow"><b>${fmtDate(h.date)}</b><p>${esc(h.name)}</p></div>${isAdmin ? `<button class="btn btn-danger btn-sm" type="button" data-action="delete-holiday" data-id="${esc(h.id)}">Eliminar</button>` : ''}</div>`
                  )
                  .join('')
              : emptyState('Sin feriados registrados.')
          }</div>
          ${
            isAdmin
              ? `<form data-form="holiday-create" style="margin-top:14px"><div class="form-grid"><div class="field"><label>Fecha</label><input type="date" name="date" required></div><div class="field"><label>Nombre</label><input type="text" name="name" required maxlength="120"></div></div><div class="form-actions"><button class="btn btn-ghost btn-sm" type="submit">Agregar feriado</button></div></form>`
              : ''
          }
        </section>
      </div>
      <aside class="stack">
        <section class="card">
          <h3>Sistema</h3>
          <dl class="contract" style="display:grid;grid-template-columns:140px 1fr;gap:7px 12px;font-size:12.5px;margin-top:8px">
            <dt class="muted">Motor</dt><dd>Local determinístico (lexia-rules-v1)</dd>
            <dt class="muted">Proveedor externo</dt><dd>No configurado; ningún documento sale del servidor</dd>
            <dt class="muted">Catálogo</dt><dd>54 agentes versionados</dd>
            <dt class="muted">Persistencia</dt><dd>SQLite con auditoría</dd>
            <dt class="muted">Aislamiento</dt><dd>Por organización en cada consulta</dd>
          </dl>
        </section>
        ${
          isAdmin
            ? `<section class="card"><h3>Consultas del sitio público</h3><div class="list" style="margin-top:10px">${
                data.leads.length
                  ? data.leads
                      .map(
                        (l) => `<div class="item"><div class="grow"><b>${esc(l.name)}</b><p>${esc(l.email)}${l.phone ? ` · ${esc(l.phone)}` : ''} · ${fmtDate(l.created_at)}</p><p class="tiny muted">${esc(l.message)}</p></div></div>`
                      )
                      .join('')
                  : emptyState('Sin consultas recibidas.')
              }</div></section>`
            : ''
        }
      </aside>
    </div>`;
}

export const views = {
  acceso: authView,
  panel: panelView,
  consulta: consultaView,
  agentes: (state, route) => (route.id ? agenteView(state, route) : agentesView(state, route)),
  expedientes: (state, route) => (route.id ? expedienteView(state, route) : expedientesView(state, route)),
  documentos: documentosView,
  fuentes: fuentesView,
  plazos: plazosView,
  tareas: tareasView,
  revision: revisionView,
  auditoria: auditoriaView,
  organizacion: organizacionView,
};

export { caseOptions, pageHead };
