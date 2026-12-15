"""Fabrique une démo en ligne (pages statiques) à partir de l'interface.
Prérequis : Jarvis tourne en mode démo sur 127.0.0.1:8765.
Usage : python outils/demo_statique.py SORTIE   (ex. /home/user/demo-jarvis)
Les appels /api/* sont simulés dans le navigateur : rien n'est envoyé, rien n'est modifié."""
import json, shutil, sys, urllib.request
from pathlib import Path

ici = Path(__file__).resolve().parent.parent / "interface"
sortie = Path(sys.argv[1])
if sortie.exists():
    shutil.rmtree(sortie)
sortie.mkdir(parents=True)
for nom in ["app.js", "jarvis-voix.js", "style.css", "icone.svg"]:
    shutil.copy(ici / nom, sortie / nom)
shutil.copytree(ici / "fonts", sortie / "fonts")
shutil.copytree(ici / "vendor", sortie / "vendor")

css = (sortie / "style.css").read_text().replace('url("/fonts/', 'url("fonts/')
(sortie / "style.css").write_text(css)
js = (sortie / "app.js").read_text().replace("navigator.serviceWorker.register('/sw.js')", "Promise.resolve()")
(sortie / "app.js").write_text(js)

snap = urllib.request.urlopen("http://127.0.0.1:8765/api/donnees").read().decode()
json.loads(snap)
shim = """(function(){
var D=%s;var nextEv=100;
var realFetch=window.fetch.bind(window);
function rep(o){return Promise.resolve(new Response(JSON.stringify(o),{status:200,headers:{'Content-Type':'application/json'}}));}
window.fetch=function(url,opt){
  if(typeof url==='string'&&url.indexOf('/api/')===0){
    var u=url.split('?')[0],b={};try{b=JSON.parse((opt&&opt.body)||'{}')}catch(e){}
    if(u==='/api/donnees')return rep(JSON.parse(JSON.stringify(D)));
    if(u==='/api/demo/mail'){D.evenements.push({id:nextEv++,genre:'mail',zone:b.critique?'priorites':'infos',niveau:b.critique?3:1});return rep({ok:true,message:b.critique?'Urgence simulée : le cerveau bat en rouge.':'Mail simulé : une impulsion traverse le cerveau.'});}
    if(u==='/api/jarvis')return rep({reponse:"Démo en ligne : la voix et l'IA ne sont pas branchées ici.",message:"Démo en ligne : la voix et l'IA ne sont pas branchées ici."});
    return rep({ok:true,message:"Démo en ligne : action simulée, rien n'est modifié."});
  }
  return realFetch(url,opt);
};
})();""" % snap
(sortie / "demo-statique.js").write_text(shim)

h = (ici / "index.html").read_text()
h = h.replace('<link rel="manifest" href="/manifest.webmanifest">', "")
for a in ["icone.svg", "style.css"]:
    h = h.replace('href="/' + a, 'href="' + a)
for a in ["vendor/gsap.min.js", "vendor/cerveau3d.js", "app.js", "jarvis-voix.js"]:
    h = h.replace('src="/' + a, 'src="' + a)
h = h.replace('<script src="vendor/gsap.min.js">', '<script src="demo-statique.js"></script>\n  <script src="vendor/gsap.min.js">')
h = h.replace("<head>", '<head>\n  <meta name="claude:search" content="Jarvis, cerveau 3D, démonstration">', 1)
h = h.replace(", viewport-fit=cover", "")
(sortie / "index.html").write_text(h)
print("démo écrite dans", sortie)
