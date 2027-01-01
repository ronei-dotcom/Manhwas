/* Manhwas — tela única
   - lista vem do Supabase (tabela manhwas), com cópia no aparelho para abrir sem internet
   - o robô do Supabase (verificar_manhwa) lê a Blitztoons e grava o último capítulo
   - o app mostra o selo NOVO quando ultimo_lancado > ultimo_lido */

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => (v === null || v === undefined || v === '') ? null : Number(v);
const cap = v => { const n = num(v); return n === null ? '–' : String(n); };
const safeUrl = u => /^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : '';
const CACHE = 'manhwas-cache-v1', PEND = 'manhwas-pend-v1';

const ICON = {
  bell: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  check: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  checkS: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  clock: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  book: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H2z"/><path d="M22 4h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8z"/></svg>'
};

const S = { list: [], online: navigator.onLine, checking: false, loaded: false };

/* ---------- Supabase ---------- */
let sb = null;
try {
  const cfg = window.MANHWAS_CONFIG || {};
  const url = String(cfg.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (url && cfg.SUPABASE_ANON_KEY && window.supabase) {
    sb = window.supabase.createClient(url, cfg.SUPABASE_ANON_KEY.trim(), { auth: { persistSession: false, autoRefreshToken: false } });
  }
} catch (e) { console.warn('Supabase indisponível', e); }

const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };

async function load() {
  if (!sb) { S.loaded = true; render(); return; }
  const { data, error } = await sb.from('manhwas').select('*').eq('deleted', false);
  if (error) {
    S.online = false; S.loaded = true;
    if (/manhwas/.test(error.message || '') && /(find|exist)/i.test(error.message || '')) S.noTable = true;
    render(); return;
  }
  S.online = true; S.loaded = true; S.noTable = false;
  S.list = data; writeJSON(CACHE, data);
  applyPending();
  render();
}

/* alterações feitas sem internet ficam guardadas e sobem depois */
function applyPending() {
  for (const p of readJSON(PEND, [])) {
    const m = S.list.find(x => x.id === p.id);
    if (m) Object.assign(m, p.patch);
  }
}
async function flushPending() {
  if (!sb) return;
  const pend = readJSON(PEND, []);
  if (!pend.length) return;
  const rest = [];
  for (const p of pend) {
    const { error } = await sb.from('manhwas').update(p.patch).eq('id', p.id);
    if (error) rest.push(p);
  }
  writeJSON(PEND, rest);
}
async function save(m, patch) {
  patch = { ...patch, updated_at: new Date().toISOString() };
  Object.assign(m, patch);
  writeJSON(CACHE, S.list);
  render();
  if (!sb) return;
  const { error } = await sb.from('manhwas').update(patch).eq('id', m.id);
  if (error) {
    const pend = readJSON(PEND, []);
    const old = pend.find(p => p.id === m.id);
    if (old) Object.assign(old.patch, patch); else pend.push({ id: m.id, patch });
    writeJSON(PEND, pend);
    toast('Sem internet: salvo no aparelho, sobe depois');
  }
}

/* ---------- verificação (chama o robô no Supabase) ---------- */
async function verifyOne(m) {
  const { data, error } = await sb.rpc('verificar_manhwa', { p_id: m.id });
  if (error || !data) return false;
  const i = S.list.findIndex(x => x.id === m.id);
  if (i >= 0) S.list[i] = { ...S.list[i], ...data, ultimo_lido: S.list[i].ultimo_lido };
  return true;
}
async function verifyAll() {
  if (!sb || S.checking) return;
  const before = countNew();
  S.checking = true; $('#btnCheck').classList.add('spin');
  const queue = S.list.filter(m => m.site === 'blitztoons');
  const total = queue.length;
  let fail = 0, bad = 0, blocked = false;
  // um por vez; se o site recusar o acesso, para na hora em vez de insistir nos outros
  while (queue.length && !blocked) {
    const m = queue.shift();
    if (!(await verifyOne(m))) fail++;
    else {
      const now = S.list.find(x => x.id === m.id);
      if (now && now.erro) bad++;
      blocked = isBlocked(now);
    }
    render();
  }
  S.checking = false; $('#btnCheck').classList.remove('spin');
  writeJSON(CACHE, S.list); render();
  const after = countNew();
  if (!total) toast('Nenhum manhwa da Blitztoons para verificar');
  else if (blocked) toast('A Blitztoons bloqueou a verificação');
  else if (fail === total) toast('Não consegui falar com o servidor');
  else if (after > before) toast(after - before === 1 ? 'Saiu 1 capítulo novo' : `Saíram capítulos novos em ${after - before} manhwas`);
  else if (fail + bad) toast(`Não consegui verificar ${fail + bad} de ${total}`);
  else toast('Verificado. Nada novo por enquanto');
}

