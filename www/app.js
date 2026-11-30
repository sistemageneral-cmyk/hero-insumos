/* =====================================================================
   INSUMOS HERO · app de pedidos de insumos (tienda → almacén → tienda)
   Datos: Firebase (Firestore + Auth). Correos, push, alertas y fotos:
   Apps Script (ver apps-script/Code.gs). Sin config → MODO DEMO.
   ===================================================================== */

/* ---------- Catálogo, tiendas y mínimos (editar aquí) ---------- */
const TIENDAS=[['SC','Chacao'],['SCA','Candelaria'],['ST','Tolón'],['CV','Cerro Verde'],['SG','Guatire'],['UNI','Unicentro'],['AVI','Aviadores'],['VAL','Valencia'],['LEC','Lechería'],['BAR','Barinas'],['MAR','Margarita'],['MAT','Maturín'],['TIB','Tibisay'],['SCR','San Cristóbal'],['SMB','Sambil Maracaibo'],['BQT','Barquisimeto'],['MER','Mérida']];
const TN=Object.fromEntries(TIENDAS);
const CATS=['Empaque','Caja y etiquetas','Limpieza','Baño y cocina','Oficina','Botiquín'];
// [código, nombre, unidad, categoría, mínimo en tienda (0 = no es crítico)]
const CAT=[
 ['BBP','Bolsa boutique pequeña','paq. ×100','Empaque',4],['BBG','Bolsa boutique grande','paq. ×50','Empaque',3],['BDL','Bolsa de delivery','paq. ×50','Empaque',2],['BRG','Bolsa de regalo','paq. ×25','Empaque',0],
 ['RFI','Rollo impresora fiscal','rollo','Caja y etiquetas',10],['PET','Papel de etiquetas','rollo','Caja y etiquetas',4],['PFA','Papel fotográfico autoadhesivo','paq.','Caja y etiquetas',0],
 ['DES','Desinfectante','galón','Limpieza',0],['CLO','Cloro','galón','Limpieza',0],['PRI','Pride (lustramuebles)','lata','Limpieza',0],['AMB','Ambientador Glade','unidad','Limpieza',0],['LVI','Limpia vidrios','envase','Limpieza',0],['JAB','Jabón en polvo','kg','Limpieza',0],['TOH','Toallitas húmedas','paq.','Limpieza',0],['TOA','Toallín','rollo','Limpieza',0],['BBA','Bolsa de basura grande','paq.','Limpieza',0],['MOP','Mopa','unidad','Limpieza',0],['COL','Coleto','unidad','Limpieza',0],['ESP','Esponja','unidad','Limpieza',0],['GUA','Guantes de limpieza','par','Limpieza',0],['DPO','Desmanchador de poceta','envase','Limpieza',0],
 ['PHI','Papel higiénico','paq. ×4','Baño y cocina',0],['SER','Servilletas','paq.','Baño y cocina',0],['VAS','Vasos plásticos','paq.','Baño y cocina',0],
 ['RES','Resma de hojas carta','resma','Oficina',0],['TIR','Tirro transparente','rollo','Oficina',0],['CDF','Cinta doble faz','rollo','Oficina',0],['SOA','Sobres amarillos','paq.','Oficina',0],['SOS','Sobres de seguridad','paq.','Oficina',0],['PIL','Pilas AAA','paq.','Oficina',0],['PEG','Pega loca','unidad','Oficina',0],['BLN','Block de notas','unidad','Oficina',0],
 ['CUR','Curitas','caja','Botiquín',0],['ALC','Alcohol','litro','Botiquín',0],['ALG','Algodón','paq.','Botiquín',0],['GAS','Gasas','paq.','Botiquín',0],['ACE','Acetaminofén','caja','Botiquín',0]
];
const BASE=CAT.map(c=>({id:c[0],nombre:c[1],unidad:c[2],cat:c[3],min:c[4],activo:true}));
const UNIDADES=['unidad','paq.','caja','rollo','galón','litro','kg','resma','par','envase','lata'];
let IN={},CATL=[],CRIT=[],CATS2=[...CATS],XN={};
// Catálogo = lista base del código + lo que Dirección/almacén agregue o cambie en la app (colección catalogo)
function rebuildCat(){const m={};BASE.forEach(b=>m[b.id]={...b});Object.entries(S.catalogo||{}).forEach(([id,d])=>m[id]={...(m[id]||{}),...d,id});IN=m;
 CATL=Object.values(m).filter(x=>x.activo!==false).sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));CRIT=CATL.filter(x=>+x.min>0).map(x=>x.id);CATS2=[...new Set([...CATS,...CATL.map(x=>x.cat)])];
 XN={};Object.values(S.pedidos).forEach(p=>(p.lineas||[]).forEach(l=>{if(l.nuevo)XN[l.insumo]={id:l.insumo,nombre:l.nuevo.nombre,unidad:l.nuevo.unidad,cat:'Nuevo',min:0}}));Object.values(S.compras).forEach(c=>{if(c.nombre&&!nm(c.insumo))XN[c.insumo]={id:c.insumo,nombre:c.nombre,unidad:c.unidad||'',cat:'Nuevo',min:0}})}
const nm=id=>IN[id]||XN[id]||{id,nombre:id,unidad:'',cat:'',min:0};
const H=3600e3, D=24*H;
const ROLES=[['tienda','Tienda'],['almacen','Jefe de almacén'],['prep','Preparación'],['compras','Compras'],['direccion','Dirección']];
const RN=Object.fromEntries(ROLES);
const MOTIVOS=['Sin stock en depósito','Dañado','Decisión del almacén'];

/* ---------- Utilidades ---------- */
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=o=>JSON.parse(JSON.stringify(o));
const DIAS=['dom','lun','mar','mié','jue','vie','sáb'],MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const fdt=ms=>{if(!ms)return '—';const d=new Date(ms);return `${DIAS[d.getDay()]} ${d.getDate()} ${MES[d.getMonth()]}, ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`};
const fd=ms=>{const d=new Date(ms);return `${DIAS[d.getDay()]} ${d.getDate()} ${MES[d.getMonth()]}`};
const dur=ms=>{const h=Math.floor(ms/H);return h>=48?`${Math.floor(h/24)} días`:h>=1?`${h} h`:`${Math.max(1,Math.round(ms/60e3))} min`};
const iso=ms=>{const d=new Date(ms);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const rid=()=>Math.random().toString(36).slice(2,9);
const now=()=>Date.now();
function corteDe(ms){const d=new Date(ms);const day=(d.getDay()+6)%7;const m=new Date(d.getFullYear(),d.getMonth(),d.getDate()-day,12,0,0).getTime();return ms<=m?m:m+7*D}
function toast(t){document.querySelectorAll('.toast').forEach(x=>x.remove());const el=document.createElement('div');el.className='toast';el.textContent=t;document.body.appendChild(el);setTimeout(()=>el.remove(),2800)}
function store(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}}

/* ---------- Conexión ---------- */
const CFG=window.HERO_CONFIG||{firebase:{apiKey:'PEGAR'}};
const DEMO=!window.firebase||!CFG.firebase||String(CFG.firebase.apiKey).startsWith('PEGAR');
const HAS_SCRIPT=CFG.scriptUrl&&!String(CFG.scriptUrl).startsWith('PEGAR');
let auth=null,fdb=null;
const S={pedidos:{},compras:{},notifs:{},usuarios:{},catalogo:{}};
const U={me:null,uid:null,view:null,tienda:'SC',cat:'Empaque',q:'',open:null,bandeja:false,modal:null,recv:{},ruta:{},confirmRuta:false,modo:'proxima',menu:false,screen:'loading',busy:{}};
let subs=[];

async function put(col,id,data){
  if(DEMO){S[col][id]=data;render();return}
  try{await fdb.collection(col).doc(id).set(data)}catch(e){toast(e.code==='permission-denied'?'Tu usuario no tiene permiso para esto.':'No se pudo guardar. Revisa la conexión e intenta otra vez.');throw e}
}
async function callScript(action,payload){
  if(DEMO||!HAS_SCRIPT||!auth.currentUser)return null;
  try{const idToken=await auth.currentUser.getIdToken();
    const r=await fetch(CFG.scriptUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,idToken,...payload})});
    return await r.json()}catch(e){return null}
}
async function notif(para,titulo,texto,urg){
  const id=Date.now().toString(36)+rid();
  await put('notifs',id,{para,titulo,texto,urg:!!urg,ts:now(),de:U.me?.nombre||U.me?.email||''});
  callScript('notify',{para,titulo,texto,urg:!!urg});
}
async function savePedido(p,txt){p=clone(p);if(txt){p.hist=p.hist||[];p.hist.push({ts:now(),quien:quienSoy(),txt})}await put('pedidos',p.id,p);return p}
const quienSoy=()=>U.me?.nombre||(U.view==='tienda'?TN[U.tienda]:RN[U.view])||'';

/* Fotos: se comprimen en el teléfono y se guardan en Drive (Apps Script) */
async function subirFoto(file,pedido,tipo){
  if(DEMO||!HAS_SCRIPT)return {nombre:file.name};
  const b64=await new Promise((res,rej)=>{const img=new Image();const url=URL.createObjectURL(file);img.onload=()=>{const k=Math.min(1,1400/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);res(c.toDataURL('image/jpeg',.82).split(',')[1])};img.onerror=()=>{const fr=new FileReader();fr.onload=()=>res(String(fr.result).split(',')[1]);fr.onerror=rej;fr.readAsDataURL(file)};img.src=url});
  const r=await callScript('foto',{pedido,tipo,nombre:file.name,mime:file.type.startsWith('image/')?'image/jpeg':file.type,base64:b64});
  if(!r||!r.ok)throw new Error('foto');return {nombre:file.name,url:r.url,id:r.id};
}

