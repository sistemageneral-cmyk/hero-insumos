/**
 * INSUMOS HERO · Apps Script (cuenta sistemageneral@)
 * Hace lo que el teléfono no puede hacer solo:
 *   1) Manda correos y notificaciones push cuando pasa algo en la app.
 *   2) Revisa cada hora lo que se quedó quieto y escala (24 h, 48 h, 72 h, 5 días).
 *   3) Manda el resumen diario de las 8:00 am al almacén.
 *   4) Guarda las fotos (bulto y nota de entrega) en Drive.
 *
 * Propiedades del script (Configuración del proyecto → Propiedades del script):
 *   API_KEY      → la apiKey de Firebase (la misma de config.js)
 *   SA_JSON      → el contenido completo del archivo JSON de la cuenta de servicio de Firebase
 *   CC_EMAILS    → correos en copia de las escalaciones, separados por coma
 *                  (ej. sistema.hr@grupoempresarialnw.com,asistente.sistema.hr@grupoempresarialnw.com)
 * Después de pegarlas, ejecuta una vez la función configurar().
 */

const TIENDAS = {SC:'Chacao',SCA:'Candelaria',ST:'Tolón',CV:'Cerro Verde',SG:'Guatire',UNI:'Unicentro',AVI:'Aviadores',VAL:'Valencia',LEC:'Lechería',BAR:'Barinas',MAR:'Margarita',MAT:'Maturín',TIB:'Tibisay',SCR:'San Cristóbal',SMB:'Sambil Maracaibo',BQT:'Barquisimeto',MER:'Mérida'};
const H = 3600e3, D = 24 * H;
const PROPS = PropertiesService.getScriptProperties();

/* ===================== Entrada desde la app ===================== */
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const yo = verificarUsuario_(body.idToken);
    if (!yo) return json_({ok:false, error:'no autorizado'});
    if (body.action === 'notify') {
      enviarAviso_(body.para, body.titulo, body.texto, !!body.urg, false);
      return json_({ok:true});
    }
    if (body.action === 'foto') {
      const carpeta = carpetaFotos_();
      const blob = Utilities.newBlob(Utilities.base64Decode(body.base64), body.mime || 'image/jpeg',
        `${body.tipo}_${body.pedido}_${Utilities.formatDate(new Date(), 'America/Caracas', 'yyyyMMdd-HHmm')}.${(body.mime||'').includes('pdf') ? 'pdf' : 'jpg'}`);
      const f = carpeta.createFile(blob);
      try { f.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); } catch (x) {}
      return json_({ok:true, id:f.getId(), url:f.getUrl()});
    }
    return json_({ok:false, error:'acción desconocida'});
  } catch (err) {
    return json_({ok:false, error:String(err)});
  }
}
function doGet() { return json_({ok:true, app:'Insumos HERO'}); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function verificarUsuario_(idToken) {
  if (!idToken) return null;
  const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + PROPS.getProperty('API_KEY'),
    {method:'post', contentType:'application/json', payload:JSON.stringify({idToken}), muteHttpExceptions:true});
  if (r.getResponseCode() !== 200) return null;
  const u = JSON.parse(r.getContentText()).users;
  if (!u || !u[0]) return null;
  const doc = fsGet_('usuarios/' + u[0].localId);
  return doc && doc.rol ? Object.assign({uid:u[0].localId}, doc) : null;
}

/* ===================== Avisos: correo + push ===================== */
function enviarAviso_(para, titulo, texto, urgente, escalar) {
  const usuarios = fsList_('usuarios');
  const tokens = fsList_('tokens');
  const coincide = u => para.indexOf('tienda:') === 0 ? (u.rol === 'tienda' && u.tienda === para.slice(7)) : u.rol === para;
  const correos = usuarios.filter(coincide).map(u => u.email).filter(Boolean);
  const cc = escalar ? (PROPS.getProperty('CC_EMAILS') || '') : '';
  if (correos.length || cc) {
    MailApp.sendEmail({
      to: correos.join(',') || cc, cc: correos.length ? cc : '',
      subject: (urgente ? '🔴 ' : '') + '[Insumos HERO] ' + titulo,
      htmlBody: plantilla_(titulo, texto, urgente),
      name: 'Insumos HERO'
    });
  }
  tokens.filter(coincide).forEach(t => enviarPush_(t.token, titulo, texto));
}