/* ---------- regras ---------- */
const isBlocked = m => !!m && /respondeu 403/.test(m.erro || '');
const isManual = m => m.site !== 'blitztoons';
const pending = m => Math.max(0, (num(m.ultimo_lancado) ?? 0) - (num(m.ultimo_lido) ?? 0));
const isNew = m => !isManual(m) && num(m.ultimo_lancado) !== null && pending(m) > 0;
const countNew = () => S.list.filter(isNew).length;
const nextCap = m => {
  const lido = num(m.ultimo_lido) ?? 0, lanc = num(m.ultimo_lancado) ?? lido;
  const n = Math.floor(lido) + 1;
  return n <= lanc ? n : lanc;
};
const readUrl = m => m.site === 'blitztoons' && /^[a-z0-9-]+$/.test(m.slug)
  ? `https://blitztoons.com/ler/${m.slug}/${nextCap(m)}`
  : safeUrl(m.url_obra);
const obraUrl = m => safeUrl(m.url_obra) || (m.site === 'blitztoons' ? `https://blitztoons.com/obra/${m.slug}` : '');
const title = m => m.titulo || m.slug.replace(/-/g, ' ');
const siteName = m => m.site === 'blitztoons' ? 'Blitztoons' : m.site;
const initials = m => title(m).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

const lastCheck = () => S.list.reduce((a, m) => m.verificado_em && m.verificado_em > a ? m.verificado_em : a, '');
const hhmm = iso => {
  if (!iso) return '';
  const d = new Date(iso), now = new Date();
  const t = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === now.toDateString() ? `às ${t}` : `em ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${t}`;
};

