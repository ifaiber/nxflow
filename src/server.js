import {evaluateScript} from './evaluate.js';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
const PORT=Number(process.env.PORT||4317), HOST='127.0.0.1';
const allowed=new Set(['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS']);
const forbidden=/^(host|connection|content-length|transfer-encoding|upgrade|proxy-.*|sec-.*)$/i;
export async function sendRequest(p,signal){
  if(!p||typeof p.url!=='string'||!allowed.has(p.method))throw Error('Petición inválida');
  const url=new URL(p.url);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Solo HTTP/HTTPS sin credenciales en URL');
  const headers=new Headers();
  for(const [k,v] of p.headers||[]){if(forbidden.test(k))throw Error('Header reservado: '+k);headers.append(k,v);}
  const start=performance.now();
  const response=await fetch(url,{method:p.method,headers,body:['GET','HEAD'].includes(p.method)?undefined:p.body,redirect:'manual',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(Math.max(1,Math.min(120000,Number.isInteger(p.timeout)?p.timeout:30000)))]):AbortSignal.timeout(Math.max(1,Math.min(120000,Number.isInteger(p.timeout)?p.timeout:30000)))});
  let size=0;const chunks=[];
  if(response.body)for await(const part of response.body){size+=part.length;if(size>5*1024*1024)throw Error('Respuesta excede 5 MB');chunks.push(part);}
  const raw=Buffer.concat(chunks).toString('utf8');let body;try{body=JSON.parse(raw);}catch{body=raw;}
  return {status:response.status,statusText:response.statusText,headers:Object.fromEntries(response.headers),body,raw,size,duration:Math.round(performance.now()-start)};
}
export function createServer({allowRequests=true}={}){
  return http.createServer(async(req,res)=>{
    const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const host=req.headers.host;
    if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host||''))return json(403,{error:'Host no permitido'});
    if(req.headers.origin&&req.headers.origin!=='http://'+host)return json(403,{error:'Origen no permitido'});
    if(allowRequests&&['/api/request','/api/evaluate'].includes(req.url)&&req.method==='POST'){
      if(req.headers['x-nxflow']!=='local'||!req.headers['content-type']?.startsWith('application/json'))return json(403,{error:'Solicitud local requerida'});
      try{let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>2*1024*1024)return json(413,{error:'Petición excede 2 MB'});chunks.push(c);}
        const controller=new AbortController();res.on('close',()=>{if(!res.writableEnded)controller.abort();});
        const data=JSON.parse(Buffer.concat(chunks).toString());return json(200,req.url==='/api/evaluate'?{result:await evaluateScript(data.script,data.scope,controller.signal)}:await sendRequest(data,controller.signal));
      }catch(e){return json(400,{error:e.message});}
    }
    const files={'/':'index.html','/app.js':'app.js','/core.js':'core.js','/flow-model.js':'flow-model.js','/exports.js':'exports.js','/style.css':'style.css','/desktop.js':'desktop.js','/i18n.js':'i18n.js','/data-sources.js':'data-sources.js','/flow-package.js':'flow-package.js','/flow-versions.js':'flow-versions.js'};
    const file=files[req.url];if(req.method!=='GET'||!file)return json(404,{error:'No encontrado'});
    try{const data=await readFile(new URL('../public/'+file,import.meta.url));res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8'});res.end(data);}catch{json(500,{error:'Archivo no disponible'});}
  });
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])createServer().listen(PORT,HOST,()=>console.log('NXFlow: http://'+HOST+':'+PORT));