function enviarPush_(token, titulo, texto) {
  if (!token) return;
  const sa = JSON.parse(PROPS.getProperty('SA_JSON'));
  UrlFetchApp.fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method:'post', contentType:'application/json', muteHttpExceptions:true,
    headers:{Authorization:'Bearer ' + tokenServicio_()},
    payload: JSON.stringify({message:{token, notification:{title:titulo, body:texto},
      android:{priority:'HIGH', notification:{sound:'default'}}}})
  });
}

function plantilla_(titulo, texto, urgente) {
  const e = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e3e3e9;border-radius:14px;overflow:hidden">
  <div style="background:#0B0B0D;color:#fff;padding:18px 22px"><b style="font-size:22px;letter-spacing:1px">HERO</b> <span style="font-size:11px;letter-spacing:3px;color:#9a9aa6">INSUMOS</span></div>
  <div style="padding:22px">${urgente ? '<div style="display:inline-block;background:#FCE3E3;color:#C01E1E;font-weight:bold;font-size:12px;padding:3px 10px;border-radius:99px;margin-bottom:10px">URGENTE</div>' : ''}
  <h2 style="margin:0 0 8px;font-size:19px;color:#121216">${e(titulo)}</h2><p style="margin:0;color:#45454f;font-size:15px;line-height:1.5">${e(texto)}</p>
  <p style="margin:22px 0 0;color:#8a8a95;font-size:12px">Abre la app Insumos HERO para atenderlo. Este correo es automático.</p></div></div>`;
}

/* ===================== Alertas por tiempo (cada hora) ===================== */
function revisarAlertas() {
  const n = Date.now();
  const pedidos = fsList_('pedidos');
  const compras = fsList_('compras');
  const enviadas = {};
  fsList_('alertas').forEach(a => enviadas[a._id] = true);
  const avisar = (clave, para, titulo, texto, escalar) => {
    if (enviadas[clave]) return;
    enviarAviso_(para, titulo, texto, escalar, escalar);
    if (escalar) enviarAviso_('direccion', titulo, texto, true, false);
    fsSet_('alertas/' + clave, {ts:n, titulo});
  };
  pedidos.forEach(p => {
    const t = TIENDAS[p.tienda] || p.tienda, ts = p.ts || {}, id = p._id;
    if (p.estado === 'enviado' && p.decision !== 'proxima') {
      const e = n - ts.enviado;
      if (p.tipo !== 'semanal' && !p.decision && e > 4 * H) avisar(id + '_dec4', 'almacen', `${t}: ${p.tipo} sin decisión`, `Lleva más de 4 horas sin que el almacén decida.`, true);
      if (e > 24 * H) avisar(id + '_rev24', 'almacen', `${t}: pedido sin revisar`, `Lleva más de 24 horas sin revisar.`, false);
      if (e > 48 * H) avisar(id + '_rev48', 'almacen', `${t}: pedido sin revisar (48 h)`, `Lleva más de 48 horas sin revisar. Se escaló a Dirección.`, true);
    }
    if (p.estado === 'despachado') {
      const e = n - ts.despachado;
      if (e > 72 * H) avisar(id + '_rec72', 'tienda:' + p.tienda, `${t}: pedido despachado sin recibir`, `Salió hace más de 72 horas y la tienda no ha confirmado la recepción.`, false);
      if (e > 5 * D) avisar(id + '_rec5d', 'almacen', `${t}: 5 días sin confirmar recepción`, `La tienda no ha confirmado. Se escaló a Dirección.`, true);
    }
    if (p.estado === 'recibido' && n - ts.recibido > 48 * H) avisar(id + '_inc48', 'almacen', `${t}: incidencia sin resolver`, `La diferencia en recepción lleva más de 48 horas abierta.`, true);
  });
  compras.forEach(c => {
    if (c.estado !== 'pendiente') return;
    if (!c.eta && n - c.creado > 48 * H) avisar('compra_' + c._id + '_' + c.creado, 'compras', `Compras: ${c.nombre || c.insumo} sin fecha estimada`, `Lleva más de 48 horas sin fecha estimada de llegada.`, true);
    if (c.eta && n > new Date(c.eta + 'T23:59:00-04:00').getTime()) avisar('compra_' + c._id + '_eta_' + c.eta, 'compras', `Compras: ${c.nombre || c.insumo} con fecha vencida`, `La fecha estimada (${c.eta}) ya pasó.`, true);
  });
}

/* ===================== Resumen diario (8:00 am) ===================== */
function resumenDiario() {
  const n = Date.now(), ps = fsList_('pedidos');
  const cuenta = est => ps.filter(p => p.estado === est).length;
  const enCamino = ps.filter(p => p.estado === 'despachado');
  const texto = `Por revisar: ${cuenta('enviado')} · En preparación: ${cuenta('revisado') + cuenta('preparacion')} · Listos para ruta: ${cuenta('listo')} · En camino: ${enCamino.length} · Incidencias: ${cuenta('recibido')}.` +
    (enCamino.length ? ` Sin confirmar desde hace más de 72 h: ${enCamino.filter(p => n - p.ts.despachado > 72 * H).map(p => TIENDAS[p.tienda]).join(', ') || 'ninguna'}.` : '');
  enviarAviso_('almacen', 'Resumen del día', texto, false, false);
}

/* ===================== Configuración (ejecutar una vez) ===================== */
function configurar() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('revisarAlertas').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('resumenDiario').timeBased().atHour(8).everyDays(1).inTimezone('America/Caracas').create();
  carpetaFotos_();
  const prueba = fsList_('usuarios');
  Logger.log('Listo. Usuarios encontrados en Firebase: ' + prueba.length + '. Carpeta de fotos: ' + carpetaFotos_().getUrl());
}

function carpetaFotos_() {
  const id = PROPS.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const raiz = DriveApp.createFolder('SISTEMA INSUMOS HERO');
  const f = raiz.createFolder('Fotos');
  PROPS.setProperty('FOLDER_ID', f.getId());
  return f;
}

/* ===================== Firebase (cuenta de servicio) ===================== */
function tokenServicio_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('sa_token');
  if (hit) return hit;
  const sa = JSON.parse(PROPS.getProperty('SA_JSON'));
  const ahora = Math.floor(Date.now() / 1000);
  const b64 = o => Utilities.base64EncodeWebSafe(typeof o === 'string' ? o : JSON.stringify(o)).replace(/=+$/, '');
  const cab = b64({alg:'RS256', typ:'JWT'});
  const carga = b64({iss:sa.client_email, scope:'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
    aud:'https://oauth2.googleapis.com/token', iat:ahora, exp:ahora + 3600});
  const firma = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(cab + '.' + carga, sa.private_key)).replace(/=+$/, '');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {method:'post',
    payload:{grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion:cab + '.' + carga + '.' + firma}});
  const tok = JSON.parse(r.getContentText()).access_token;
  cache.put('sa_token', tok, 3000);
  return tok;
}
function fsBase_() { return `https://firestore.googleapis.com/v1/projects/${JSON.parse(PROPS.getProperty('SA_JSON')).project_id}/databases/(default)/documents/`; }
function fsGet_(ruta) {
  const r = UrlFetchApp.fetch(fsBase_() + ruta, {headers:{Authorization:'Bearer ' + tokenServicio_()}, muteHttpExceptions:true});
  return r.getResponseCode() === 200 ? deco_({mapValue:{fields:JSON.parse(r.getContentText()).fields || {}}}) : null;
}
function fsList_(col) {
  let out = [], page = '';
  do {
    const r = UrlFetchApp.fetch(fsBase_() + col + '?pageSize=300' + (page ? '&pageToken=' + page : ''), {headers:{Authorization:'Bearer ' + tokenServicio_()}, muteHttpExceptions:true});
    if (r.getResponseCode() !== 200) break;
    const j = JSON.parse(r.getContentText());
    (j.documents || []).forEach(d => { const o = deco_({mapValue:{fields:d.fields || {}}}); o._id = d.name.split('/').pop(); out.push(o); });
    page = j.nextPageToken || '';
  } while (page);
  return out;
}
function fsSet_(ruta, obj) {
  UrlFetchApp.fetch(fsBase_() + ruta, {method:'patch', contentType:'application/json', muteHttpExceptions:true,
    headers:{Authorization:'Bearer ' + tokenServicio_()}, payload:JSON.stringify({fields:enco_(obj).mapValue.fields})});
}
function deco_(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return new Date(v.timestampValue).getTime();
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(deco_);
  if ('mapValue' in v) { const o = {}; const f = v.mapValue.fields || {}; Object.keys(f).forEach(k => o[k] = deco_(f[k])); return o; }
  return null;
}
function enco_(x) {
  if (x === null || x === undefined) return {nullValue:null};
  if (typeof x === 'boolean') return {booleanValue:x};
  if (typeof x === 'number') return Number.isInteger(x) ? {integerValue:String(x)} : {doubleValue:x};
  if (typeof x === 'string') return {stringValue:x};
  if (Array.isArray(x)) return {arrayValue:{values:x.map(enco_)}};
  const f = {}; Object.keys(x).forEach(k => f[k] = enco_(x[k])); return {mapValue:{fields:f}};
}