/* ---------- tela ---------- */
function coverHTML(m) {
  const u = safeUrl(m.capa);
  return `<div class="cover">${esc(initials(m))}${u ? `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</div>`;
}
function heroHTML(m) {
  const p = pending(m), lido = num(m.ultimo_lido) ?? 0, lanc = num(m.ultimo_lancado) ?? 0;
  const badge = p <= 1 ? `NOVO · CAP. ${cap(lanc)}` : `${Math.ceil(p)} NOVOS · ATÉ CAP. ${cap(lanc)}`;
  const pct = lanc > 0 ? Math.min(100, Math.round(lido / lanc * 100)) : 0;
  const markLbl = p <= 1 ? 'Marcar como lido' : `Li o cap. ${cap(nextCap(m))}`;
  return `<article class="hero">
    <button class="body" data-edit="${m.id}" aria-label="Editar ${esc(title(m))}">
      ${coverHTML(m)}
      <div class="info">
        <span class="badge">${badge}</span>
        <h3>${esc(title(m))}</h3>
        <span class="site"><i></i>${esc(siteName(m))}</span>
        ${m.erro ? `<span class="warn">Última verificação falhou</span>` : ''}
        <div class="prog"><span>Você parou no cap. ${cap(lido)}</span><div class="bar"><div style="width:${pct}%"></div></div></div>
      </div>
    </button>
    <div class="acts">
      <a class="btn pri" href="${esc(readUrl(m))}" target="_blank" rel="noopener">${ICON.book}Ler capítulo</a>
      <button class="btn" data-read="${m.id}">${markLbl}</button>
    </div>
  </article>`;
}
function miniHTML(m) {
  const man = isManual(m);
  const meta = man ? `${esc(siteName(m))} · Conferir manualmente`
    : num(m.ultimo_lancado) === null ? `${esc(siteName(m))} · Aguardando verificação`
    : `${esc(siteName(m))} · Cap. ${cap(m.ultimo_lido)} lido`;
  const chip = man ? `<span class="chip man">${ICON.clock}Manual</span>` : m.erro ? `<span class="chip man">${ICON.clock}Sem conferir</span>` : `<span class="chip ok">${ICON.checkS}Em dia</span>`;
  return `<button class="mini" data-edit="${m.id}">
    ${coverHTML(m)}
    <div class="info" style="gap:4px"><h3>${esc(title(m))}</h3><span class="meta">${meta}</span>${m.erro && !man ? '<span class="warn">Última verificação falhou</span>' : ''}</div>
    ${chip}
  </button>`;
}
function render() {
  const novos = S.list.filter(isNew).sort((a, b) => (b.lancado_em || '').localeCompare(a.lancado_em || '') || title(a).localeCompare(title(b), 'pt'));
  const resto = S.list.filter(m => !isNew(m)).sort((a, b) => isManual(a) - isManual(b) || title(a).localeCompare(title(b), 'pt'));

  const lc = lastCheck();
  const comErro = S.list.filter(m => !isManual(m) && m.erro);
  const semCerteza = comErro.length > 0;
  const sub = !sb ? 'Configure o config.js para sincronizar'
    : S.checking ? 'Verificando agora…'
    : !S.online ? 'Sem internet · mostrando o que estava salvo'
    : semCerteza ? `Última tentativa ${hhmm(lc)} · pode ter capítulo novo`
    : lc ? `Verificado ${hhmm(lc)}` : 'Ainda não verificado';
  const b = $('#banner');
  if (novos.length) {
    b.className = 'banner';
    b.innerHTML = `<div class="ic">${ICON.bell}</div><div class="tx"><b>${novos.length === 1 ? '1 manhwa com capítulo novo' : `${novos.length} manhwas com capítulo novo`}</b><small>${esc(sub)}</small></div>`;
  } else if (semCerteza) {
    b.className = 'banner';
    b.innerHTML = `<div class="ic">${ICON.clock}</div><div class="tx"><b>${comErro.some(isBlocked) ? 'Blitztoons bloqueou a verificação' : 'A verificação falhou'}</b><small>${esc(sub)}</small></div>`;
  } else {
    b.className = 'banner ok';
    b.innerHTML = `<div class="ic">${ICON.check}</div><div class="tx"><b>Tudo em dia</b><small>${esc(sub)}</small></div>`;
  }

  let h = '';
  if (S.noTable) h = `<div class="empty">A tabela ainda não existe no Supabase.<br>Rode o arquivo <b>supabase-setup.sql</b> no SQL Editor.</div>`;
  else if (!S.list.length) h = S.loaded ? `<div class="empty">Nenhum manhwa ainda.<br>Toque em Adicionar e cole o link da obra.</div>` : '';
  else {
    if (novos.length) h += `<div class="sec new"><h2>Novos</h2><span class="cnt">${novos.length}</span></div>` + novos.map(heroHTML).join('');
    if (resto.length) h += `<div class="sec"><h2>${semCerteza ? 'Sem novidade confirmada' : 'Em dia'}</h2><span class="cnt">${resto.length}</span></div>` + resto.map(miniHTML).join('');
  }
  $('#list').innerHTML = h;
}

/* ---------- ações ---------- */
$('#list').addEventListener('click', e => {
  const r = e.target.closest('[data-read]');
  if (r) {
    const m = S.list.find(x => x.id === r.dataset.read); if (!m) return;
    const old = m.ultimo_lido, nv = pending(m) <= 1 ? m.ultimo_lancado : nextCap(m);
    save(m, { ultimo_lido: nv });
    toast(`Cap. ${cap(nv)} marcado como lido`, 'Desfazer', () => save(m, { ultimo_lido: old }));
    return;
  }
  const ed = e.target.closest('[data-edit]');
  if (ed) openEdit(S.list.find(x => x.id === ed.dataset.edit));
});
$('#btnCheck').addEventListener('click', verifyAll);
$('#btnAdd').addEventListener('click', openAdd);

/* ---------- folhas ---------- */
function openSheet(html) {
  $('#sheetBox').innerHTML = html;
  $('#sheet').classList.remove('hidden');
}
function closeSheet() { $('#sheet').classList.add('hidden'); $('#sheetBox').innerHTML = ''; }
$('#sheet').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').classList.contains('hidden')) closeSheet(); });
const parseNum = v => { const s = String(v || '').trim().replace(',', '.'); return s === '' || isNaN(Number(s)) ? null : Number(s); };

function openEdit(m) {
  if (!m) return;
  const lanc = num(m.ultimo_lancado);
  openSheet(`
    <h3>${esc(title(m))}</h3>
    <p>${esc(siteName(m))}${lanc !== null ? ` · último lançado: cap. ${cap(lanc)}` : ''}${m.verificado_em ? ` · verificado ${hhmm(m.verificado_em)}` : ''}</p>
    ${m.erro ? `<p class="warn">Última verificação: ${esc(m.erro)}</p>` : ''}
    <div class="fld"><label for="fLido">Parei no capítulo</label>
      <input id="fLido" inputmode="decimal" value="${esc(cap(m.ultimo_lido) === '–' ? '' : cap(m.ultimo_lido))}"></div>
    ${isManual(m) ? `<div class="fld"><label for="fLanc">Último capítulo lançado</label><input id="fLanc" inputmode="decimal" value="${lanc === null ? '' : esc(cap(lanc))}"></div>` : ''}
    <div class="col">
      <button class="btn pri" id="eSave">Salvar</button>
      <div class="acts">
        ${obraUrl(m) ? `<a class="btn" href="${esc(obraUrl(m))}" target="_blank" rel="noopener">Abrir obra</a>` : ''}
        ${!isManual(m) && sb ? `<button class="btn" id="eCheck">Verificar agora</button>` : ''}
      </div>
      <button class="btn danger" id="eDel">Remover da lista</button>
      <button class="btn" data-close>Fechar</button>
    </div>`);
  $('#eSave').onclick = () => {
    const lido = parseNum($('#fLido').value);
    if (lido === null) { toast('Digite o número do capítulo'); return; }
    const patch = { ultimo_lido: lido };
    if (isManual(m)) {
      const l2 = parseNum($('#fLanc').value);
      if (l2 !== null && l2 !== num(m.ultimo_lancado)) { patch.ultimo_lancado = l2; patch.lancado_em = new Date().toISOString(); }
    }
    save(m, patch); closeSheet(); toast('Salvo');
  };
  const ck = $('#eCheck');
  if (ck) ck.onclick = async () => {
    ck.textContent = 'Verificando…'; ck.disabled = true;
    const ok = await verifyOne(m);
    writeJSON(CACHE, S.list); render(); closeSheet();
    m = S.list.find(x => x.id === m.id) || m;
    toast(ok && m.erro ? (isBlocked(m) ? 'A Blitztoons bloqueou a verificação' : 'Não deu: ' + m.erro) : ok ? (isNew(m) ? `Último lançado: cap. ${cap(m.ultimo_lancado)}` : 'Em dia') : 'Não consegui verificar agora');
  };
  let armed = false;
  $('#eDel').onclick = () => {
    if (!armed) { armed = true; $('#eDel').textContent = 'Toque de novo para remover'; return; }
    S.list = S.list.filter(x => x.id !== m.id);
    save({ ...m }, { deleted: true }); closeSheet(); toast('Removido');
  };
}

function parseLink(raw) {
  let u; try { u = new URL(String(raw || '').trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^www\./, '');
  const mm = u.pathname.match(/^\/(?:obra|ler)\/([a-z0-9-]+)(?:\/(\d+(?:\.\d+)?))?/i);
  if (host === 'blitztoons.com' && mm) return { site: 'blitztoons', slug: mm[1].toLowerCase(), cap: mm[2] ? Number(mm[2]) : null, url: `https://blitztoons.com/obra/${mm[1].toLowerCase()}` };
  const slug = (u.pathname.split('/').filter(Boolean).pop() || host).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 80);
  return { site: host, slug, cap: null, url: 'https://' + u.host + u.pathname };
}