/* ---------- Arranque ---------- */
function boot(){
  if(DEMO){U.me={nombre:'Demo',email:'demo',rol:'direccion'};U.view=store('demoRol')||'tienda';U.tienda=store('tienda')||'SC';U.screen='app';render();return}
  firebase.initializeApp(CFG.firebase);auth=firebase.auth();fdb=firebase.firestore();
  try{fdb.enablePersistence({synchronizeTabs:true}).catch(()=>{})}catch(e){}
  auth.onAuthStateChanged(async user=>{
    subs.forEach(f=>f());subs=[];
    if(!user){U.me=null;U.uid=null;U.screen='login';render();return}
    U.uid=user.uid;U.screen='loading';render();
    const ref=fdb.collection('usuarios').doc(user.uid);
    subs.push(ref.onSnapshot(async s=>{
      if(!s.exists){try{await ref.set({email:user.email,nombre:'',rol:null,tienda:null,creado:now()})}catch(e){}return}
      const me=s.data();const changed=!U.me||U.me.rol!==me.rol||U.me.tienda!==me.tienda;U.me=me;
      if(!me.rol){U.screen='pendiente';render();return}
      if(changed){U.view=me.rol;if(me.tienda)U.tienda=me.tienda;else U.tienda=store('tienda')||'SC';subscribeData();registrarPush()}
      U.screen='app';render();
    },()=>{U.screen='login';render()}));
  });
}
function subscribeData(){
  subs.splice(1).forEach(f=>f());
  const me=U.me,err=()=>{};
  const map=(col)=>s=>{S[col]=Object.fromEntries(s.docs.map(d=>[d.id,d.data()]));render()};
  if(me.rol==='tienda'){
    subs.push(fdb.collection('pedidos').where('tienda','==',me.tienda).onSnapshot(map('pedidos'),err));
    subs.push(fdb.collection('notifs').where('para','==','tienda:'+me.tienda).onSnapshot(map('notifs'),err));
  }else{
    subs.push(fdb.collection('pedidos').onSnapshot(map('pedidos'),err));
    subs.push(fdb.collection('notifs').orderBy('ts','desc').limit(150).onSnapshot(map('notifs'),err));
  }
  subs.push(fdb.collection('compras').onSnapshot(map('compras'),err));
  subs.push(fdb.collection('catalogo').onSnapshot(map('catalogo'),err));
  if(me.rol==='direccion')subs.push(fdb.collection('usuarios').onSnapshot(map('usuarios'),err));
}
/* Notificaciones al teléfono (solo dentro de la APK) */
async function registrarPush(){
  const C=window.Capacitor;if(!C||!C.isNativePlatform||!C.isNativePlatform())return;
  const PN=C.Plugins&&C.Plugins.PushNotifications;if(!PN)return;
  try{
    let p=await PN.checkPermissions();if(p.receive!=='granted')p=await PN.requestPermissions();if(p.receive!=='granted')return;
    await PN.removeAllListeners();
    PN.addListener('registration',async t=>{try{await fdb.collection('tokens').doc(U.uid).set({token:t.value,rol:U.me.rol,tienda:U.me.tienda||null,email:U.me.email,ts:now()})}catch(e){}});
    PN.addListener('pushNotificationReceived',n=>toast((n.title||'')+(n.body?' · '+n.body:'')));
    PN.addListener('pushNotificationActionPerformed',()=>{U.bandeja=true;render()});
    await PN.register();
  }catch(e){}
}

/* ---------- Edición sin perder lo que se escribe ---------- */
let pending=false;
document.addEventListener('focusout',()=>{if(pending)setTimeout(()=>{if(!isTyping())render()},0)});
const isTyping=()=>{const a=document.activeElement;return a&&a.closest&&a.closest('#app,#layer')&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&!['file','checkbox','radio'].includes(a.type)};

/* ---------- Reglas del pedido ---------- */
const P=()=>Object.values(S.pedidos);
const EST={borrador:['n','Borrador'],enviado:['b','Enviado'],revisado:['b','Revisado'],preparacion:['a','En preparación'],listo:['g','Listo para despacho'],despachado:['b','Despachado'],recibido:['r','Recibido con incidencia'],cerrado:['g','Cerrado']};
const ORD=['enviado','revisado','preparacion','listo','despachado','recibido','cerrado'];
const chip=e=>`<span class="chip ${EST[e][0]}">${EST[e][1]}</span>`;
const tipoChip=p=>p.tipo==='urgente'?'<span class="chip r">Urgente</span>':p.tipo==='adicional'?'<span class="chip a">Adicional</span>':'<span class="chip">Semanal</span>';
function autoLineas(conteo){return CRIT.map(id=>{const c=conteo?.[id];if(c===undefined||c==='')return null;const min=IN[id].min,c2=+c;return c2<min?{insumo:id,pedida:min*2-c2,auto:true}:null}).filter(Boolean)}
function faltantesAbiertos(t){const out=[];for(const p of P()){if(p.tienda!==t||!['recibido','cerrado'].includes(p.estado))continue;p.lineas.forEach((l,i)=>{const rec=l.recibida??0;if(rec<l.pedida&&!l.arrastrada)out.push({pid:p.id,i,insumo:l.insumo,cant:l.pedida-rec,motivo:l.rev==='compras'?'En Compras':l.motivoPrep||'Diferencia en recepción'})})}return out}
function stepper(p){const k=['enviado','revisado','listo','despachado','cerrado'],lab=['Enviado','Revisado','Preparado','Despachado','Recibido'];const idx=ORD.indexOf(p.estado);
 return `<div class="steps">${k.map(s=>`<div class="${p.estado==='cerrado'?'okk':idx>=ORD.indexOf(s)?'on':''}"></div>`).join('')}</div><div class="stepl">${lab.map(l=>`<span>${l}</span>`).join('')}</div>`}
const fotoTag=f=>f?(f.url?`<a class="chip g" href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.nombre||'Ver foto')}</a>`:`<span class="chip g">${esc(f.nombre||f)}</span>`):'';

/* ---------- Alertas (las mismas que manda Apps Script por correo) ---------- */
function alertas(){const n=now(),A=[];
 for(const p of P()){const t=TN[p.tienda]||p.tienda;
  if(p.estado==='enviado'&&p.decision!=='proxima'){const e=n-(p.ts?.enviado||n);if(p.tipo!=='semanal'&&!p.decision&&e>4*H)A.push(['r',`${t}: ${p.tipo} sin decisión`,`Hace ${dur(e)} · escala a Dirección`]);else if(e>48*H)A.push(['r',`${t}: pedido sin revisar`,`Hace ${dur(e)} · escala a Dirección`]);else if(e>24*H)A.push(['a',`${t}: pedido sin revisar`,`Hace ${dur(e)} · aviso al jefe de almacén`])}
  if(p.estado==='despachado'){const e=n-p.ts.despachado;if(e>5*D)A.push(['r',`${t}: despachado sin recibir`,`Hace ${dur(e)} · escala a Dirección`]);else if(e>72*H)A.push(['a',`${t}: despachado sin recibir`,`Hace ${dur(e)} · aviso a la tienda`])}
  if(p.estado==='recibido'){const e=n-p.ts.recibido;A.push([e>48*H?'r':'a',`${t}: incidencia en recepción sin resolver`,`Hace ${dur(e)}${e>48*H?' · escala a Dirección':''}`])}
 }
 for(const c of Object.values(S.compras)){if(c.estado!=='pendiente')continue;const e=n-c.creado;
  if(!c.eta&&e>48*H)A.push(['r',`Compras: ${nm(c.insumo).nombre} sin fecha estimada`,`Hace ${dur(e)} · escala a Dirección y jefe de almacén`]);
  if(c.eta&&n>new Date(c.eta+'T23:59').getTime())A.push(['r',`Compras: ${nm(c.insumo).nombre} con fecha vencida`,`Estimada ${esc(c.eta)}`])}
 const prev=corteDe(n)-7*D;if(n-prev<6*D&&P().length){const faltan=TIENDAS.filter(([c])=>!P().some(p=>p.tienda===c&&p.tipo==='semanal'&&p.corte===prev&&p.estado!=='borrador'));if(faltan.length)A.push(['a',`${faltan.length} tiendas sin pedido semanal en el corte de ${fd(prev)}`,faltan.slice(0,6).map(f=>f[1]).join(', ')+(faltan.length>6?'…':'')])}
 return A}

/* ---------- Pantallas de entrada ---------- */
function renderGate(){
  const g=$('gate');
  if(U.screen==='loading'){g.innerHTML=`<div class="gate-in"><div class="logo">HERO</div><div class="sub">INSUMOS</div><p style="color:#9a9aa6">Cargando…</p></div>`;return}
  if(U.screen==='pendiente'){g.innerHTML=`<div class="gate-in"><div class="logo">HERO</div><div class="sub">INSUMOS</div><h2 style="color:#F5F5F7;letter-spacing:0;text-transform:none;font-size:20px">Ya casi</h2><p style="color:#c8c8d0">Tu cuenta (${esc(U.me?.email)}) está creada. Falta que Dirección te asigne tu rol y tu tienda. Te avisamos apenas esté.</p><button class="link" data-a="salir">Salir</button></div>`;return}
  g.innerHTML=`<form class="gate-in" id="loginForm"><div class="logo">HERO</div><div class="sub">INSUMOS · OPERACIONES</div>
   <label for="em">Correo</label><input id="em" type="email" autocomplete="username" required placeholder="tu.correo@grupoempresarialnw.com">
   <label for="pw">Contraseña</label><input id="pw" type="password" autocomplete="current-password" required>
   <button class="btn full" type="submit">Entrar</button>
   <div class="err" id="err" role="alert"></div>
   <button class="link" type="button" data-a="olvide">Olvidé mi contraseña</button>
   <div class="foot">Operaciones y Logística · HERO</div></form>`;
  $('loginForm').onsubmit=async e=>{e.preventDefault();const er=$('err');er.textContent='';try{await auth.signInWithEmailAndPassword($('em').value.trim(),$('pw').value)}catch(x){er.textContent=x.code==='auth/too-many-requests'?'Demasiados intentos. Espera unos minutos.':'Correo o contraseña incorrectos.'}};
}

