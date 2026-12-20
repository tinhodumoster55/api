const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000, OWNER_USER=process.env.OWNER_USER||'dono', OWNER_PASS=process.env.OWNER_PASS||'trocar123', API_KEY=process.env.API_KEY||'trocar-chave';
const DBF=path.join(__dirname,'data.json');
let db={canais:[],clientes:[],planos:[{id:1,nome:'1 mês',dias:30,creditos:1,preco:35},{id:2,nome:'3 meses',dias:90,creditos:3,preco:75}]};
try{db=Object.assign(db,JSON.parse(fs.readFileSync(DBF)))}catch(e){}
const save=()=>{try{fs.writeFileSync(DBF,JSON.stringify(db,null,2))}catch(e){}};
const id=()=>Date.now()+Math.floor(Math.random()*999);
const sessions=new Set();
function send(res,code,obj,type){const b=type?obj:JSON.stringify(obj);res.writeHead(code,{'Content-Type':type||'application/json; charset=utf-8','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type,X-API-Key,Authorization','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'});res.end(b)}
const body=req=>new Promise(r=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch(e){r({})}})});
const authed=req=>req.headers['x-api-key']===API_KEY||sessions.has((req.headers.authorization||'').replace('Bearer ',''));
const venc=c=>c.vencimento?new Date(c.vencimento):null;
const ativo=c=>{const v=venc(c);return v&&v>new Date()};
http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x'),p=u.pathname;
 if(req.method==='OPTIONS')return send(res,204,'','text/plain');
 if(p==='/health')return send(res,200,{ok:true,app:'API IPTV SOCIAL PRIME',canais:db.canais.length,clientes:db.clientes.length,banco:process.env.DATABASE_URL?'postgres-configurado':'arquivo-local (Render free apaga em redeploy; configure DATABASE_URL Neon p/ persistir)'});
 if(p==='/'||p==='/painel')return send(res,200,fs.readFileSync(path.join(__dirname,'public','index.html'),'utf8'),'text/html; charset=utf-8');
 if(p==='/api/docs')return send(res,200,{api:'API IPTV SOCIAL PRIME',auth:'Header X-API-Key ou login dono',rotas:['POST /api/login {usuario,senha}','GET/POST /api/canais','PUT/DELETE /api/canais/:id','GET/POST /api/clientes','PUT/DELETE /api/clientes/:id','POST /api/clientes/:id/credito {creditos} - colocar crédito','POST /api/clientes/:id/ativar {plano_id} - usa crédito e soma dias no vencimento','GET/POST /api/planos','GET /playlist/:token.m3u - lista do cliente ativo']});
 if(p==='/api/login'&&req.method==='POST'){const b=await body(req);if(b.usuario===OWNER_USER&&b.senha===OWNER_PASS){const t=crypto.randomBytes(24).toString('hex');sessions.add(t);return send(res,200,{ok:true,token:t})}return send(res,401,{erro:'login inválido'})}
 const pm=p.match(/^\/playlist\/([\w-]+)\.m3u$/);
 if(pm){const c=db.clientes.find(x=>x.token===pm[1]);if(!c||!ativo(c))return send(res,403,'#EXTM3U\n# Cliente vencido ou inexistente\n','text/plain');let m='#EXTM3U\n';for(const ch of db.canais)m+=`#EXTINF:-1 group-title="${ch.categoria||'Geral'}" tvg-logo="${ch.logo||''}",${ch.nome}\n${ch.url}\n`;return send(res,200,m,'text/plain; charset=utf-8')}
 if(!p.startsWith('/api/'))return send(res,404,{erro:'não encontrado'});
 if(!authed(req))return send(res,401,{erro:'sem autorização: X-API-Key ou login'});
 const seg=p.split('/').filter(Boolean); // api, recurso, id, acao
 const col={canais:'canais',clientes:'clientes',planos:'planos'}[seg[1]];
 if(!col)return send(res,404,{erro:'recurso inválido'});
 if(req.method==='GET'&&!seg[2])return send(res,200,db[col].map(x=>col==='clientes'?{...x,ativo:ativo(x)}:x));
 if(req.method==='POST'&&!seg[2]){const b=await body(req);const item={id:id(),...b};if(col==='clientes'){item.creditos=+b.creditos||0;item.token=crypto.randomBytes(12).toString('hex');item.vencimento=b.vencimento||null}db[col].push(item);save();return send(res,201,item)}
 const item=db[col].find(x=>String(x.id)===seg[2]);
 if(!item)return send(res,404,{erro:'não encontrado'});
 if(req.method==='PUT'){Object.assign(item,await body(req));save();return send(res,200,item)}
 if(req.method==='DELETE'){db[col]=db[col].filter(x=>x!==item);save();return send(res,200,{ok:true})}
 if(req.method==='POST'&&seg[3]==='credito'){const b=await body(req);item.creditos=(+item.creditos||0)+(+b.creditos||0);save();return send(res,200,{ok:true,cliente:item.nome,creditos:item.creditos})}
 if(req.method==='POST'&&seg[3]==='ativar'){const b=await body(req);const plano=db.planos.find(x=>String(x.id)===String(b.plano_id))||db.planos[0];if((+item.creditos||0)<plano.creditos)return send(res,400,{erro:'crédito insuficiente',creditos:item.creditos,precisa:plano.creditos});item.creditos-=plano.creditos;const base=ativo(item)?venc(item):new Date();base.setDate(base.getDate()+plano.dias);item.vencimento=base.toISOString().slice(0,10);save();return send(res,200,{ok:true,cliente:item.nome,plano:plano.nome,vencimento:item.vencimento,creditos_restantes:item.creditos})}
 return send(res,405,{erro:'método não permitido'});
}).listen(PORT,()=>console.log('API IPTV na porta',PORT));