function openAdd() {
  if (!sb) { toast('Configure o config.js primeiro'); return; }
  openSheet(`
    <h3>Adicionar manhwa</h3>
    <p>Cole o link da obra ou de um capítulo da Blitztoons. O nome, a capa e o último capítulo vêm sozinhos.</p>
    <div class="fld"><label for="aLink">Link</label><input id="aLink" type="url" inputmode="url" placeholder="https://blitztoons.com/obra/..."></div>
    <div class="fld"><label for="aLido">Parei no capítulo (opcional)</label><input id="aLido" inputmode="decimal" placeholder="ex.: 102"></div>
    <div class="fld hidden" id="aTitWrap"><label for="aTit">Nome do manhwa</label><input id="aTit" placeholder="Outro site: o nome não vem sozinho"></div>
    <div class="col"><button class="btn pri" id="aGo">Adicionar</button><button class="btn" data-close>Cancelar</button></div>`);
  const link = $('#aLink'); link.focus();
  link.oninput = () => {
    const p = parseLink(link.value);
    $('#aTitWrap').classList.toggle('hidden', !p || p.site === 'blitztoons');
    if (p && p.cap !== null && !$('#aLido').value) $('#aLido').value = p.cap;
  };
  $('#aGo').onclick = async () => {
    const p = parseLink(link.value);
    if (!p) { toast('Esse link não parece válido'); return; }
    const tit = $('#aTit').value.trim();
    if (p.site !== 'blitztoons' && !tit) { toast('Digite o nome do manhwa'); return; }
    const lido = parseNum($('#aLido').value) ?? (p.cap ?? 0);
    const go = $('#aGo'); go.textContent = 'Adicionando…'; go.disabled = true;
    const row = { site: p.site, slug: p.slug, url_obra: p.url, ultimo_lido: lido, deleted: false, updated_at: new Date().toISOString() };
    if (tit) row.titulo = tit;
    const { data, error } = await sb.from('manhwas').upsert(row, { onConflict: 'site,slug' }).select().single();
    if (error) { go.textContent = 'Adicionar'; go.disabled = false; toast('Não consegui salvar: ' + (error.message || 'erro')); return; }
    const i = S.list.findIndex(x => x.id === data.id);
    if (i >= 0) S.list[i] = data; else S.list.push(data);
    closeSheet(); render();
    if (p.site === 'blitztoons') {
      toast('Adicionado. Buscando o último capítulo…');
      const ok = await verifyOne(S.list.find(x => x.id === data.id));
      writeJSON(CACHE, S.list); render();
      if (!ok) toast('Adicionado, mas a verificação falhou. Tente o botão de atualizar.');
      else { const m = S.list.find(x => x.id === data.id); if (m && m.erro) toast('Adicionado, mas ' + m.erro); }
    } else toast('Adicionado como Manual');
  };
}

/* ---------- aviso rápido ---------- */
let toastT;
function toast(msg, actLbl, act) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${actLbl ? `<button>${esc(actLbl)}</button>` : ''}`;
  if (actLbl) t.querySelector('button').onclick = () => { t.classList.remove('on'); act(); };
  t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), actLbl ? 5000 : 2600);
}

/* ---------- início ---------- */
S.list = readJSON(CACHE, []);
applyPending();
render();

(async () => {
  await flushPending();
  await load(); // só carrega a lista; verificar na Blitztoons é só quando o usuário pede
})();

if (sb) {
  let t;
  sb.channel('manhwas-rt')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'manhwas' }, () => { if (S.checking) return; clearTimeout(t); t = setTimeout(load, 800); })
    .subscribe();
}
window.addEventListener('online', async () => { S.online = true; await flushPending(); load(); });
window.addEventListener('offline', () => { S.online = false; render(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