/* ---------- Render principal ---------- */
function render(force){
 if(U.screen!=='app'){$('shell').hidden=true;$('gate').hidden=false;renderGate();$('layer').innerHTML='';return}
 if(!force&&isTyping()){pending=true;return}pending=false;
 $('gate').hidden=true;$('shell').hidden=false;rebuildCat();
 const isDir=U.me.rol==='direccion';
 const va=$('viewas');va.hidden=!isDir;
 if(isDir)va.innerHTML=`<span style="font-size:12px;color:#9a9aa6;align-self:center;margin-right:4px">${DEMO?'Modo demo · ver como':'Ver como'}</span>`+ROLES.map(([k,l])=>`<button data-a="view" data-v="${k}" aria-pressed="${U.view===k}">${l}</button>`).join('');
 const ts=$('tiendaSel');ts.hidden=!(isDir&&U.view==='tienda');
 if(!ts.options.length)ts.innerHTML=TIENDAS.map(([c,n])=>`<option value="${c}">${esc(n)}</option>`).join('');ts.value=U.tienda;
 $('me').textContent=(U.me.nombre||U.me.email||'?').trim().charAt(0).toUpperCase();
 const mine=Object.values(S.notifs).filter(m=>paraMi(m.para));
 $('bell').innerHTML=`Bandeja${mine.length?` <span class="dot">${mine.length>99?'99+':mine.length}</span>`:''}`;
 let top=DEMO?`<div class="banner">Modo demo: falta pegar la configuración de Firebase en config.js. Nada de lo que hagas aquí se guarda.</div>`:'';
 $('app').innerHTML=top+({tienda:vTienda,almacen:vAlmacen,prep:vPrep,compras:vCompras,direccion:vDireccion}[U.view])();
 renderLayer();
}
function paraMi(para){return U.view==='tienda'?para==='tienda:'+U.tienda:para===U.view}

/* ----- Tienda ----- */
function vTienda(){
 const t=U.tienda,n=now(),corte=corteDe(n),prev=corte-7*D,adiOK=n-prev<48*H;
 const semId=`${t}_${iso(corte)}`,adiId=`${t}_${iso(prev)}_ADI`;
 const target=(U.modo==='adicional'&&adiOK)?adiId:semId;
 const bor=S.pedidos[target]||{id:target,tienda:t,tipo:target===adiId?'adicional':'semanal',corte:target===adiId?prev:corte,estado:'borrador',lineas:[],conteo:{}};
 const editable=bor.estado==='borrador';
 const falt=faltantesAbiertos(t);
 const auto=bor.tipo==='semanal'?autoLineas(bor.conteo):[];
 const conteoOK=bor.tipo!=='semanal'||CRIT.every(id=>bor.conteo?.[id]!==undefined&&bor.conteo[id]!=='');
 const total=bor.lineas.length+auto.length+(bor.tipo==='semanal'?falt.length:0);
 const mis=P().filter(p=>p.tienda===t&&p.estado!=='borrador').sort((a,b)=>(b.ts?.enviado||0)-(a.ts?.enviado||0));
 const porRecibir=mis.filter(p=>p.estado==='despachado');
 const q=U.q.trim().toLowerCase();
 const picks=CATL.filter(c=>q?c.nombre.toLowerCase().includes(q):c.cat===U.cat);
 return `<div class="eyebrow">Tienda</div><h1>${esc(TN[t])}</h1>
 <p class="lead">Corte del pedido semanal: <b>${esc(fdt(corte))}</b> · faltan ${esc(dur(corte-n))}.${adiOK?` El corte de ${esc(fd(prev))} ya pasó: lo nuevo va a la próxima semana o como adicional.`:''}</p>
 ${porRecibir.length?`<h2>Por recibir</h2><div class="grid">${porRecibir.map(p=>`<div class="card hot"><h3 style="margin:0">Llegó un pedido</h3><div class="meta">${tipoChip(p)} · salió ${esc(fdt(p.ts.despachado))} · nota de entrega N.º ${esc(p.nota?.numero)}</div><button class="btn pri full" style="margin-top:12px" data-a="openRecv" data-id="${esc(p.id)}">Recibir y contar</button></div>`).join('')}</div>`:''}
 <div class="two" style="margin-top:18px">
  <div class="card">
   <div class="ch"><div><h3>${bor.tipo==='adicional'?'Pedido adicional':'Pedido de la semana'}</h3><div class="meta">${bor.tipo==='adicional'?`Corte de ${esc(fd(prev))} · lo decide el jefe de almacén`:`Corte ${esc(fdt(bor.corte))}`}</div></div>${chip(editable?'borrador':bor.estado)}</div>
   ${adiOK?`<div class="row" style="margin-top:10px"><div class="seg"><button data-a="modo" data-v="proxima" aria-pressed="${U.modo!=='adicional'}" class="d">Próxima semana</button><button data-a="modo" data-v="adicional" aria-pressed="${U.modo==='adicional'}" class="c">Adicional de esta semana</button></div></div>`:''}
   ${!editable?`<p class="meta" style="margin-top:12px">Este pedido ya se envió. Síguelo en “Mis pedidos”.</p>`:`
   ${bor.tipo==='semanal'&&falt.length?`<h2>Faltantes que se agregan solos</h2><ul class="lines">${falt.map(f=>`<li class="ln bad"><div class="nm">${esc(nm(f.insumo).nombre)}<small>${esc(f.motivo)} · pedido anterior</small></div><b>${f.cant}</b></li>`).join('')}</ul>`:''}
   <h2>Mi pedido</h2>
   ${bor.lineas.length||auto.length?`<ul class="lines">${auto.map(l=>`<li class="ln" style="border-color:var(--accent)"><div class="nm">${esc(nm(l.insumo).nombre)}<small>Agregado solo por estar bajo el mínimo</small></div><span class="chip b">${l.pedida} · AUTO</span></li>`).join('')}${bor.lineas.map((l,i)=>`<li class="ln"><div class="nm">${esc(nm(l.insumo).nombre)}<small>${esc(nm(l.insumo).unidad)}${l.nuevo?' · <b style="color:var(--accent)">insumo nuevo</b>':''}</small></div><div class="qty"><button data-a="qty" data-i="${i}" data-d="-1" aria-label="Menos">−</button><input class="num" type="number" inputmode="numeric" min="1" id="q-${i}" value="${l.pedida}" data-c="qtyset" data-i="${i}" aria-label="Cantidad"><button data-a="qty" data-i="${i}" data-d="1" aria-label="Más">+</button></div></li>`).join('')}</ul>`:`<div class="empty" style="padding:14px">Elige insumos de la lista de abajo.</div>`}
   <h2>Agregar insumo</h2>
   <input class="search" id="buscar" placeholder="Buscar: cloro, bolsa, resma…" value="${esc(U.q)}" data-c="buscar" aria-label="Buscar insumo">
   ${q?'':`<div class="cat">${CATS2.map(c=>`<button data-a="cat" data-v="${esc(c)}" aria-pressed="${U.cat===c}">${esc(c)}</button>`).join('')}</div>`}
   <div class="picks">${picks.map(c=>`<button data-a="add" data-v="${esc(c.id)}">${esc(c.nombre)}<small>${esc(c.unidad)}${+c.min>0?' · crítico':''}</small></button>`).join('')||'<span class="meta">No hay insumos con ese nombre.</span>'}</div>
   <button class="btn ghost sm" style="margin-top:10px" data-a="nuevoOpen">¿No está en la lista? Pedir insumo nuevo</button>
   ${bor.tipo==='semanal'?`<h2>Conteo de críticos (obligatorio)</h2><ul class="lines">${CRIT.map(id=>{const v=bor.conteo?.[id];const empty=v===undefined||v==='';const low=!empty&&+v<IN[id].min;return `<li class="ln ${empty?'':low?'warn':'ok'}"><div class="nm">${esc(IN[id].nombre)}<small>¿Cuántos hay en tienda? Mínimo ${IN[id].min} ${esc(IN[id].unidad)}</small></div><input class="num ${empty?'need':''}" type="number" inputmode="numeric" min="0" id="c-${id}" value="${empty?'':v}" data-c="conteo" data-v="${id}" aria-label="Conteo ${esc(IN[id].nombre)}"></li>`}).join('')}</ul>`:''}
   <button class="btn pri full" style="margin-top:16px" data-a="enviar" data-id="${esc(bor.id)}" ${conteoOK&&total?'':'disabled'}>${conteoOK?(total?`Enviar pedido (${total} líneas)`:'Agrega al menos un insumo'):'Completa el conteo de críticos para enviar'}</button>`}
  </div>
  <div>
   <div class="card"><h3 style="margin:0">¿Se acabó algo y no puede esperar?</h3><p class="meta">El urgente le llega al jefe de almacén al momento, al teléfono.</p><button class="btn ghost" data-a="urgente">Pedido urgente</button></div>
   <h2>Mis pedidos</h2>
   ${mis.length?mis.slice(0,10).map(p=>`<div class="card" style="margin-bottom:10px"><div class="ch"><div><h3>${p.tipo==='semanal'?'Semanal':p.tipo==='urgente'?'Urgente':'Adicional'} · ${esc(fd(p.ts?.enviado))}</h3><div class="meta">${p.lineas.length} líneas</div></div>${chip(p.estado)}</div>${stepper(p)}
    <ul class="lines">${p.lineas.slice(0,6).map(l=>`<li class="ln ${l.rev==='compras'?'warn':''}"><div class="nm">${esc(nm(l.insumo)?.nombre||l.insumo)}${l.rev==='compras'?`<small>En Compras${etaDe(l.insumo)}</small>`:''}</div><b>${l.recibida??l.prep??l.pedida}</b></li>`).join('')}${p.lineas.length>6?`<li class="meta">y ${p.lineas.length-6} más</li>`:''}</ul></div>`).join(''):`<div class="empty">Todavía no has enviado pedidos.</div>`}
  </div>
 </div>`}
