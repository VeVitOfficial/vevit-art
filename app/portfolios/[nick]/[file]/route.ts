// app/portfolios/[nick]/[file]/route.ts: portfolia umělců (statické HTML z content/portfolios/).
//
// Dřív ležela v public/ i s originály děl v uploads/. Teď se HTML vydává přes tuhle routu:
//   - každé "uploads/<soubor>" se nahradí podepsaným odkazem /art-img/<nick>/<soubor>.webp
//     (dílo zpracované scripts/publish-art.mjs v soukromém bucketu "art"),
//   - do <head> se vloží ochrana obdobná ArtGuard (pravé tlačítko, přetažení, Ctrl+S/P, tisk).
// support.js zůstává v public/portfolios/<nick>/ a statické soubory mají přednost před
// dynamickou routou, takže relativní "./support.js" funguje dál. URL portfolií se nemění.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { artistsData } from "@/lib/artists";
import { artPathFor } from "@/lib/art-path";
import { artUrl } from "@/lib/art-token";

// Ochrana uvnitř portfolia. V popupu (iframe) předává stav rozmazání a hlášky hlavní stránce
// (window.parent.__vvArtGuard z components/ArtGuard.tsx), takže se portfolio rozmaže současně
// s webem. Otevřené samostatně (přímý odkaz) si vše řeší samo.
// Pravé tlačítko a přetažení se blokují, kdykoli je pod kurzorem obrázek, i když leží pod
// průhledným překryvem (např. přechod přes úvodní fotku), nejen když se klikne přímo na <img>.
const GUARD = `<style id="vv-art-guard">
img{-webkit-user-select:none;user-select:none;-webkit-user-drag:none;-webkit-touch-callout:none}
html.vv-guard-hidden img{filter:blur(28px) saturate(.6)!important}
#vv-guard-toast{display:none;position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10000;background:#161616;color:#fff;padding:10px 18px;border-radius:999px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25)}
@media print{img{display:none!important}}
</style>
<script>
(function(){
  var d=document,r=d.documentElement,shotOn=false,shotT,toastT;
  function G(){try{return window.parent!==window&&window.parent.__vvArtGuard||null}catch(e){return null}}
  function sync(){var P=G();if(P){P.sync();return}r.classList.toggle("vv-guard-hidden",shotOn||d.hidden||!d.hasFocus())}
  function shot(ms){var P=G();if(P){P.shot();return}shotOn=true;sync();clearTimeout(shotT);shotT=setTimeout(function(){shotOn=false;sync()},ms||1500)}
  function say(m){
    var P=G();if(P){P.notify(m);return}
    var el=d.getElementById("vv-guard-toast");
    if(!el){el=d.createElement("div");el.id="vv-guard-toast";el.setAttribute("role","status");d.body.appendChild(el)}
    el.textContent=m;el.style.display="block";clearTimeout(toastT);toastT=setTimeout(function(){el.style.display="none"},2600);
  }
  function onArt(e){
    var t=e.target;if(t&&t.closest&&t.closest("img"))return true;
    var els=d.elementsFromPoint?d.elementsFromPoint(e.clientX||0,e.clientY||0):[];
    for(var i=0;i<els.length;i++)if(els[i].tagName==="IMG")return true;
    return false;
  }
  d.addEventListener("contextmenu",function(e){if(onArt(e)){e.preventDefault();say("Díla jsou chráněna autorským právem.")}},true);
  d.addEventListener("dragstart",function(e){if(onArt(e))e.preventDefault()},true);
  d.addEventListener("keydown",function(e){
    var k=(e.key||"").toLowerCase();
    if((e.ctrlKey||e.metaKey)&&(k==="s"||k==="p")){e.preventDefault();say("Díla na vevit.art nelze ukládat ani tisknout.")}
    if(e.metaKey&&e.shiftKey&&["3","4","5"].indexOf(e.key)>=0)shot();
  },true);
  d.addEventListener("keyup",function(e){if(e.key==="PrintScreen"){shot();say("Snímky děl z vevit.art nejsou povoleny.")}},true);
  d.addEventListener("visibilitychange",sync);
  window.addEventListener("blur",function(){setTimeout(sync,0)});
  window.addEventListener("focus",sync);
  var tOpt={capture:true,passive:true};
  d.addEventListener("touchstart",function(e){if(e.touches.length>=3)shot(2500)},tOpt);
  d.addEventListener("touchmove",function(e){if(e.touches.length>=3)shot(2500)},tOpt);
  d.addEventListener("touchcancel",function(e){if(e.changedTouches.length>=2)shot(2500)},tOpt);
  window.addEventListener("pagehide",function(){var P=G();if(P){P.sync();return}r.classList.add("vv-guard-hidden")});
  window.addEventListener("pageshow",sync);
  window.addEventListener("beforeprint",function(){say("Tisk děl není povolen.")});
})();
</script>
`;

function notFound() {
  return new Response("Not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ nick: string; file: string }> }) {
  const { nick, file } = await params;

  // Jen portfolia známých umělců a jen jejich jeden soubor (žádné cesty od uživatele do fs).
  const artist = artistsData.find((a) => a.nick === nick);
  const fileName = artist?.portfolioUrl.split("/").pop();
  if (!artist || !fileName || safeDecode(file) !== fileName) return notFound();

  let html: string;
  try {
    html = await readFile(path.join(process.cwd(), "content", "portfolios", artist.nick, fileName), "utf8");
  } catch {
    return notFound();
  }

  const out = html
    .replace(
      /(["'])uploads\/([A-Za-z0-9_.-]+\.(?:jpe?g|png|webp))\1/gi,
      (_m, quote: string, name: string) => `${quote}${artUrl(artPathFor(artist.nick, name))}${quote}`
    )
    .replace("</head>", `${GUARD}</head>`);

  return new Response(out, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Podepsané odkazy platí 10–20 minut: HTML necachovat.
      "cache-control": "private, no-store",
    },
  });
}
