const http=require('http'),fs=require('fs'),path=require('path');
const root='C:/Users/30735/Desktop/cc-love-site';
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.md':'text/plain; charset=utf-8'};
http.createServer((req,res)=>{
  let p=path.join(root,decodeURIComponent(req.url.split('?')[0]));
  if(p.endsWith('/')||p===root)p=path.join(p,'index.html');
  fs.readFile(p,(e,d)=>{
    if(e){res.writeHead(404);res.end('404');return;}
    res.writeHead(200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream'});
    res.end(d);
  });
}).listen(4173,'127.0.0.1',()=>console.log('serving on 4173'));