function vCatalogo(){
 const all=Object.values(IN).sort((a,b)=>a.cat.localeCompare(b.cat,'es')||a.nombre.localeCompare(b.nombre,'es'));
 return `<div class="card"><div class="row"><p class="meta" style="margin:0;flex:1;min-width:200px">${CATL.length} insumos activos. Lo que cambies aquí les aparece al momento a todas las tiendas. Mínimo mayor que 0 = insumo crítico (se cuenta cada lunes).</p><button class="btn pri sm" data-a="catNew">Agregar insumo</button></div>
 <details style="margin-top:10px"><summary class="meta" style="cursor:pointer">Ver y editar la lista completa</summary><div class="tbl" style="margin-top:8px"><table><tr><th>Insumo</th><th>Unidad</th><th>Categoría</th><th class="n">Mínimo</th><th>Activo</th></tr>${all.map(c=>`<tr style="${c.activo===false?'opacity:.5':''}"><td><input class="inp" style="min-width:150px;padding:6px 8px" id="cn-${esc(c.id)}" value="${esc(c.nombre)}" data-c="catEdit" data-f="nombre" data-id="${esc(c.id)}" aria-label="Nombre"></td><td><input class="inp" style="width:90px;padding:6px 8px" id="cu-${esc(c.id)}" value="${esc(c.unidad)}" data-c="catEdit" data-f="unidad" data-id="${esc(c.id)}" aria-label="Unidad"></td><td><select class="inp" style="padding:6px 8px" id="cc-${esc(c.id)}" data-c="catEdit" data-f="cat" data-id="${esc(c.id)}" aria-label="Categoría">${CATS2.map(k=>`<option ${k===c.cat?'selected':''}>${esc(k)}</option>`).join('')}</select></td><td class="n"><input class="num" style="width:64px;padding:5px" type="number" min="0" id="cm-${esc(c.id)}" value="${+c.min||0}" data-c="catEdit" data-f="min" data-id="${esc(c.id)}" aria-label="Mínimo"></td><td><input type="checkbox" id="ca-${esc(c.id)}" ${c.activo!==false?'checked':''} data-c="catEdit" data-f="activo" data-id="${esc(c.id)}" aria-label="Activo"></td></tr>`).join('')}</table></div></details></div>`}
function etaDe(ins){const c=S.compras[ins];return c?.eta?` · llega aprox. ${c.eta.split('-').reverse().join('/')}`:c?.estado==='llegado'?' · ya llegó al depósito':' · sin fecha aún'}

/* ----- Jefe de almacén ----- */
function vAlmacen(){
 const n=now(),ps=P();
 const decis=ps.filter(p=>p.estado==='enviado'&&p.tipo!=='semanal'&&!p.decision);
 const rev=ps.filter(p=>p.estado==='enviado'&&(p.tipo==='semanal'||p.decision==='esta'));
 const pos=ps.filter(p=>p.estado==='enviado'&&p.decision==='proxima');
 const listos=ps.filter(p=>p.estado==='listo');
 const enPrep=ps.filter(p=>['revisado','preparacion'].includes(p.estado));
 const desp=ps.filter(p=>p.estado==='despachado');
 const inc=ps.filter(p=>p.estado==='recibido');
 const sel=listos.filter(p=>U.ruta[p.id]);const selT=new Set(sel.map(p=>p.tienda));const sinPrep=enPrep.filter(p=>selT.has(p.tienda));
 return `<div class="eyebrow">Depósito</div><h1>Almacén</h1><p class="lead">Revisa cada línea (hay o no hay), decide los adicionales y marca la salida de ruta.</p>
 <div class="kpis" style="margin-top:14px">${[['Por revisar',rev.length,rev.some(p=>n-p.ts.enviado>24*H)?'a':''],['Adicionales y urgentes',decis.length,decis.length?'r':''],['En preparación',enPrep.length,''],['Listos para ruta',listos.length,''],['En camino',desp.length,desp.some(p=>n-p.ts.despachado>72*H)?'a':''],['Incidencias',inc.length,inc.length?'r':'']].map(([l,v,c])=>`<div class="kpi ${c}"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
 ${decis.length?`<h2>Adicionales y urgentes: decide</h2><div class="grid">${decis.map(p=>`<div class="card ${p.tipo==='urgente'?'urg':'hot'}"><div class="ch"><div><h3>${esc(TN[p.tienda])}</h3><div class="meta">${tipoChip(p)} · hace ${esc(dur(n-p.ts.enviado))}</div></div></div>${p.motivo?`<p style="margin:8px 0 0"><b>Motivo:</b> ${esc(p.motivo)}</p>`:''}<ul class="lines">${p.lineas.map(l=>`<li class="ln"><div class="nm">${esc(nm(l.insumo).nombre)}</div><b>${l.pedida}</b></li>`).join('')}</ul><div class="row" style="margin-top:12px"><button class="btn okb sm" data-a="decision" data-id="${esc(p.id)}" data-v="esta">Entra en esta ruta</button><button class="btn ghost sm" data-a="decision" data-id="${esc(p.id)}" data-v="proxima">Pasar a la próxima</button></div></div>`).join('')}</div>`:''}
 <h2>Revisión de pedidos</h2>
 ${rev.length?`<div class="grid">${rev.map(p=>{const allSet=p.lineas.every(l=>l.rev);const e=n-p.ts.enviado;return `<div class="card"><div class="ch"><div><h3>${esc(TN[p.tienda])}</h3><div class="meta">${tipoChip(p)} · enviado ${esc(fdt(p.ts.enviado))}</div></div><span class="chip ${e>48*H?'r':e>24*H?'a':''}">${esc(dur(e))}</span></div>
  <ul class="lines">${p.lineas.map((l,i)=>`<li class="ln ${l.rev==='disponible'?'ok':l.rev==='compras'?'warn':''}"><div class="nm">${esc(nm(l.insumo).nombre)}<small>${l.pedida} ${esc(nm(l.insumo).unidad)}${l.auto?' · auto por mínimo':''}${l.faltanteDe?' · faltante anterior':''}</small>${l.nuevo&&!l.nuevo.catalogo?`<span class="chip b" style="margin-top:4px">Nuevo</span> <button class="btn sm ghost" style="margin-top:4px;padding:3px 8px" data-a="toCat" data-id="${esc(p.id)}" data-i="${i}">Agregar al catálogo</button>`:''}</div><div class="seg"><button class="d" data-a="rev" data-id="${esc(p.id)}" data-i="${i}" data-v="disponible" aria-pressed="${l.rev==='disponible'}">Hay</button><button class="c" data-a="rev" data-id="${esc(p.id)}" data-i="${i}" data-v="compras" aria-pressed="${l.rev==='compras'}">No hay</button></div></li>`).join('')}</ul>
  <div class="row" style="margin-top:10px"><button class="btn sm ghost" data-a="revAll" data-id="${esc(p.id)}">Todo “Hay”</button><span class="spacer"></span><button class="btn pri sm" data-a="revisado" data-id="${esc(p.id)}" ${allSet?'':'disabled'}>${allSet?'Pasar a preparación':(k=>`Falta${k>1?'n':''} ${k} línea${k>1?'s':''}`)(p.lineas.filter(l=>!l.rev).length)}</button></div></div>`}).join('')}</div>`:`<div class="empty">No hay pedidos por revisar.</div>`}
 <h2>Salida de ruta</h2>
 ${listos.length?`<div class="card"><p class="meta" style="margin-top:0">Marca las tiendas que van en el camión. Al confirmar, a cada tienda le llega el aviso con su nota de entrega.</p><ul class="lines">${listos.map(p=>`<li class="ln"><input type="checkbox" id="r-${esc(p.id)}" data-c="ruta" data-id="${esc(p.id)}" ${U.ruta[p.id]?'checked':''}><label class="nm" for="r-${esc(p.id)}">${esc(TN[p.tienda])}<small>${p.tipo} · nota N.º ${esc(p.nota?.numero)} · ${p.lineas.filter(l=>l.prep>0).length} líneas</small></label></li>`).join('')}</ul>
  ${U.confirmRuta&&sinPrep.length?`<div class="alert r" style="margin-top:10px"><div><b>Ojo: ${[...new Set(sinPrep.map(p=>TN[p.tienda]))].map(esc).join(', ')} tiene${sinPrep.length>1?'n':''} otro pedido sin preparar.</b><small>Si sale así, ese pedido se queda para la próxima ruta.</small></div></div>`:''}
  <div class="row" style="margin-top:12px"><span class="spacer"></span>${U.confirmRuta&&sinPrep.length?`<button class="btn ghost sm" data-a="rutaCancel">Esperar</button><button class="btn okb sm" data-a="salida" data-force="1">Salir igual</button>`:`<button class="btn okb sm" data-a="salida" ${sel.length?'':'disabled'}>Marcar salida de ruta (${sel.length})</button>`}</div></div>`:`<div class="empty">No hay pedidos listos para despacho.</div>`}
 ${inc.length?`<h2>Incidencias de recepción</h2><div class="grid">${inc.map(p=>`<div class="card urg"><div class="ch"><div><h3>${esc(TN[p.tienda])}</h3><div class="meta">Recibido ${esc(fdt(p.ts.recibido))} · nota N.º ${esc(p.nota?.numero)}</div></div>${fotoTag(p.fotoNota)}</div><ul class="lines">${p.lineas.filter(l=>(l.recibida??0)!==(l.prep??0)).map(l=>`<li class="ln bad"><div class="nm">${esc(nm(l.insumo).nombre)}<small>Nota: ${l.prep} · Contó la tienda: ${l.recibida}</small></div><b>${(l.recibida??0)-(l.prep??0)}</b></li>`).join('')}</ul><button class="btn sm" style="margin-top:10px" data-a="resolver" data-id="${esc(p.id)}">Marcar resuelta</button></div>`).join('')}</div>`:''}
 ${pos.length?`<h2>Pasados a la próxima semana</h2><div class="grid">${pos.map(p=>`<div class="card"><h3 style="margin:0">${esc(TN[p.tienda])}</h3><div class="meta">${tipoChip(p)} · ${p.lineas.length} líneas</div><button class="btn sm ghost" style="margin-top:10px" data-a="decision" data-id="${esc(p.id)}" data-v="esta">Revisar ahora</button></div>`).join('')}</div>`:''}
 <h2>Catálogo de insumos</h2>${vCatalogo()}
 ${desp.length?`<h2>En camino</h2><div class="tbl card"><table><tr><th>Tienda</th><th>Salió</th><th>Sin confirmar</th></tr>${desp.map(p=>{const e=n-p.ts.despachado;return `<tr><td>${esc(TN[p.tienda])}</td><td>${esc(fdt(p.ts.despachado))}</td><td><span class="chip ${e>5*D?'r':e>72*H?'a':''}">${esc(dur(e))}</span></td></tr>`}).join('')}</table></div>`:''}`}

/* ----- Preparación ----- */
function vPrep(){
 const ps=P().filter(p=>['revisado','preparacion'].includes(p.estado)).sort((a,b)=>a.ts.revisado-b.ts.revisado);
 const p=U.open&&S.pedidos[U.open]&&['revisado','preparacion'].includes(S.pedidos[U.open].estado)?S.pedidos[U.open]:null;
 if(!p)return `<div class="eyebrow">Depósito</div><h1>Preparación</h1><p class="lead">Elige un pedido. Paso 1: confirma cada línea. Paso 2: con lo preparado procesas la nota de entrega y tomas la foto del bulto.</p>
  ${ps.length?`<div class="grid" style="margin-top:14px">${ps.map(p=>`<div class="card"><div class="ch"><div><h3>${esc(TN[p.tienda])}</h3><div class="meta">${tipoChip(p)} · revisado ${esc(fdt(p.ts.revisado))}</div></div>${chip(p.estado)}</div><p class="meta">${p.lineas.filter(l=>l.rev==='disponible').length} líneas por preparar${p.lineas.some(l=>l.rev==='compras')?` · ${p.lineas.filter(l=>l.rev==='compras').length} en Compras`:''}</p><button class="btn pri sm" data-a="openPrep" data-id="${esc(p.id)}">Preparar</button></div>`).join('')}</div>`:`<div class="empty" style="margin-top:14px">No hay pedidos por preparar.</div>`}`;
 const L=p.lineas.map((l,i)=>({...l,i})).filter(l=>l.rev==='disponible');
 const sinRes=L.filter(l=>l.prep===undefined||l.prep===null||(l.prep<l.pedida&&!l.motivoPrep));
 const miss=[];if(sinRes.length)miss.push(`${sinRes.length} línea${sinRes.length>1?'s':''}`);else{if(!p.nota?.numero||!p.nota?.archivo)miss.push('nota de entrega');if(!p.fotoBulto)miss.push('foto del bulto')}
 return `<button class="btn ghost sm" data-a="back">← Pedidos</button>
 <div class="eyebrow" style="margin-top:14px">Preparar</div><h1>${esc(TN[p.tienda])}</h1><p class="lead">${tipoChip(p)} Paso 1: escribe cuánto metiste de cada insumo. Paso 2: con eso procesas la nota de entrega y tomas la foto del bulto.</p>
 <div class="two" style="margin-top:14px"><div class="card"><h3 style="margin:0">Paso 1 · Líneas (${L.length-sinRes.length}/${L.length})</h3>
  <ul class="lines">${L.map(l=>{const done=!(l.prep===undefined||l.prep===null);const short=done&&l.prep<l.pedida;return `<li class="ln ${done?(short?(l.motivoPrep?'warn':'bad'):'ok'):''}" style="flex-wrap:wrap"><div class="nm">${esc(nm(l.insumo).nombre)}<small>Pedido: ${l.pedida} ${esc(nm(l.insumo).unidad)}</small></div><input class="num ${done?'':'need'}" type="number" inputmode="numeric" min="0" id="p-${l.i}" placeholder="?" value="${done?l.prep:''}" data-c="prep" data-id="${esc(p.id)}" data-i="${l.i}" aria-label="Cantidad preparada">${!done?`<button class="btn sm ghost" data-a="prepAll" data-id="${esc(p.id)}" data-i="${l.i}">Completo</button>`:''}${short?`<select class="inp" style="flex-basis:100%" id="m-${l.i}" data-c="motivo" data-id="${esc(p.id)}" data-i="${l.i}" aria-label="Motivo"><option value="">Motivo de la diferencia…</option>${MOTIVOS.map(m=>`<option ${l.motivoPrep===m?'selected':''}>${m}</option>`).join('')}</select>`:''}</li>`}).join('')}
  ${p.lineas.filter(l=>l.rev==='compras').map(l=>`<li class="ln mute"><div class="nm">${esc(nm(l.insumo).nombre)}<small>No hay en depósito · pasa a Compras</small></div><span class="chip a">En Compras</span></li>`).join('')}</ul></div>
 <div><div class="card"><h3 style="margin:0">Paso 2 · Nota de entrega y bulto</h3>
  ${sinRes.length?`<div class="empty" style="margin-top:10px">Primero confirma todas las líneas. La nota de entrega se procesa con lo que de verdad metiste en el bulto.</div>`:`
  <p class="meta">Procesa la nota de entrega con estas cantidades:</p>
  <ul class="lines">${L.filter(l=>l.prep>0).map(l=>`<li class="ln"><div class="nm">${esc(nm(l.insumo).nombre)}<small>${esc(nm(l.insumo).unidad)}</small></div><b>${l.prep}</b></li>`).join('')}</ul>
  <label class="f" for="nota">N.º de nota de entrega</label><input class="inp" id="nota" inputmode="numeric" placeholder="Ej. 000482" value="${esc(p.nota?.numero||'')}" data-c="notaNum" data-id="${esc(p.id)}">
  <label class="f" for="notaF">Foto o PDF de la nota de entrega</label><div class="photo"><input type="file" id="notaF" accept="image/*,application/pdf" data-c="notaFile" data-id="${esc(p.id)}">${U.busy.notaFile?'<span class="meta">Subiendo…</span>':fotoTag(p.nota?.archivo)}</div>
  <label class="f" for="foto">Foto del bulto con su hablador</label><div class="photo"><input type="file" id="foto" accept="image/*" capture="environment" data-c="fotoBulto" data-id="${esc(p.id)}">${U.busy.fotoBulto?'<span class="meta">Subiendo…</span>':fotoTag(p.fotoBulto)}</div>
  ${DEMO?`<p class="meta">Demo: <button class="btn sm ghost" data-a="demoFotos" data-id="${esc(p.id)}">Usar archivos de prueba</button></p>`:''}`}
  <button class="btn full ${miss.length?'':'pri'}" style="margin-top:14px" data-a="listo" data-id="${esc(p.id)}" ${miss.length?'disabled':''}>${miss.length?`<span class="lock"><span>Listo para despacho</span><small>Falta: ${miss.join(' · ')}</small></span>`:'Listo para despacho'}</button></div></div></div>`}

/* ----- Compras ----- */
function vCompras(){
 const cs=Object.values(S.compras).sort((a,b)=>a.creado-b.creado);const pend=cs.filter(c=>c.estado==='pendiente'),lleg=cs.filter(c=>c.estado==='llegado').slice(-20).reverse();const n=now();
 return `<div class="eyebrow">Compras</div><h1>Faltantes del depósito</h1><p class="lead">Lo que el almacén no tiene llega agrupado por insumo. Pon la fecha estimada y marca cuando llegue al depósito.</p>
 <h2>Pendientes</h2>${pend.length?`<div class="grid">${pend.map(c=>{const tot=c.lineas.reduce((s,l)=>s+l.cant,0);const e=n-c.creado;return `<div class="card ${!c.eta&&e>48*H?'urg':''}"><h3 style="margin:0">${esc(nm(c.insumo).nombre)}</h3><div class="meta">${new Set(c.lineas.map(l=>l.tienda)).size} tiendas · ${tot} ${esc(nm(c.insumo).unidad)} · hace ${esc(dur(e))}</div>
  <ul class="lines">${c.lineas.map(l=>`<li class="ln"><div class="nm">${esc(TN[l.tienda])}</div><b>${l.cant}</b></li>`).join('')}</ul>
  <label class="f" for="eta-${c.insumo}">Fecha estimada de llegada</label><input class="inp" type="date" id="eta-${c.insumo}" value="${esc(c.eta||'')}" data-c="eta" data-id="${c.insumo}">
  <button class="btn okb sm" style="margin-top:10px" data-a="llego" data-id="${c.insumo}">Llegó al depósito</button></div>`}).join('')}</div>`:`<div class="empty">No hay solicitudes pendientes.</div>`}
 ${lleg.length?`<h2>Recibidas en depósito</h2><div class="tbl card"><table><tr><th>Insumo</th><th>Llegó</th><th class="n">Cantidad</th></tr>${lleg.map(c=>`<tr><td>${esc(nm(c.insumo).nombre)}</td><td>${esc(fdt(c.llego))}</td><td class="n">${c.lineas.reduce((s,l)=>s+l.cant,0)}</td></tr>`).join('')}</table></div>`:''}`}

/* ----- Dirección ----- */
function vDireccion(){
 const A=alertas(),ps=P().filter(p=>p.estado!=='borrador');
 const filas=TIENDAS.map(([c,nm])=>{const mine=ps.filter(p=>p.tienda===c);const rec=mine.filter(p=>p.ts?.recibido);const ls=rec.flatMap(p=>p.lineas);const comp=ls.filter(l=>(l.recibida??0)>=l.pedida).length;const dias=rec.length?rec.reduce((s,p)=>s+(p.ts.recibido-p.ts.enviado),0)/rec.length/D:null;return {nm,ped:mine.length,pct:ls.length?Math.round(comp/ls.length*100):null,dias,falt:faltantesAbiertos(c).length,abiertos:mine.filter(p=>p.estado!=='cerrado').length}}).filter(f=>f.ped);
 const users=Object.entries(S.usuarios).sort((a,b)=>(a[1].rol?1:0)-(b[1].rol?1:0)||String(a[1].email).localeCompare(b[1].email));
 const mails=Object.values(S.notifs).sort((a,b)=>b.ts-a.ts).slice(0,12);
 return `<div class="eyebrow">Operaciones y Logística</div><h1>Dirección</h1><p class="lead">Alertas que escalan solas, cumplimiento por tienda, usuarios y los avisos del sistema.</p>
 <h2>Alertas activas (${A.length})</h2>${A.length?`<div style="display:flex;flex-direction:column;gap:8px">${A.map(([c,t,s])=>`<div class="alert ${c==='r'?'r':''}"><div><b>${esc(t)}</b><small>${s}</small></div></div>`).join('')}</div>`:`<div class="empty">Nada quieto. Todo se está moviendo.</div>`}
 <h2>Cumplimiento por tienda</h2>${filas.length?`<div class="tbl card"><table><tr><th>Tienda</th><th class="n">Pedidos</th><th class="n">Abiertos</th><th class="n">% completas</th><th class="n">Días prom.</th><th class="n">Faltantes</th></tr>${filas.map(f=>`<tr><td>${esc(f.nm)}</td><td class="n">${f.ped}</td><td class="n">${f.abiertos}</td><td class="n">${f.pct===null?'—':f.pct+'%'}</td><td class="n">${f.dias===null?'—':f.dias.toFixed(1)}</td><td class="n">${f.falt}</td></tr>`).join('')}</table></div>`:`<div class="empty">Aún no hay pedidos.</div>`}
 <h2>Catálogo de insumos</h2>${vCatalogo()}
 <h2>Usuarios</h2>${DEMO?`<div class="empty">En la app real aquí asignas el rol y la tienda de cada persona que se registra.</div>`:users.length?`<div class="tbl card"><table><tr><th>Correo</th><th>Nombre</th><th>Rol</th><th>Tienda</th></tr>${users.map(([uid,u])=>`<tr><td>${esc(u.email)}${u.rol?'':' <span class="chip a">Nuevo</span>'}</td><td><input class="inp" style="min-width:120px;padding:6px 8px" id="un-${uid}" value="${esc(u.nombre||'')}" data-c="uNombre" data-id="${uid}" aria-label="Nombre"></td><td><select class="inp" style="padding:6px 8px" id="ur-${uid}" data-c="uRol" data-id="${uid}" aria-label="Rol"><option value="">Sin rol</option>${ROLES.map(([k,l])=>`<option value="${k}" ${u.rol===k?'selected':''}>${l}</option>`).join('')}</select></td><td>${u.rol==='tienda'?`<select class="inp" style="padding:6px 8px" id="ut-${uid}" data-c="uTienda" data-id="${uid}" aria-label="Tienda"><option value="">Elegir…</option>${TIENDAS.map(([c,n])=>`<option value="${c}" ${u.tienda===c?'selected':''}>${esc(n)}</option>`).join('')}</select>`:'—'}</td></tr>`).join('')}</table></div>`:`<div class="empty">Nadie se ha registrado todavía.</div>`}
 <h2>Últimos avisos del sistema</h2>${mails.length?mails.map(mailHTML).join(''):`<div class="empty">Sin avisos todavía.</div>`}`}
function mailHTML(m){const to=m.para.startsWith('tienda:')?'Tienda '+(TN[m.para.slice(7)]||''):RN[m.para]||m.para;return `<div class="mail" ${m.urg?'style="border-color:var(--bad)"':''}><small>${esc(fdt(m.ts))} · para ${esc(to)}</small><b>${esc(m.titulo)}</b><span>${esc(m.texto)}</span></div>`}

/* ----- Capas: bandeja, menú, urgente, recepción ----- */
function renderLayer(){
 const L=$('layer');let h='';
 if(U.bandeja){const mine=Object.values(S.notifs).filter(m=>paraMi(m.para)).sort((a,b)=>b.ts-a.ts);h+=`<div class="drawer" role="dialog" aria-label="Bandeja"><div class="ch"><h3 style="margin:0">Bandeja</h3><button class="btn sm ghost" data-a="bandeja">Cerrar</button></div><p class="meta">Los mismos avisos que llegan al teléfono y por correo.</p>${mine.length?mine.slice(0,60).map(mailHTML).join(''):'<div class="empty">Sin mensajes.</div>'}</div>`}
 if(U.menu)h+=`<div class="modalbg"><div class="modal" role="dialog" aria-label="Mi cuenta"><h3 style="margin:0">${esc(U.me.nombre||U.me.email)}</h3><p class="meta">${esc(U.me.email)} · ${esc(RN[U.me.rol]||'')}${U.me.tienda?' · '+esc(TN[U.me.tienda]):''}</p><div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn ghost" data-a="menu">Cerrar</button>${DEMO?'':'<button class="btn" data-a="salir">Cerrar sesión</button>'}</div></div></div>`;
 if(U.modal==='nuevo'){h+=`<div class="modalbg"><div class="modal" role="dialog" aria-label="Insumo nuevo"><h3 style="margin:0">Pedir insumo nuevo</h3><p class="meta">Para algo que no está en la lista. El almacén lo ve marcado como nuevo y puede agregarlo al catálogo.</p>
  <label class="f" for="nNom">¿Qué necesitas?</label><input class="inp" id="nNom" placeholder="Ej. Vasos plásticos de 7 oz">
  <div class="row" style="align-items:flex-end"><div style="flex:1;min-width:120px"><label class="f" for="nUni">Unidad</label><select class="inp" id="nUni">${UNIDADES.map(u=>`<option>${u}</option>`).join('')}</select></div><div style="width:110px"><label class="f" for="nCant">Cantidad</label><input class="inp" type="number" inputmode="numeric" min="1" id="nCant" value="1"></div></div>
  <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn ghost" data-a="modalClose">Cancelar</button><button class="btn pri" data-a="nuevoSend">Agregar al pedido</button></div></div></div>`}
 if(U.modal==='cat'){const f=U.catForm||{};h+=`<div class="modalbg"><div class="modal" role="dialog" aria-label="Agregar al catálogo"><h3 style="margin:0">Agregar al catálogo</h3><p class="meta">Desde que lo guardes, todas las tiendas lo ven en su lista.</p>
  <label class="f" for="kNom">Nombre</label><input class="inp" id="kNom" value="${esc(f.nombre||'')}">
  <div class="row"><div style="flex:1;min-width:120px"><label class="f" for="kUni">Unidad</label><input class="inp" id="kUni" list="unis" value="${esc(f.unidad||'unidad')}"><datalist id="unis">${UNIDADES.map(u=>`<option value="${u}">`).join('')}</datalist></div>
  <div style="flex:1;min-width:140px"><label class="f" for="kCat">Categoría</label><select class="inp" id="kCat">${CATS2.map(k=>`<option ${k===(f.cat||'Limpieza')?'selected':''}>${esc(k)}</option>`).join('')}</select></div></div>
  <label class="f" for="kMin">Mínimo en tienda (0 si no es crítico)</label><input class="inp" type="number" min="0" id="kMin" value="0">
  <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn ghost" data-a="modalClose">Cancelar</button><button class="btn pri" data-a="catSave">Guardar en el catálogo</button></div></div></div>`}
 if(U.modal==='urgente'){h+=`<div class="modalbg"><div class="modal" role="dialog" aria-label="Pedido urgente"><h3 style="margin:0">Pedido urgente · ${esc(TN[U.tienda])}</h3>
  <label class="f" for="uIns">Insumo</label><select class="inp" id="uIns">${CATL.map(c=>`<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}</select>
  <label class="f" for="uCant">Cantidad</label><input class="inp" type="number" inputmode="numeric" min="1" id="uCant" value="1">
  <label class="f" for="uMot">Motivo (obligatorio)</label><input class="inp" id="uMot" placeholder="Ej. Se acabaron las bolsas pequeñas">
  <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn ghost" data-a="modalClose">Cancelar</button><button class="btn danger" data-a="urgenteSend">Enviar urgente</button></div></div></div>`}
 if(U.modal==='recv'){const p=S.pedidos[U.open];if(p&&p.estado==='despachado'){const R=U.recv;const L2=p.lineas.map((l,i)=>({...l,i})).filter(l=>l.prep>0);const all=L2.every(l=>R[l.i]!==undefined&&R[l.i]!=='');const dif=L2.filter(l=>R[l.i]!==undefined&&R[l.i]!==''&&+R[l.i]!==l.prep);
  h+=`<div class="modalbg"><div class="modal" role="dialog" aria-label="Recibir pedido"><h3 style="margin:0">Recibir · nota N.º ${esc(p.nota?.numero)}</h3><p class="meta">Cuenta cada insumo y escribe lo que llegó. Los campos arrancan vacíos a propósito.</p>
  <ul class="lines">${L2.map(l=>{const v=R[l.i];const has=v!==undefined&&v!=='';const bad=has&&+v!==l.prep;return `<li class="ln ${has?(bad?'bad':'ok'):''}"><div class="nm">${esc(nm(l.insumo).nombre)}${bad?`<small style="color:var(--bad)">${+v-l.prep>0?'+':''}${+v-l.prep} vs. nota de entrega</small>`:''}</div><input class="num ${has?'':'need'}" type="number" inputmode="numeric" min="0" id="rv-${l.i}" value="${has?esc(v):''}" data-c="recv" data-i="${l.i}" aria-label="Contado"></li>`}).join('')}
  ${p.lineas.filter(l=>!(l.prep>0)).map(l=>`<li class="ln mute"><div class="nm">${esc(nm(l.insumo).nombre)}<small>No vino: ${esc(l.rev==='compras'?'En Compras':l.motivoPrep||'')} · pasa al próximo pedido</small></div></li>`).join('')}</ul>
  <label class="f" for="rvF">Foto de la nota de entrega firmada y sellada</label><div class="photo"><input type="file" id="rvF" accept="image/*" capture="environment" data-c="recvFoto">${U.busy.recvFoto?'<span class="meta">Subiendo…</span>':fotoTag(R.foto)}</div>
  ${DEMO?`<button class="btn sm ghost" style="margin-top:8px" data-a="recvDemo">Usar foto de prueba</button>`:''}
  ${dif.length?`<div class="alert r" style="margin-top:12px"><div><b>${dif.length} diferencia${dif.length>1?'s':''} con la nota</b><small>Se abre una incidencia para el almacén y el faltante pasa solo al próximo pedido.</small></div></div>`:''}
  <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn ghost" data-a="modalClose">Cancelar</button><button class="btn pri" data-a="recvOK" ${all&&R.foto?'':'disabled'}>${all?(R.foto?'Confirmar recepción':'Falta la foto de la nota'):'Cuenta todas las líneas'}</button></div></div></div>`}}
 L.innerHTML=h}

/* ---------- Acciones ---------- */
const getP=id=>clone(S.pedidos[id]);
function curDraftId(){const t=U.tienda,n=now(),corte=corteDe(n),prev=corte-7*D;return (U.modo==='adicional'&&n-prev<48*H)?`${t}_${iso(prev)}_ADI`:`${t}_${iso(corte)}`}
function newDraft(id){const adi=id.endsWith('_ADI');const corte=corteDe(now());return {id,tienda:U.tienda,tipo:adi?'adicional':'semanal',corte:adi?corte-7*D:corte,estado:'borrador',lineas:[],conteo:{}}}
const A={
 view:el=>{U.view=el.dataset.v;if(DEMO)store('demoRol',U.view);U.open=null;U.bandeja=false;render()},
 bandeja:()=>{U.bandeja=!U.bandeja;render()},
 menu:()=>{U.menu=!U.menu;render()},
 async salir(){U.menu=false;await auth.signOut()},
 async olvide(){const em=$('em').value.trim();if(!em){$('err').textContent='Escribe tu correo arriba y vuelve a tocar aquí.';return}try{await auth.sendPasswordResetEmail(em);$('err').textContent='Te enviamos un correo para cambiar la contraseña.'}catch(e){$('err').textContent='No pudimos enviar el correo. Revisa que esté bien escrito.'}},
 cat:el=>{U.cat=el.dataset.v;render()},
 modo:el=>{U.modo=el.dataset.v;render()},
 back:()=>{U.open=null;render()},
 modalClose:()=>{U.modal=null;U.recv={};render()},
 async add(el){const id=curDraftId();const p=S.pedidos[id]?getP(id):newDraft(id);if(p.estado!=='borrador')return;const ex=p.lineas.find(l=>l.insumo===el.dataset.v);if(ex)ex.pedida++;else p.lineas.push({insumo:el.dataset.v,pedida:1});await put('pedidos',id,p)},
 async qty(el){const id=curDraftId();const p=getP(id);const l=p.lineas[+el.dataset.i];l.pedida+=+el.dataset.d;if(l.pedida<1)p.lineas.splice(+el.dataset.i,1);await put('pedidos',id,p)},
 async enviar(el){const p=getP(el.dataset.id);if(!p||p.estado!=='borrador')return;const t=p.tienda;
  if(p.tipo==='semanal'){p.lineas.push(...autoLineas(p.conteo));for(const x of faltantesAbiertos(t)){p.lineas.push({insumo:x.insumo,pedida:x.cant,faltanteDe:x.pid});const o=getP(x.pid);o.lineas[x.i].arrastrada=true;await put('pedidos',o.id,o)}}
  p.estado='enviado';p.ts={enviado:now()};await savePedido(p,'Envió el pedido');
  await notif('almacen',p.tipo==='adicional'?`${TN[t]} agregó un adicional después del corte`:`Nuevo pedido semanal de ${TN[t]}`,`${p.lineas.length} líneas. ${p.tipo==='adicional'?'Decide si entra en esta ruta.':'Revísalo en 24 horas.'}`,p.tipo==='adicional');
  U.modo='proxima';toast('Pedido enviado. Le llegó al almacén.')},
 urgente:()=>{U.modal='urgente';render()},
 nuevoOpen:()=>{U.modal='nuevo';render()},
 async nuevoSend(){const nom=$('nNom').value.trim(),uni=$('nUni').value,c=Math.round(+$('nCant').value);if(nom.length<3){toast('Escribe qué insumo necesitas.');return}if(!(c>0)){toast('La cantidad debe ser mayor que cero.');return}
  const ya=CATL.find(x=>x.nombre.toLowerCase()===nom.toLowerCase());const id=curDraftId();const p=S.pedidos[id]?getP(id):newDraft(id);if(p.estado!=='borrador')return;
  if(ya){const ex=p.lineas.find(l=>l.insumo===ya.id);if(ex)ex.pedida+=c;else p.lineas.push({insumo:ya.id,pedida:c});toast('Ese insumo ya estaba en la lista. Lo agregamos.')}
  else{p.lineas.push({insumo:'X-'+Date.now().toString(36),pedida:c,nuevo:{nombre:nom,unidad:uni}});toast('Insumo nuevo agregado al pedido.')}
  U.modal=null;await put('pedidos',id,p)},
 toCat:el=>{const p=S.pedidos[el.dataset.id];const l=p.lineas[+el.dataset.i];U.catForm={nombre:l.nuevo.nombre,unidad:l.nuevo.unidad,from:{pid:p.id,i:+el.dataset.i}};U.modal='cat';render()},
 catNew:()=>{U.catForm={};U.modal='cat';render()},
 async catSave(){const nom=$('kNom').value.trim();if(nom.length<3){toast('Escribe el nombre del insumo.');return}
  const base=nom.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,'').slice(0,8)||'INS';const id=base+'-'+Date.now().toString(36).slice(-4);
  const doc={nombre:nom,unidad:$('kUni').value.trim()||'unidad',cat:$('kCat').value,min:Math.max(0,Math.round(+$('kMin').value||0)),activo:true,creado:now()};
  await put('catalogo',id,doc);const f=U.catForm||{};if(f.from){const p=getP(f.from.pid);if(p&&p.lineas[f.from.i]){p.lineas[f.from.i].nuevo.catalogo=id;await put('pedidos',p.id,p)}}
  U.modal=null;U.catForm=null;toast('Agregado al catálogo.');render()},
 async urgenteSend(){const ins=$('uIns').value,c=+$('uCant').value,m=$('uMot').value.trim();if(!m){toast('Escribe el motivo del urgente.');return}if(!(c>0)){toast('La cantidad debe ser mayor que cero.');return}
  const id=`${U.tienda}_URG_${Date.now().toString(36)}`;const p={id,tienda:U.tienda,tipo:'urgente',motivo:m,corte:corteDe(now()),estado:'enviado',lineas:[{insumo:ins,pedida:c}],ts:{enviado:now()}};U.modal=null;await savePedido(p,'Pidió urgente');await notif('almacen',`URGENTE · ${TN[U.tienda]}: ${nm(ins).nombre} × ${c}`,`Motivo: ${m}`,true);toast('Urgente enviado al jefe de almacén.')},
 openRecv:el=>{U.open=el.dataset.id;U.modal='recv';U.recv={};render()},
 recvDemo:()=>{U.recv.foto={nombre:'nota_firmada.jpg'};render()},
 async recvOK(){const p=getP(U.open),R=U.recv;let inc=false;p.lineas.forEach((l,i)=>{if(l.prep>0){l.recibida=+R[i];if(l.recibida!==l.prep)inc=true}else l.recibida=0});p.fotoNota=R.foto;p.ts.recibido=now();p.estado=inc?'recibido':'cerrado';
  U.modal=null;U.recv={};await savePedido(p,inc?'Recibió con diferencias':'Recibió conforme');
  if(inc){await notif('almacen',`Diferencia en recepción · ${TN[p.tienda]}`,`Nota N.º ${p.nota?.numero}: lo contado no coincide. Revisa la incidencia.`,true);await notif('direccion',`Incidencia abierta · ${TN[p.tienda]}`,`Nota N.º ${p.nota?.numero}`)}
  toast(inc?'Recibido. Se abrió una incidencia para el almacén.':'Recibido y cerrado.')},
 async decision(el){const p=getP(el.dataset.id);p.decision=el.dataset.v;await savePedido(p,el.dataset.v==='esta'?'Entra en esta ruta':'Pasa a la próxima semana');await notif('tienda:'+p.tienda,el.dataset.v==='esta'?'Tu adicional entra en esta ruta':'Tu adicional pasa a la próxima semana',`${p.lineas.length} líneas`)},
 async rev(el){const p=getP(el.dataset.id);p.lineas[+el.dataset.i].rev=el.dataset.v;await put('pedidos',p.id,p)},
 async revAll(el){const p=getP(el.dataset.id);p.lineas.forEach(l=>{if(!l.rev)l.rev='disponible'});await put('pedidos',p.id,p)},
 async revisado(el){const p=getP(el.dataset.id);if(!p.lineas.every(l=>l.rev))return;p.estado='revisado';p.ts.revisado=now();p.lineas.forEach(l=>{if(l.rev==='compras'){l.prep=0;l.motivoPrep='En Compras'}});
  await savePedido(p,'Revisó: pasa a preparación');
  for(const l of p.lineas.filter(l=>l.rev==='compras')){const c=S.compras[l.insumo]&&S.compras[l.insumo].estado==='pendiente'?clone(S.compras[l.insumo]):{insumo:l.insumo,nombre:nm(l.insumo).nombre,unidad:nm(l.insumo).unidad,estado:'pendiente',eta:null,lineas:[],creado:now()};c.lineas.push({pedido:p.id,tienda:p.tienda,cant:l.pedida});await put('compras',l.insumo,c);await notif('compras',`Falta en depósito: ${nm(l.insumo).nombre}`,`${TN[p.tienda]} pidió ${l.pedida}. Pon la fecha estimada.`)}
  await notif('prep',`Pedido para preparar · ${TN[p.tienda]}`,`${p.lineas.filter(l=>l.rev==='disponible').length} líneas`);toast('Pasó a preparación.')},
 rutaCancel:()=>{U.confirmRuta=false;render()},
 async salida(el){const sel=P().filter(p=>p.estado==='listo'&&U.ruta[p.id]);const selT=new Set(sel.map(p=>p.tienda));const sinPrep=P().filter(p=>['revisado','preparacion'].includes(p.estado)&&selT.has(p.tienda));
  if(sinPrep.length&&!el.dataset.force){U.confirmRuta=true;render();return}
  for(const p0 of sel){const p=clone(p0);p.estado='despachado';p.ts.despachado=now();await savePedido(p,'Salió en la ruta');await notif('tienda:'+p.tienda,'Tu pedido de insumos salió',`Nota de entrega N.º ${p.nota?.numero} · ${p.lineas.filter(l=>l.prep>0).length} líneas. Cuéntalo al recibir.`)}
  U.ruta={};U.confirmRuta=false;toast(`Salió la ruta con ${sel.length} pedido${sel.length>1?'s':''}.`)},
 async resolver(el){const p=getP(el.dataset.id);p.estado='cerrado';p.ts.resuelto=now();await savePedido(p,'Resolvió la incidencia')},
 async openPrep(el){U.open=el.dataset.id;const p=getP(el.dataset.id);if(p.estado==='revisado'){p.estado='preparacion';p.ts.preparacion=now();await savePedido(p,'Empezó a preparar')}else render()},
 async prepAll(el){const p=getP(el.dataset.id);const l=p.lineas[+el.dataset.i];l.prep=l.pedida;delete l.motivoPrep;await put('pedidos',p.id,p)},
 async demoFotos(el){const p=getP(el.dataset.id);p.nota=p.nota||{};p.nota.numero=p.nota.numero||String(Math.floor(100000+Math.random()*899999));p.nota.archivo={nombre:'nota_'+p.nota.numero+'.pdf'};p.fotoBulto={nombre:'bulto_'+p.tienda+'.jpg'};await put('pedidos',p.id,p)},
 async listo(el){const p=getP(el.dataset.id);p.estado='listo';p.ts.listo=now();U.open=null;await savePedido(p,'Listo para despacho');await notif('almacen',`Listo para despacho · ${TN[p.tienda]}`,`Nota N.º ${p.nota.numero}. Inclúyelo en la próxima salida de ruta.`);toast('Listo para despacho.')},
 async llego(el){const c=clone(S.compras[el.dataset.id]);c.estado='llegado';c.llego=now();await put('compras',c.insumo,c);await notif('almacen',`Llegó al depósito: ${nm(c.insumo).nombre}`,`Puede salir en la próxima ruta a ${[...new Set(c.lineas.map(l=>TN[l.tienda]))].join(', ')}.`);for(const t of new Set(c.lineas.map(l=>l.tienda)))await notif('tienda:'+t,`${nm(c.insumo).nombre} llegó al depósito`,'Va en tu próximo pedido como faltante.');toast('Marcado como recibido en depósito.')}
};
async function conFoto(el,key,fn){const f=el.files[0];if(!f)return;U.busy[key]=true;render(true);try{const r=await subirFoto(f,el.dataset.id||U.open,key);await fn(r)}catch(e){toast('No se pudo subir el archivo. Revisa la conexión.')}U.busy[key]=false;render(true)}
const C={
 async qtyset(el){const id=curDraftId();const p=getP(id);const v=Math.round(+el.value);if(v>=1)p.lineas[+el.dataset.i].pedida=v;else p.lineas.splice(+el.dataset.i,1);await put('pedidos',id,p)},
 async conteo(el){const id=curDraftId();const p=S.pedidos[id]?getP(id):newDraft(id);p.conteo=p.conteo||{};if(el.value==='')delete p.conteo[el.dataset.v];else p.conteo[el.dataset.v]=Math.max(0,Math.round(+el.value));await put('pedidos',id,p)},
 buscar(el){U.q=el.value;render(true);const b=$('buscar');if(b){b.focus();b.setSelectionRange(b.value.length,b.value.length)}},
 ruta(el){U.ruta[el.dataset.id]=el.checked;U.confirmRuta=false;render()},
 async prep(el){const p=getP(el.dataset.id);const l=p.lineas[+el.dataset.i];if(el.value===''){delete l.prep}else{l.prep=Math.max(0,Math.round(+el.value));if(l.prep>l.pedida){l.prep=l.pedida;toast('No se puede preparar más de lo pedido.')}if(l.prep>=l.pedida)delete l.motivoPrep}await put('pedidos',p.id,p)},
 async motivo(el){const p=getP(el.dataset.id);const l=p.lineas[+el.dataset.i];if(el.value)l.motivoPrep=el.value;else delete l.motivoPrep;await put('pedidos',p.id,p)},
 async notaNum(el){const p=getP(el.dataset.id);p.nota=p.nota||{};p.nota.numero=el.value.trim();await put('pedidos',p.id,p)},
 notaFile(el){return conFoto(el,'notaFile',async r=>{const p=getP(el.dataset.id);p.nota=p.nota||{};p.nota.archivo=r;await put('pedidos',p.id,p)})},
 fotoBulto(el){return conFoto(el,'fotoBulto',async r=>{const p=getP(el.dataset.id);p.fotoBulto=r;await put('pedidos',p.id,p)})},
 async eta(el){const c=clone(S.compras[el.dataset.id]);c.eta=el.value||null;await put('compras',c.insumo,c);if(c.eta)for(const t of new Set(c.lineas.map(l=>l.tienda)))await notif('tienda:'+t,`${nm(c.insumo).nombre}: llega aprox. ${c.eta.split('-').reverse().join('/')}`,'Compras puso la fecha estimada.')},
 recv(el){U.recv[+el.dataset.i]=el.value;render()},
 async catEdit(el){const id=el.dataset.id,f=el.dataset.f;const cur={...nm(id)};delete cur.id;
  if(f==='activo')cur.activo=el.checked;else if(f==='min')cur.min=Math.max(0,Math.round(+el.value||0));else{const v=el.value.trim();if(!v)return render(true);cur[f]=v}
  await put('catalogo',id,cur);toast('Catálogo actualizado.')},
 recvFoto(el){return conFoto(el,'recvFoto',async r=>{U.recv.foto=r})},
 async uNombre(el){await fdb.collection('usuarios').doc(el.dataset.id).update({nombre:el.value.trim()})},
 async uRol(el){const r=el.value||null;const upd={rol:r};if(r!=='tienda')upd.tienda=null;await fdb.collection('usuarios').doc(el.dataset.id).update(upd);toast('Rol actualizado.')},
 async uTienda(el){await fdb.collection('usuarios').doc(el.dataset.id).update({tienda:el.value||null});toast('Tienda asignada.')}
};
document.addEventListener('click',e=>{const el=e.target.closest('[data-a]');if(!el||el.disabled)return;const f=A[el.dataset.a];if(f)Promise.resolve(f(el)).catch(()=>{})});
document.addEventListener('change',e=>{const el=e.target.closest('[data-c]');if(!el||el.dataset.c==='buscar')return;const f=C[el.dataset.c];if(f)Promise.resolve(f(el)).catch(()=>{})});
document.addEventListener('input',e=>{const el=e.target;if(el.dataset&&el.dataset.c==='buscar'){U.q=el.value;clearTimeout(window._bt);window._bt=setTimeout(()=>C.buscar(el),250)}});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches&&e.target.matches('input.num,input.inp'))e.target.blur();if(e.key==='Escape'&&(U.modal||U.bandeja||U.menu)){U.modal=null;U.bandeja=false;U.menu=false;render()}});
$('tiendaSel').addEventListener('change',e=>{U.tienda=e.target.value;store('tienda',U.tienda);U.modo='proxima';render()});
setInterval(()=>{if(!U.modal)render()},60000);
boot();
