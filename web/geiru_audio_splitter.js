// Geiru Audio Splitter: loader, record, settings, buttons, clip timeline with a tiny viewer that
// rides the playhead, and an Edit screen: a small multi-track audio editor with the ChatterBox voice changer in a sidebar.
// The editor's layout (tracks with mute / solo, grouped toolbar, in / out, blade, scrubbing) follows Nekodificador's
// NKD Audio Timeline from ComfyUI-NKD-Preview-Tools (GPL-3.0).
// Run by its buttons like Geiru Window Director (whose buttons follow NikoDemon80's Motion Context Chain node).
// Loader ideas (drag and drop, preview, record) follow Adudeguyman's Fantastic H3 Prompt Builder media loader (MIT).
// The voice changer calls TTS Audio Suite's ChatterBox Engine and Unified Voice Changer nodes, by diodiogod (MIT).
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const NODE = "GeiruAudioSplitter";
const COUNTER = "H3ClownShotCounter";
const ROUTE = "/geiru_audio_splitter";
const FPS = 24;
const TITLE_PINK = "#c2407a";
const BODY_PINK = "#000000";   // black body, like Geiru Save / Load Latent
const HIDDEN = ["audio_file", "audio_vae", "clip_seconds", "overlap_frames", "number_of_clips", "split_name", "vc_state", "edit_state", "bypass"];
const VC_DEFAULT = { use: "original", source: "", target: "", converted: "", language: "English", device: "auto",
  exaggeration: 0.5, temperature: 0.8, cfg_weight: 0.5, passes: 1, chunk: 30, chunk_method: "smart" };

const CSS = `
.gas{display:flex;flex-direction:column;gap:6px;color:#ddd;font:11px/1.3 sans-serif;width:100%;box-sizing:border-box;padding:0 0 4px;}
.gas *{box-sizing:border-box;}
.gas-credit{color:#8a8a8a;font-size:10px;}
.gas-pn{background:#232323;border-radius:6px;padding:7px;}
.gas-file{display:flex;align-items:center;gap:6px;background:#1c1c1c;border-radius:4px;height:24px;padding:0 6px;min-width:0;border:1px solid transparent;flex:1;}
.gas-file.drag{border-color:#D4537E;}
.gas-side.drag{border-color:#D4537E;background:#2a1820;}
.gas-sess{background:#1d1d1d;border:1px solid #D4537E;border-radius:6px;padding:6px;margin:4px 0 6px;flex-direction:column;gap:5px;flex-shrink:0;}
.gas-sess input{flex:1;min-width:0;height:22px;background:#111;color:#eee;border:1px solid #444;border-radius:4px;padding:0 6px;font:11px sans-serif;}
.gas-sess .ls{max-height:170px;overflow-y:auto;}
.gas-sess .it{display:flex;gap:8px;align-items:baseline;padding:3px 6px;border-radius:3px;cursor:pointer;color:#ddd;}
.gas-sess .it:hover{background:#72243E;}
.gas-sess .it .n{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.gas-sess .it .d{color:#888;font-size:10px;white-space:nowrap;}
.gas-sess .it .au{color:#FAC775;font-size:9px;}
.gas-sess .hint{color:#888;font-size:10px;}
.gas-dim{color:#777;}
.gas-b.pk.stop{background:#A32D2D;border-color:#E24B4A;color:#fff;}
.gas-pm{display:inline-block;width:18px;height:16px;line-height:15px;text-align:center;margin-left:2px;background:#333;border:1px solid #666;border-radius:3px;color:#eee;font:bold 12px sans-serif;cursor:pointer;user-select:none;vertical-align:middle;}
.gas-pm:hover{background:#72243E;border-color:#D4537E;}
.gas-file .nm{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.gas-file .dim{color:#999;}
.gas-ic{cursor:pointer;color:#999;padding:0 2px;}
.gas-ic:hover{color:#fff;}
.gas-row{display:flex;gap:5px;align-items:center;min-width:0;}
.gas > *, .gas-col > *, .gas-pn > *{flex-shrink:0;}
.gas-b{cursor:pointer;border:1px solid #4a4a4a;background:#353535;color:#ddd;border-radius:4px;height:24px;padding:0 6px;font:11px sans-serif;flex:1;white-space:nowrap;}
.gas-b:hover{background:#404040;}
.gas-b:disabled{opacity:.45;cursor:default;}
.gas-b.pk{background:#72243E;border-color:#993556;color:#fff;}
.gas-b.pk:hover{background:#8a2c4b;}
.gas-b.rec{border-color:#a33;color:#F09595;flex:0 0 auto;}
.gas-b.rec.on{background:#791F1F;color:#fff;}
.gas-b.sm{flex:0 0 auto;}
.gas-b.t{height:20px;flex:0 0 auto;font-size:10px;padding:0 5px;}
.gas-w{display:flex;justify-content:space-between;align-items:center;background:#1c1c1c;border-radius:10px;height:20px;padding:0 4px 0 10px;min-width:0;}
.gas-w>span{color:#999;white-space:nowrap;}
.gas-w input,.gas-w select{background:transparent;color:#ddd;border:none;text-align:right;font:11px sans-serif;width:90px;height:18px;outline:none;min-width:0;}
.gas-w select{text-align-last:right;}
.gas-w select option{background:#222;color:#ddd;}
.gas-w input:focus{background:#262626;border-radius:4px;}
.gas-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 6px;}
.gas-col{display:flex;flex-direction:column;gap:4px;}
.gas-gl{color:#777;font-size:10px;}
.gas-lb{color:#999;width:66px;flex:0 0 66px;}
.gas-tabs{display:flex;gap:5px;flex-wrap:wrap;margin:4px 0;}
.gas-tab{padding:3px 10px;border-radius:4px;background:#2a2a2a;border:1px solid #444;color:#bbb;cursor:pointer;font:12px sans-serif;user-select:none;}
.gas-tab.on{background:#72243E;border-color:#D4537E;color:#fff;}
.gas-tab.act{background:transparent;border:1px dashed #D4537E;color:#ED93B1;}
.gas-latnote{background:#3a1f2c;border:1px solid #D4537E;border-radius:5px;padding:5px 8px;margin:2px 0 4px;color:#F4C0D1;font:12px/1.45 sans-serif;}
.gas-sepbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;background:#232323;border:1px solid #3a3a3a;border-radius:5px;padding:4px 8px;margin:3px 0;font:12px sans-serif;color:#ddd;}
.gas-sepbar select{background:#2a2a2a;color:#ddd;border:1px solid #555;border-radius:3px;}
.gas-sepbar label{white-space:nowrap;cursor:pointer;}
.gas-seg{display:inline-flex;border:1px solid #4a4a4a;border-radius:4px;overflow:hidden;}
.gas-seg span{padding:2px 8px;cursor:pointer;color:#bbb;white-space:nowrap;}
.gas-seg span.on{background:#72243E;color:#fff;}
.gas-bar{flex:1;height:5px;background:#1a1a1a;border-radius:3px;overflow:hidden;}
.gas-bar div{height:5px;width:0;background:#D4537E;}
.gas-bar.busy div{width:35%;animation:gasbusy 1.2s ease-in-out infinite;}
@keyframes gasbusy{0%{margin-left:-35%}100%{margin-left:100%}}
.gas-tl{position:relative;}
.gas-tl canvas.tl{width:100%;height:138px;display:block;cursor:pointer;}
.gas-mini{position:absolute;top:0;left:0;width:64px;height:36px;transform:translateX(-50%);border:1.5px solid #D4537E;border-radius:4px;overflow:hidden;background:#000;}
.gas-mini canvas{width:100%;height:100%;display:block;}
.gas-mini .x{position:absolute;right:1px;top:1px;width:13px;height:13px;border-radius:2px;background:rgba(0,0,0,.65);color:#fff;font-size:10px;line-height:13px;text-align:center;cursor:pointer;}
.gas-msg{color:#999;min-height:13px;}
.gas-out{color:#bbb;}
.gas-hd{display:flex;align-items:center;color:#999;padding-bottom:5px;margin-bottom:6px;border-bottom:1px solid #333;}
.gas-adv{cursor:pointer;color:#bbb;user-select:none;}
.gas-ed{outline:none;}
.gas-ed canvas.ec{width:100%;height:144px;display:block;border-radius:4px;background:#1c1c1c;cursor:crosshair;touch-action:none;}
.gas-ed canvas.ov{width:100%;height:16px;display:block;margin-top:3px;border-radius:3px;background:#1c1c1c;cursor:grab;touch-action:none;}
.gas-tb{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:5px;}
.gas-tb input{background:#1a1a1a;color:#ddd;border:1px solid #444;border-radius:4px;height:20px;width:40px;font:10px sans-serif;padding:0 3px;}
.gas-tb .lab{color:#888;font-size:10px;}
.gas-pick{flex:0 0 104px;width:104px;background:#1c1c1c;color:#bbb;border:1px solid #3a3a3a;border-radius:4px;height:24px;font:11px sans-serif;outline:none;}
.gas-pick option{background:#222;color:#ddd;}
.gas-by{display:flex;align-items:center;gap:6px;color:#ccc;cursor:pointer;user-select:none;}
.gas-by input{accent-color:#D4537E;margin:0;}
.gas-body{display:flex;flex-direction:column;gap:6px;}
.gas-body > *{flex-shrink:0;}
.gas-body.off{opacity:.3;pointer-events:none;filter:grayscale(1);}
.gas-trfull{max-height:54px;overflow-y:auto;color:#bbb;margin:4px 0;padding:3px 5px;background:#1a1a1a;border-radius:4px;user-select:text;}
.gas-trlist{max-height:112px;overflow-y:auto;}
.gas-trc{display:flex;gap:6px;padding:2px 4px;border-radius:3px;cursor:pointer;color:#ccc;}
.gas-trc:hover{background:#2c2c2c;}
.gas-trc.on{background:#4b1528;color:#fff;}
.gas-trc b{flex:0 0 16px;font-weight:400;color:#ED93B1;text-align:right;}
.gas input[type=number]::-webkit-inner-spin-button,.gas input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0;}
.gas input[type=number]{-moz-appearance:textfield;}
.gas-spin{display:inline-flex;flex-direction:column;gap:1px;user-select:none;}
.gas-spin span{display:block;width:16px;height:9px;line-height:9px;font-size:7px;text-align:center;color:#bbb;background:#2c2c2c;border-radius:2px;cursor:pointer;font-family:sans-serif;}
.gas-spin span:hover{color:#fff;background:#72243E;}
.gas-dd{position:relative;flex:0 0 120px;width:120px;}
.gas-dd.full{flex:0 0 auto;width:100%;}
.gas-dd.inrow{position:static;flex:0 0 0;width:0;}
.gas-dd.inrow .gas-dd-b{display:none;}
.gas-dd.inrow .gas-dd-pop{left:0;right:0;width:auto;max-width:none;}
.gas-dd.trk{position:static;width:100%;flex:none;display:block;}
.gas-dd.trk .gas-dd-pop{position:static;width:auto;max-width:none;margin-top:4px;box-shadow:none;}
.gas-file .nm:hover{color:#ED93B1;}
.gas-dd-b{width:100%;height:24px;background:#1c1c1c;color:#bbb;border:1px solid #3a3a3a;border-radius:4px;font:11px sans-serif;text-align:left;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;}
.gas-dd-pop{position:absolute;right:0;top:26px;z-index:20;width:300px;max-width:300px;background:#1d1d1d;border:1px solid #D4537E;border-radius:6px;padding:5px;flex-direction:column;gap:4px;box-shadow:0 6px 18px #000a;}
.gas-dd.full .gas-dd-pop{left:0;right:auto;width:100%;}
.gas-dd-pop input{background:#111;color:#ddd;border:1px solid #555;border-radius:4px;height:24px;font:12px sans-serif;padding:0 6px;outline:none;}
.gas-dd-list{max-height:220px;overflow-y:auto;}
.gas-dd-i{display:flex;align-items:center;gap:6px;padding:3px 6px;border-radius:3px;cursor:pointer;color:#ddd;}
.gas-dd-i .n{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.gas-dd-i .d{flex:0 0 auto;color:#888;font-size:10px;font-variant-numeric:tabular-nums;}
.gas-dd-i .l{flex:0 0 auto;height:16px;line-height:16px;padding:0 6px;border-radius:3px;background:#72243E;color:#fff;font-size:10px;}
.gas-dd-i .l:hover{background:#993556;}
.gas-dd-i .p{flex:0 0 18px;height:16px;line-height:16px;text-align:center;border-radius:3px;background:#2c2c2c;color:#bbb;font-size:9px;}
.gas-dd-i .p:hover{background:#5DCAA5;color:#04342C;}
.gas-dd-i:hover{background:#72243E;}
.gas-dd-i.on{color:#ED93B1;}
.gas-dd-more{color:#888;font-size:10px;padding:0 4px;}
.gas-sep{width:1px;height:18px;background:#444;margin:0 1px;}
.gas-b.t.on,.gas-b.tg.on{border-color:#5DCAA5;color:#9FE1CB;}
.gas-edb{display:flex;gap:8px;align-items:flex-start;}
.gas-edl{flex:1;min-width:0;}
.gas-side{flex:0 0 192px;width:192px;background:#1a1a1a;border:1px solid #333;border-radius:6px;padding:7px;flex-direction:column;gap:6px;}
.gas-side .gas-hd{margin-bottom:0;}
.gas-b.sp{display:inline-flex;align-items:center;gap:3px;}
.gas-tb .gas-b.sp input{width:46px;height:16px;background:#1a1a1a;border:1px solid #555;text-align:right;}
`;

let cssOnce = false;
function injectCss() {
  if (cssOnce) return;
  cssOnce = true;
  const s = document.createElement("style");
  s.textContent = CSS;
  document.head.appendChild(s);
}
function swallow(el) {
  for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "contextmenu", "wheel", "keydown", "keyup"]) {
    el.addEventListener(t, (e) => e.stopPropagation());
  }
}
const W = (node, name) => node.widgets?.find((w) => w.name === name);
function hideWidget(w) {
  if (!w) return;
  w.hidden = true;
  w.computeSize = () => [0, -4];
  w.type = "hidden";
  w.options = Object.assign({}, w.options, { socketless: true });   // no input dot for a box the panel replaces
}
// The newer frontend gives every box an input dot. Hidden boxes have almost no height, so their dots pile up just
// above the real inputs and get in the way of grabbing them. Take those dots off (never one with a wire in it).
function dropHiddenSockets(node) {
  if (!node.inputs) return;
  for (let i = node.inputs.length - 1; i >= 0; i--) {
    const inp = node.inputs[i];
    const nm = inp?.widget?.name;
    if (nm && HIDDEN.includes(nm) && inp.link == null) {
      if (node.removeInput) node.removeInput(i); else node.inputs.splice(i, 1);
    }
  }
  node.setDirtyCanvas?.(true, true);
}
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
// overlap sits on the H3 grid (5, 22, 39, 56 … = 5 + 17n), and is never more than half a clip, so clip 1 can't reach clip 3
const snapOv = (o) => (o < 2.5 ? 0 : 5 + 17 * Math.max(0, Math.round((o - 5) / 17)));
const maxOv = (L) => { const n = Math.floor((L / 2 - 5) / 17); return n < 0 ? 0 : 5 + 17 * n; };
const secTxt = (L) => String(+(L / FPS).toFixed(3));     // 243 frames -> "10.125"
// canvases draw at 2 pixels per screen pixel of their real width, so text and shapes never stretch when the node is widened
function fitCanvas(cv) { const w = Math.round((cv.clientWidth || 0) * 2); if (w > 100 && cv.width !== w) cv.width = w; }
const clipFrames = (s) => { const f = Math.max(5, Math.round(s * FPS)); return 5 + 17 * Math.ceil((f - 5) / 17); };
let SNAP = true;
const snap = (t) => (SNAP ? Math.round(t * FPS) / FPS : t);
const base = (p) => String(p || "").split("/").pop();
const clone = (o) => JSON.parse(JSON.stringify(o));
const viewURL = (rel, type = "input") => {
  const i = rel.lastIndexOf("/");
  const sub = i >= 0 ? rel.slice(0, i) : "", fn = i >= 0 ? rel.slice(i + 1) : rel;
  return api.apiURL(`/view?filename=${encodeURIComponent(fn)}&subfolder=${encodeURIComponent(sub)}&type=${type}&t=${Date.now()}`);
};
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(16); };

let AC = null;
const ctx = () => AC || (AC = new (window.AudioContext || window.webkitAudioContext)());
async function decodeRel(rel) {
  const r = await fetch(viewURL(rel));
  if (!r.ok) throw new Error("couldn't read " + base(rel));
  return await ctx().decodeAudioData(await r.arrayBuffer());
}
async function upload(file, name, sub = "geiru_audio") {
  const fd = new FormData();
  fd.append("image", file, name || file.name);
  fd.append("subfolder", sub);
  fd.append("type", "input");
  fd.append("overwrite", "true");
  const r = await api.fetchApi("/upload/image", { method: "POST", body: fd });
  if (!r.ok) throw new Error("upload failed");
  const j = await r.json();
  return (j.subfolder ? j.subfolder + "/" : "") + j.name;
}
function toWav(buf) {
  const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); out.setUint32(4, 36 + n * ch * 2, true); str(8, "WAVE"); str(12, "fmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, sr, true);
  out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); str(36, "data");
  out.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, data[c][i])); out.setInt16(o, v * 32767, true); o += 2; }
  return new Blob([out], { type: "audio/wav" });
}

// ------------------------------------------------------------------ the edit model
// segs: the main lane, pieces played one after another: {a, b} = source seconds a..b, or {sil: seconds}.
//       seg.xf = crossfade (frames) across the join in front of it.
// tracks: [{name, mute, solo}], track 0 is Main (the segs). The mix of the audible tracks is what gets split.
// blocks: clips on the extra tracks: {rel, pos, off, len, fin, fout, tr} (timeline pos, offset into its file, track).
// unlocks: [[a, b]] timeline seconds MiniMax re-makes.
const segLen = (s) => (s.sil != null ? s.sil : s.b - s.a);
const totalLen = (E) => E.segs.reduce((a, s) => a + segLen(s), 0);
const freshEdit = (dur, xf = 12) => ({ segs: [{ a: 0, b: dur }], blocks: [], tracks: [{ name: "Main" }], unlocks: [], xfDefault: xf });
const audible = (E, i) => {                      // a separated track (a folder) isn't played itself: its parts are
  const t = E.tracks[i]; if (!t || t.folder) return false;
  const p = t.parent != null ? E.tracks[t.parent] : null;
  return E.tracks.some((k) => k.solo) ? !!t.solo || !!p?.solo : !t.mute && !p?.mute;
};
const segsPlain = (E, dur) => E.segs.length === 1 && E.segs[0].sil == null && E.segs[0].a < 1e-6 && Math.abs(E.segs[0].b - dur) < 1e-3;
function normalize(E) {                          // older saves had one unnamed lane of blocks
  if (!Array.isArray(E.tracks) || !E.tracks.length) E.tracks = [{ name: "Main" }];
  for (const b of E.blocks) { if (!(b.tr >= 1)) b.tr = 1; while (E.tracks.length <= b.tr) E.tracks.push({ name: "Audio " + E.tracks.length }); }
  return E;
}
function pruneTracks(E) {                        // tracks stay even when their clips are deleted (an empty track only goes with its ×)
  for (const b of E.blocks) if (!(b.tr >= 1 && b.tr < E.tracks.length)) b.tr = Math.max(1, Math.min(E.tracks.length - 1, b.tr | 0));
}
function trackInsert(E, at, list) {                 // put tracks in at a position; clips and parts after it move down
  const n = list.length;
  for (const b of E.blocks) if (b.tr >= at) b.tr += n;
  for (const t of E.tracks) if (t.parent != null && t.parent >= at) t.parent += n;
  E.tracks.splice(at, 0, ...list);
}
function trackRemove(E, idxs) {                     // take tracks out with their clips
  const gone = new Set(idxs), map = []; let k = 0;
  E.tracks.forEach((t, i) => { map[i] = gone.has(i) ? -1 : k++; });
  E.blocks = E.blocks.filter((b) => !gone.has(b.tr)); for (const b of E.blocks) b.tr = map[b.tr];
  E.tracks = E.tracks.filter((t, i) => !gone.has(i)); for (const t of E.tracks) if (t.parent != null) t.parent = map[t.parent];
}
const kidsOf = (E, i) => E.tracks.map((t, j) => (t.parent === i ? j : -1)).filter((j) => j >= 0);
function foldClose(E, i) {                          // close a separated track: its parts are kept on it, out of the list
  const ks = kidsOf(E, i), t = E.tracks[i];
  t.kids = ks.map((j) => ({ track: clone(E.tracks[j]), blocks: clone(E.blocks.filter((b) => b.tr === j)) }));
  trackRemove(E, ks); E.tracks[i].open = false;
}
function foldOpen(E, i) {
  const t = E.tracks[i], kids = t.kids || []; delete t.kids; t.open = true;
  trackInsert(E, i + 1, kids.map((k) => ({ ...k.track, parent: i })));
  kids.forEach((k, n) => { for (const b of k.blocks) E.blocks.push({ ...b, tr: i + 1 + n }); });
}
// A track separated from its source files (sep.src): every part's clips copy the separated track's own clips, with
// the part's file in place of the original. Main is cut into clips the same way its pieces play (crossfades too).
// It runs once, when the track is separated; after that each part is its own track and every tool works on it.
//
function mainAsBlocks(E, rel, dur) {
  const lens = E.segs.map(segLen), out = [];
  const half = E.segs.map((s, i) => (i > 0 && s.xf ? Math.min(s.xf / FPS / 2, lens[i - 1] / 2, lens[i] / 2) : 0));
  let t = 0;
  E.segs.forEach((s, i) => {
    const l = lens[i], hin = half[i], hout = i < E.segs.length - 1 ? half[i + 1] : 0;
    if (s.sil == null && l > 1e-6) out.push({ rel, pos: t - hin, off: s.a - hin, len: l + hin + hout, fin: 2 * hin, fout: 2 * hout, dur, sine: 1 });
    t += l;
  });
  return out;
}
function followParts(E, srcRel, srcDur) {
  E.tracks.forEach((t, i) => {
    if (!t.folder || !t.sep?.src) return;
    const base = i === 0 ? mainAsBlocks(E, srcRel, srcDur) : E.blocks.filter((b) => b.tr === i);
    const make = (pt, tr) => base.flatMap((b) => {
      const rel = t.sep.stems?.[b.rel]?.[pt.part]; if (!rel) return [];
      const k = { ...b, rel, tr }, gn = (b.gain || 0) + (pt.gain || 0);
      if (gn) k.gain = gn; else delete k.gain; return [k];
    });
    if (t.kids) { for (const k of t.kids) k.blocks = make(k.track, 0); return; }
    for (const j of kidsOf(E, i)) { const pt = E.tracks[j]; E.blocks = E.blocks.filter((b) => b.tr !== j).concat(make(pt, j)); }
  });
}
// Every file an edit plays: its clips, and the clips kept inside closed separated tracks.
const relsOf = (E) => (E ? [...E.blocks, ...E.tracks.flatMap((t) => (t.kids || []).flatMap((k) => k.blocks))].map((b) => b.rel) : []);
// Is there a track left to separate? Not one already separated, not a part, not an empty extra track.
const canSeparate = (E) => E.tracks.some((t, i) => !t.folder && t.parent == null && (i === 0 || E.blocks.some((b) => b.tr === i)));
const partOfSrc = (E, tr) => { const t = E.tracks[tr]; return t && t.parent != null && E.tracks[t.parent]?.sep?.src ? t.parent : -1; };
const partsOf = (E, i) => { const t = E.tracks[i]; return t.kids ? t.kids.map((k) => k.track) : kidsOf(E, i).map((j) => E.tracks[j]); };
const trivial = (E, dur) => !E.blocks.length && audible(E, 0) && segsPlain(E, dur);
function splitAt(E, t) {                       // make a boundary at t; returns the index of the piece that starts there
  let p = 0;
  for (let i = 0; i < E.segs.length; i++) {
    const s = E.segs[i], l = segLen(s);
    if (Math.abs(t - p) < 1e-6) return i;
    if (t < p + l - 1e-6) {
      const x = t - p;
      const left = s.sil != null ? { sil: x } : { a: s.a, b: s.a + x };
      const right = s.sil != null ? { sil: l - x } : { a: s.a + x, b: s.b };
      if (s.xf) left.xf = s.xf;
      E.segs.splice(i, 1, left, right);
      return i + 1;
    }
    p += l;
  }
  return E.segs.length;
}
function mergeSegs(E) {
  const out = [];
  for (const s of E.segs) {
    if (segLen(s) < 1e-6) continue;
    const p = out[out.length - 1];
    if (p && !s.xf && p.sil != null && s.sil != null) p.sil += s.sil;
    else if (p && !s.xf && p.sil == null && s.sil == null && Math.abs(p.b - s.a) < 1e-6) p.b = s.b;
    else out.push(s);
  }
  if (out[0]) delete out[0].xf;
  E.segs = out.length ? out : [{ sil: 1 / FPS }];
}
function shiftAfter(E, t, d) {                 // d < 0: [t, t - d) was removed; d > 0: d seconds were added at t
  const mv = (x) => (d < 0 ? (x <= t ? x : Math.max(t, x + d)) : (x >= t ? x + d : x));
  E.unlocks = E.unlocks.map(([a, b]) => [mv(a), d > 0 && b > t ? b + d : mv(b)]).filter(([a, b]) => b - a > 1e-6);
  for (const k of E.blocks) k.pos = mv(k.pos);
}
function opRipple(E, a, b) { const i0 = splitAt(E, a), i1 = splitAt(E, b); E.segs.splice(i0, i1 - i0); if (E.segs[i0]) delete E.segs[i0].xf; shiftAfter(E, a, a - b); }
function opTrim(E, a, b) {                       // keep only [a, b]: everything before and after goes, on every track
  const i0 = splitAt(E, a), i1 = splitAt(E, b);
  E.segs = E.segs.slice(i0, i1); if (E.segs[0]) delete E.segs[0].xf;
  E.blocks = E.blocks.filter((k) => k.pos < b && k.pos + k.len > a).map((k) => {
    if (k.pos < a) { const d = a - k.pos; k.off += d; k.len -= d; k.pos = a; k.fin = Math.min(k.fin || 0, k.len / 2); }
    if (k.pos + k.len > b) { k.len = b - k.pos; k.fout = Math.min(k.fout || 0, k.len / 2); }
    k.pos -= a; return k;
  });
  E.unlocks = E.unlocks.map(([x, y]) => [Math.max(x, a) - a, Math.min(y, b) - a]).filter(([x, y]) => y - x > 1e-6);
}
function opSilence(E, a, b) { const i0 = splitAt(E, a), i1 = splitAt(E, b); E.segs.splice(i0, i1 - i0, { sil: b - a }); }
function opSilenceTrack(E, tr, a, b) {            // an extra track: cut a..b out of its clips and leave the gap (nothing moves)
  let n = 0; const add = [];
  E.blocks = E.blocks.filter((k) => {
    if ((k.tr || 1) !== tr) return true;
    const s = k.pos, e = k.pos + k.len;
    if (e <= a + 1e-6 || s >= b - 1e-6) return true;
    n++;
    if (e > b + 1e-6) add.push({ ...k, pos: b, off: k.off + (b - s), len: e - b, fin: 0 });    // the part after the gap
    if (s < a - 1e-6) { k.len = a - s; k.fout = 0; return true; }                                 // the part before it
    return false;
  });
  E.blocks.push(...add);
  return n;
}
function opSpace(E, t, d) { const i = splitAt(E, t); E.segs.splice(i, 0, { sil: d }); shiftAfter(E, t, d); }
function opCopy(E, a, b) { const C = clone(E); const i0 = splitAt(C, a), i1 = splitAt(C, b); const out = C.segs.slice(i0, i1); if (out[0]) delete out[0].xf; return out; }
function opPaste(E, t, segs) { const i = splitAt(E, t); const d = segs.reduce((x, s) => x + segLen(s), 0); E.segs.splice(i, 0, ...clone(segs)); shiftAfter(E, t, d); return d; }
function joins(E) { const out = []; let p = 0; E.segs.forEach((s, i) => { if (i > 0) out.push({ i, t: p, xf: s.xf || 0 }); p += segLen(s); }); return out; }
function addUnlock(E, a, b) {
  const all = [...E.unlocks, [a, b]].sort((x, y) => x[0] - y[0]), out = [];
  for (const r of all) { const p = out[out.length - 1]; if (p && r[0] <= p[1] + 1e-6) p[1] = Math.max(p[1], r[1]); else out.push([r[0], r[1]]); }
  E.unlocks = out;
}
function removeUnlock(E, a, b) {
  const out = [];
  for (const [x, y] of E.unlocks) { if (y <= a || x >= b) out.push([x, y]); else { if (x < a) out.push([x, a]); if (y > b) out.push([b, y]); } }
  E.unlocks = out;
}
// the edited audio, mixed in the browser (the server only ever reads the finished wav)
function renderEdit(E, src, blockBufs, mainOnly) {
  const sr = src.sampleRate, ch = Math.min(2, src.numberOfChannels), N = Math.max(1, Math.round(totalLen(E) * sr));
  const out = ctx().createBuffer(ch, N, sr);
  const O = [...Array(ch)].map((_, c) => out.getChannelData(c)), S = [...Array(ch)].map((_, c) => src.getChannelData(c));
  const lens = E.segs.map(segLen);
  const half = E.segs.map((s, i) => (i > 0 && s.xf ? Math.min(s.xf / FPS / 2, lens[i - 1] / 2, lens[i] / 2) : 0));   // half-width of the fade in front of piece i
  let t = 0;
  const main = mainOnly || audible(E, 0);
  E.segs.forEach((s, i) => {
    const l = lens[i], hin = half[i], hout = i < E.segs.length - 1 ? half[i + 1] : 0;
    if (main && s.sil == null) {
      const n0 = Math.round((t - hin) * sr), n1 = Math.round((t + l + hout) * sr), s0 = Math.round((s.a - hin) * sr);
      const fi = Math.round(2 * hin * sr), fo = Math.round(2 * hout * sr);
      for (let n = Math.max(0, n0); n < Math.min(N, n1); n++) {
        const k = n - n0, si = s0 + k;
        if (si < 0 || si >= src.length) continue;
        let gn = 1;
        if (fi && k < fi) gn *= Math.sin((k / fi) * Math.PI / 2);
        if (fo && n1 - n <= fo) gn *= Math.sin(((n1 - n) / fo) * Math.PI / 2);
        for (let c = 0; c < ch; c++) O[c][n] += S[c][si] * gn;
      }
    }
    t += l;
  });
  const list = mainOnly ? [] : E.blocks.filter((b) => !b.mute && audible(E, b.tr));
  if (!mainOnly) {                                   // a closed separated track: its unmuted parts play
    const so = E.tracks.some((k) => k.solo);
    for (const t of E.tracks) if (t.kids && (so ? t.solo : !t.mute)) for (const k of t.kids) if (!k.track.mute) list.push(...k.blocks.filter((b) => !b.mute));
  }
  for (const b of list) {
    const bb = blockBufs.get(b.rel);
    if (!bb) continue;
    const B = [...Array(bb.numberOfChannels)].map((_, c) => bb.getChannelData(c));
    const n0 = Math.round(b.pos * sr), len = Math.round(b.len * sr), s0 = Math.round(b.off * sr);
    const fi = Math.round((b.fin || 0) * sr), fo = Math.round((b.fout || 0) * sr);
    const vol = Math.pow(10, (b.gain || 0) / 20);            // the clip's own volume, in dB
    for (let k = 0; k < len; k++) {
      const n = n0 + k, si = s0 + k;
      if (n < 0 || n >= N || si < 0 || si >= bb.length) continue;
      let gn = vol;
      if (fi && k < fi) gn *= b.sine ? Math.sin((k / fi) * Math.PI / 2) : k / fi;
      if (fo && len - k <= fo) gn *= b.sine ? Math.sin(((len - k) / fo) * Math.PI / 2) : (len - k) / fo;
      for (let c = 0; c < ch; c++) O[c][n] += (B.length > c ? B[c][si] : B[0][si]) * gn;
    }
  }
  return out;
}

// ------------------------------------------------------------------ state helpers
function vcState(node) {
  try { return { ...VC_DEFAULT, ...JSON.parse(W(node, "vc_state")?.value || "{}") }; } catch { return { ...VC_DEFAULT }; }
}
function setVc(node, patch) {
  const v = { ...vcState(node), ...patch };
  const w = W(node, "vc_state");
  if (w) w.value = JSON.stringify(v);
  node.setDirtyCanvas?.(true, true);
  return v;
}
function editState(node) { try { const d = JSON.parse(W(node, "edit_state")?.value || "{}"); return d && typeof d === "object" ? d : {}; } catch { return {}; } }
function setEditState(node, d) { const w = W(node, "edit_state"); if (w) w.value = JSON.stringify(d); node.setDirtyCanvas?.(true, true); }
const settings = (node) => ({
  audio_file: W(node, "audio_file")?.value || "",
  clip_seconds: +W(node, "clip_seconds")?.value || 10,
  overlap_frames: +W(node, "overlap_frames")?.value || 0,
  number_of_clips: +W(node, "number_of_clips")?.value || 0,
  split_name: W(node, "split_name")?.value || "clips",
});
const baseRel = (node) => settings(node).audio_file;
function layoutClips(dur, s) {
  const L = clipFrames(s.clip_seconds), step = L - s.overlap_frames;
  if (step <= 0 || !dur) return { L, clips: [] };
  const total = Math.round(dur * FPS);
  const n = s.number_of_clips > 0 ? s.number_of_clips : Math.max(1, Math.ceil(Math.max(0, total - L) / step) + 1);
  const clips = [];
  for (let i = 0; i < n; i++) { const st = i * step / FPS, e = st + L / FPS; clips.push({ s: st, e, pad: Math.max(0, e - dur) }); }
  return { L, clips };
}
function linkedShot(node) {
  const inp = node.inputs?.find((i) => i.name === "shot_number");
  if (!inp || inp.link == null) return null;
  const link = app.graph.links?.[inp.link] ?? app.graph.links?.get?.(inp.link);
  const src = link && app.graph.getNodeById(link.origin_id);
  const w = src?.widgets?.find((x) => x.name === "shot_number");
  return w ? +w.value : null;
}
// with nothing wired: the Geiru Shot Counter in the workflow, read the way the counter works its number out
async function counterShot() {
  const c = (app.graph?._nodes || []).find((n) => n.type === COUNTER && n.mode !== 2 && n.mode !== 4);
  if (!c) return null;
  const classic = W(c, "use_classic_counter")?.value !== false;
  if (classic) return +W(c, "shot_number")?.value || 1;
  try {
    const r = await (await api.fetchApi("/clown/saved_shot?prefix=" + encodeURIComponent(W(c, "latent_prefix")?.value || ""))).json();
    return r.next || null;
  } catch { return null; }
}

function creditLine(cls, items) {                 // "Credits: name (what) · name (what)", each name opens that project's GitHub
  const d = el("div", cls); d.append("Credits: ");
  items.forEach(([name, what, url, tip], i) => {
    if (i) d.append(" · ");
    const a = el("a", null, name); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.title = tip + "\n" + url;
    a.style.cssText = "color:#ED93B1;text-decoration:underline;cursor:pointer;";
    d.append(a, ` (${what})`);
  });
  return d;
}
// ------------------------------------------------------------------ build the panel
const HW = 110, RH = 28, LH = 88, IND = 24;          // IND: how far a separated part sits in, under its track
const MIN_W = 500, SIDE_W = 210;                   // the node never gets narrower than its buttons need
const minW = (node) => MIN_W + (node._gas?.sideOpen ? SIDE_W : 0);                 // editor canvas: track-header width, ruler height, lane height
const UNDO = new Map();                            // undo / redo per node id, so it outlives a ComfyUI undo that re-makes the node
async function inputAudio() {                      // the audio files in ComfyUI's input folder, as Load Audio lists them
  try {
    const a = (await (await api.fetchApi("/object_info/LoadAudio")).json())?.LoadAudio?.input?.required?.audio;
    return Array.isArray(a?.[0]) ? a[0] : (a?.[1]?.options || []);
  } catch { return []; }
}
function sliceBuf(buf, a, b) {
  const sr = buf.sampleRate, s0 = Math.max(0, Math.round(a * sr)), s1 = Math.min(buf.length, Math.round(b * sr)), n = Math.max(1, s1 - s0);
  const out = ctx().createBuffer(buf.numberOfChannels, n, sr);
  for (let c = 0; c < buf.numberOfChannels; c++) out.getChannelData(c).set(buf.getChannelData(c).subarray(s0, s0 + n));
  return out;
}

function build(node) {
  injectCss();
  const g = { src: null, srcRel: null, buf: null, mainBuf: null, E: freshEdit(1), blockBufs: new Map(), clipb: null, sel: null, selBlock: -1,
              v0: 0, v1: 1, drag: null, clips: [], L: 0, split: false, ph: 0, playing: -1, node_src: null, grain: null,
              raf: null, shot: 1, shotHow: "", view: "main", adv: false, rec: null, sideOpen: false, activeTr: -1, vcPut: "new", files: [] };
  node._gas = g;
  const stacks = () => { const k = node.id + ":" + (g.tab || "aud"); let s = UNDO.get(k); if (!s) { s = { u: [], r: [] }; UNDO.set(k, s); } return s; };
  const changed = () => { g.split = false; paint(node); g.loadTr?.(); };
  const root = el("div", "gas");
  const credit = creditLine("gas-credit", [
    ["diodiogod", "voice changer", "https://github.com/diodiogod/TTS-Audio-Suite", "The ChatterBox voice changer, built in from TTS Audio Suite"],
    ["Nekodificador", "editor layout", "https://github.com/Nekodificador/ComfyUI-NKD-Preview-Tools", "The editor's layout follows the NKD Audio Timeline"],
    ["Trent", "Whisper", "https://github.com/TrentHunter82/TrentNodes", "Transcribe uses the Whisper code from TrentNodes, built in"],
    ["christian-byrne", "audio separation", "https://github.com/christian-byrne/audio-separation-nodes-comfyui", "Separate audio tracks and Vocals only run Demucs the way his audio separation nodes do"]]);

  const fileRow = (icon, color) => {
    const box = el("div", "gas-file");
    const ic = el("span"); ic.textContent = icon; ic.style.color = color;
    const nm = el("span", "nm dim", "drop or load a file");
    const du = el("span", "dim", "");
    const play = el("span", "gas-ic", "▶"); play.title = "Play";
    const x = el("span", "gas-ic", "×"); x.title = "Remove";
    box.append(ic, nm, du, play, x);
    box.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); box.classList.add("drag"); });
    box.addEventListener("dragleave", (e) => { e.stopPropagation(); box.classList.remove("drag"); });
    return { box, nm, du, play, x };
  };
  const mainFile = fileRow("♪", "#5DCAA5");
  g.offs = [];                                     // things to undo when the node is removed, so nothing keeps it (and its audio) alive
  const pickIn = makePicker("input audio", "Pick an audio or video file from ComfyUI's input folder. Type to search."); pickIn.el.classList.add("inrow"); g.offs.push(pickIn.dispose);
  pickIn.selectMode = true;
  const bLoadPick = el("button", "gas-b pk sm", "Load"); bLoadPick.title = "Load the picked file onto the timeline"; bLoadPick.style.display = "none";
  mainFile.nm.title = "Click to pick input audio (type to search), or drop a file here";
  mainFile.nm.style.cursor = "pointer"; mainFile.nm.onclick = () => pickIn.open();

  // --- settings
  const wRow = (label, input, tip) => { const r = el("div", "gas-w"); const l = el("span", null, label); l.title = tip || ""; r.title = tip || ""; r.append(l, input); return r; };
  const pmPair = (onStep, tipM, tipP, gate) => {   // side-by-side − / + buttons (easier to hit than tiny up/down arrows)
    const w = el("span"); w.style.cssText = "display:inline-flex;gap:2px;flex:0 0 auto;";
    const m = el("span", "gas-pm", "−"), p = el("span", "gas-pm", "+"); m.title = tipM; p.title = tipP;
    for (const [b, d] of [[m, -1], [p, 1]]) {
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); if (gate && gate.disabled) return; onStep(d); });
      b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); });
    }
    w.append(m, p); return w;
  };
  g.pmPair = pmPair;
  const num = (wname, step, min, max) => {
    const i = el("input"); i.type = "number"; i.step = step; i.min = min; i.max = max;
    i.onchange = () => { const w = W(node, wname); if (w) w.value = +i.value; changed(); };
    return i;
  };
  const inSec = num("clip_seconds", 0.5, 0.5, 30), inOv = num("overlap_frames", 1, 0, 340), inN = num("number_of_clips", 1, 0, 999);
  inOv.step = 17; inOv.min = 0;
  const fixOv = (want) => {                        // the overlap actually used: the one you set, lowered only if the clip is too short for it
    const L = clipFrames(+W(node, "clip_seconds")?.value || 10), o = Math.min(snapOv(want), maxOv(L)), w = W(node, "overlap_frames");
    if (w) w.value = o; inOv.value = o;
    return o;
  };
  inOv.onchange = () => { g.ovWant = snapOv(+inOv.value || 0); const o = fixOv(g.ovWant); if (o < g.ovWant) say(`Overlap ${g.ovWant} is more than half a ${clipFrames(+W(node, "clip_seconds").value)}-frame clip, so it's ${o} for now.`); changed(); };
  // clip length: shows the exact seconds of an H3 length; the arrows (and the wheel) step one 17-frame block at a time
  inSec.type = "text"; inSec.inputMode = "decimal";
  const setSec = (frames) => {                     // set the clip length in frames (always 5 + 17n)
    const L = Math.max(5, Math.min(721, frames)), w = W(node, "clip_seconds"); if (w) w.value = +(L / FPS).toFixed(4); inSec.value = secTxt(L);
    if (g.ovWant == null) g.ovWant = snapOv(+W(node, "overlap_frames")?.value || 0); fixOv(g.ovWant); changed();
  };
  inSec.addEventListener("keydown", (e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); setSec(clipFrames(+W(node, "clip_seconds").value) + (e.key === "ArrowUp" ? 17 : -17)); } });
  inSec.addEventListener("wheel", (e) => { if (document.activeElement !== inSec) return; e.preventDefault(); setSec(clipFrames(+W(node, "clip_seconds").value) + (e.deltaY < 0 ? 17 : -17)); }, { passive: false });
  const secPm = pmPair((d) => setSec(clipFrames(+W(node, "clip_seconds").value) + 17 * d), "17 frames shorter", "17 frames longer", inSec);
  inSec.onchange = () => {                         // typed seconds round UP to the next H3 length (a shown value like 9.417 stays put)
    const typed = Math.max(0.01, parseFloat(inSec.value) || 10), f = Math.ceil(typed * FPS - 0.05);
    setSec(Math.max(5, 5 + 17 * Math.ceil((f - 5) / 17)));
  };
  const inName = el("input"); inName.onchange = () => { const w = W(node, "split_name"); if (w) w.value = inName.value; changed(); };
  const inVae = el("select"); inVae.style.width = "230px";
  for (const o of W(node, "audio_vae")?.options?.values || ["none"]) { const op = el("option", null, o); op.value = o; inVae.append(op); }
  inVae.onchange = () => { const w = W(node, "audio_vae"); if (w) w.value = inVae.value; node.setDirtyCanvas?.(true, true); };
  const secLabel = el("span", null, ""); secLabel.style.color = "#999";
  const secWrap = el("span"); secWrap.style.cssText = "display:flex;align-items:center;gap:4px;"; inSec.style.width = "50px"; secWrap.append(inSec, secLabel, secPm);
  const nLabel = el("span"); nLabel.style.color = "#ddd";
  const nWrap = el("span"); nWrap.style.cssText = "display:flex;align-items:center;gap:4px;"; inN.style.width = "40px"; nWrap.append(nLabel, inN);
  inOv.style.width = "50px"; inOv.type = "text"; inOv.inputMode = "numeric";
  const ovPm = pmPair((d) => {                     // overlap steps through the H3 sizes: 0, 5, 22, 39, 56...
    const cur = +W(node, "overlap_frames")?.value || 0, nx = d > 0 ? (cur < 5 ? 5 : cur + 17) : (cur <= 5 ? 0 : cur - 17);
    g.ovWant = snapOv(nx); const o = fixOv(g.ovWant); if (o < g.ovWant) say(`Overlap ${g.ovWant} is more than half a ${clipFrames(+W(node, "clip_seconds").value)}-frame clip, so it's ${o} for now.`); changed();
  }, "Less overlap (17 frames)", "More overlap (17 frames)", inOv);
  const ovWrap = el("span"); ovWrap.style.cssText = "display:flex;align-items:center;gap:4px;"; ovWrap.append(inOv, ovPm);
  const nPad = el("span"); nPad.style.cssText = "display:inline-block;width:42px;flex:0 0 auto;";      // keeps the clips number lined up with the numbers above
  const grid = el("div", "gas-grid");
  grid.append(
    wRow("clip_seconds", secWrap, "Clip length, snapped to an H3 length (5 + 17k frames at 24 fps)."),
    wRow("overlap", ovWrap, "overlap_frames: frames each clip shares with the clip before it."),
    wRow("split_name", inName, "Folder name for the clips."),
    wRow("clips", (() => { const w = el("span"); w.style.cssText = "display:flex;align-items:center;gap:4px;"; w.append(nLabel, nPad); return w; })(), "How many clips the file makes at this clip length and overlap."));
  const vaeRow = wRow("audio_vae", inVae, "The H3 audio VAE, loaded inside the node for the audio_latent output. none = only the audio output works.");

  // --- main buttons
  const btn = (t, tip, cls) => { const b = el("button", "gas-b" + (cls ? " " + cls : ""), t); b.title = tip; return b; };
  const bLoad = btn("Load file", "Pick an audio (or video) file from your computer. You can also drag one onto the file row.");
  const bRec = btn("● Record", "Record from your microphone.", "rec");
  const bEdit = btn("✂ Edit", "Open the audio editor: tracks, cut, move, crossfade, change a voice, and unlock stretches for MiniMax to re-make.");
  const bSplit = btn("Split and save", "Cut every clip and save them to output/geiru_clips/<split_name>/ as FLAC files (lossless, smaller than wav). (Run doesn't need this: it cuts the clip for the current shot by itself.)", "pk");
  const bExport = btn("Export", "Save the whole track as ONE file, not split: what you hear now, with your edits and voice changes. Goes to output/geiru_audio_exports/ (a different folder from the split clips), as a FLAC file, numbered so nothing is overwritten.");
  const bClear = btn("Clear", "Remove the split clips from temp. (The × on the file row removes the loaded audio.)");
  const bTr = btn("Transcribe", "Write down the words: the full audio and every clip by itself, with Whisper (built in, from TrentNodes by Trent). With Chunk transcript at silence ticked, the full audio is done in pieces cut at its quiet spots, then put back together. The text output gives the words for the current shot.");
  const bSessLoad = btn("Load edit", "Bring back an edit you saved earlier: the audio file, every cut, track, clip, fade, volume, unlocked stretch, the voice changer settings and the clip length. You don't need to load audio first.");
  const bSessSave = btn("Save edit", "Save the edit as it is now, under a name, so you can come back to it later (Load edit). Saved in input/geiru_audio/sessions/.");
  const bAuto = btn("Restore last edit of this file", "This file was edited before. Bring that edit back.", "pk"); bAuto.style.display = "none";
  const bOpen = btn("Open clips folder", "Open the folder Split and save wrote this split's clips to (output/geiru_clips/<split name>/). Greyed out until the clips have been split and saved. It opens on the computer ComfyUI runs on.");
  bOpen.disabled = true;
  const sessRow = el("div", "gas-row"); sessRow.append(bSessLoad, bSessSave, bOpen, bAuto);
  g.checkClips = async () => {                       // is there a saved clips folder for this split name?
    const nm = settings(node).split_name;
    try { const r = await (await api.fetchApi(ROUTE + "/clips_saved", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ split_name: nm }) })).json();
      if (settings(node).split_name === nm) bOpen.disabled = !(r.ok && r.exists); } catch { bOpen.disabled = true; }
  };
  bOpen.onclick = async () => {
    try { const r = await (await api.fetchApi(ROUTE + "/open_clips", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ split_name: settings(node).split_name }) })).json();
      say(r.ok ? `Opened ${r.folder}` : r.error); if (!r.ok) g.checkClips(); } catch (e) { say("Couldn't open the folder: " + e.message); }
  };
  const sess = el("div", "gas-sess"); sess.style.display = "none";
  const mainBtns = el("div", "gas-row"); mainBtns.append(bLoad, bRec, bEdit, bTr, bSplit, bExport, bClear);
  // --- transcript panel
  const trPn = el("div", "gas-pn"); trPn.style.display = "none";
  const trHd = el("div", "gas-row"); const trT = el("span", "gas-gl", "Transcript"); trT.style.flex = "1";
  const trModel = el("select", "gas-pick"), trLang = el("select", "gas-pick"); trModel.style.cssText = "flex:0 0 150px;width:150px;height:20px;"; trLang.style.cssText = "flex:0 0 84px;width:84px;height:20px;";
  trModel.title = "Whisper model. large-v3 is the accurate one; smaller ones are faster."; trLang.title = "Language of the speech";
  const fillSel = (se, opts, cur) => { se.innerHTML = ""; for (const o of opts) { const op = el("option", null, String(o).replace("openai/", "")); op.value = o; se.append(op); } if (opts.includes(cur)) se.value = cur; };
  fillSel(trModel, ["openai/whisper-large-v3"], "openai/whisper-large-v3"); fillSel(trLang, ["english", "auto"], "english");
  api.fetchApi(ROUTE + "/whisper_options").then((r) => r.json()).then((j) => {      // built-in Whisper: the model list (local ones in models/whisper first)
    if (!j?.ok) { g.noWhisper = j?.error || "Whisper couldn't load"; return; }
    const v = vcState(node), pickOr = (list, want, dflt) => (list.includes(want) ? want : dflt);
    fillSel(trModel, j.models, pickOr(j.models, v.whisper_model, "openai/whisper-large-v3")); fillSel(trLang, j.languages, pickOr(j.languages, v.whisper_lang, "english"));
  }).catch(() => { });
  trModel.onchange = () => setVc(node, { whisper_model: trModel.value }); trLang.onchange = () => setVc(node, { whisper_lang: trLang.value });
  trHd.append(trT, trModel, trLang);
  // long audio: transcribe the full audio in pieces cut at the quiet spots
  const CHUNK_OVER = 180;
  const trChunk = el("input"); trChunk.type = "checkbox"; trChunk.checked = !!vcState(node).whisper_chunk;
  const trOpt = el("label", "gas-row"); trOpt.style.cssText = "gap:6px;color:#aaa;font-size:11px;cursor:pointer;";
  trOpt.title = "Transcribe the full audio in pieces of up to 28 seconds, cut at its quiet spots so no word is cut, then put the pieces back together with their times. Steadier and better timed on long audio. Each clip still gets its own transcript either way.";
  trOpt.append(trChunk, el("span", null, "Chunk transcript at silence"), el("span", "gas-dim", "· recommended when the audio is longer than 3 minutes"));
  trChunk.onchange = () => setVc(node, { whisper_chunk: trChunk.checked }); g.trChunk = trChunk;
  const trVoc = el("input"); trVoc.type = "checkbox"; trVoc.checked = !!vcState(node).whisper_vocals;
  const trVocL = el("label", "gas-opt"); trVocL.title = "Take the music out first (built-in Demucs), so Whisper hears just the voice. Better words over loud music. Only used for transcribing: your audio doesn't change.";
  trVocL.append(trVoc, el("span", null, "Vocals only"), el("span", "gas-dim", "· takes the music out before transcribing"));
  trVoc.onchange = () => setVc(node, { whisper_vocals: trVoc.checked }); g.trVoc = trVoc;
  const trFull = el("div", "gas-trfull"), trList = el("div", "gas-trlist");
  trPn.append(trHd, trFull, trList);
  const reqBody = () => ({ ...settings(node), vc: vcState(node), edit: editState(node) });
  const showTr = (d) => {
    g.tr = d && d.ok ? d : null; trPn.style.display = g.tr ? "block" : "none";
    if (g.tr) {
      trFull.textContent = g.tr.full || "(no words found)"; trList.innerHTML = "";
      g.tr.clips.forEach((t, i) => { const r = el("div", "gas-trc" + (i === g.shot - 1 ? " on" : "")); r.append(el("b", null, String(i + 1)), el("span", null, t || "—"));
        r.title = "Click to copy"; r.onclick = () => { navigator.clipboard?.writeText(t); say(`Copied clip ${i + 1}'s words.`); }; trList.append(r); });
    }
    fit(node); paint(node);
  };
  g.showTr = showTr;
  g.loadTr = async (tries = 4) => {                // the saved transcript for this file and these settings, if there is one
    const my = (g.trSeq = (g.trSeq || 0) + 1);       // only the newest request counts
    g.checkClips?.();                                // the split name may have changed too
    if (!settings(node).audio_file) return showTr(null);
    let d;
    try { d = await (await api.fetchApi(ROUTE + "/transcript", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(reqBody()) })).json(); }
    catch { if (my === g.trSeq && tries > 1) setTimeout(() => { if (my === g.trSeq) g.loadTr(tries - 1); }, 1500); return; }   // the page was still starting up: try again, and keep what's shown
    if (my === g.trSeq) showTr(d);
  };
  // Transcribing runs in the background on the server; the panel asks how far it is every second or so.
  // (One long request timed out on long audio.)
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const followTr = async () => {
    if (g.trPolling) return; g.trPolling = true;
    bTr.disabled = true; bTr.textContent = "Transcribing…";
    let misses = 0;
    while (!g.dead) {
      await new Promise((r) => setTimeout(r, 1500));
      let r;
      try { r = await (await api.fetchApi(ROUTE + "/transcribe_status")).json(); misses = 0; }
      catch { if (++misses > 40) { say("Lost touch with ComfyUI while transcribing. It may still finish: the words will show when you reload."); break; } continue; }
      if (r.running) {
        say(r.label ? `Transcribing ${r.label}… (${mmss(r.seconds)})` : `Loading Whisper… (${mmss(r.seconds)})`);
        continue;
      }
      if (r.error) say("Transcribe failed: " + r.error);
      else if (r.result) { await g.loadTr(); say(g.tr ? `Transcribed: the full audio${r.result.full_parts > 1 ? ` (in ${r.result.full_parts} parts, cut at the quiet spots)` : ""} and ${r.result.clips.length} clips, in ${mmss(r.seconds)}. The text output gives the current shot's words.` + (g.trTip ? " Tip: this audio is over 3 minutes, so Chunk transcript at silence is recommended next time." : "")
        : `Transcribed ${r.result.clips.length} clips in ${mmss(r.seconds)}, but the file or settings here have changed since it started, so it isn't shown. Press Transcribe again.`); }
      break;
    }
    g.trTip = false; g.trPolling = false; bTr.disabled = false; bTr.textContent = "Transcribe";
  };
  bTr.onclick = async () => {
    if (!settings(node).audio_file) { say("Load or record audio first."); return; }
    if (g.noWhisper) { say("Transcribe can't run: " + g.noWhisper + ". The transformers library is needed (it comes with this node's requirements)."); return; }
    bTr.disabled = true; bTr.textContent = "Transcribing…";
    try {
      const r = await (await api.fetchApi(ROUTE + "/transcribe", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...reqBody(), model_id: trModel.value, language: trLang.value, chunk: trChunk.checked, vocals: trVoc.checked }) })).json();
      if (!r.ok) { say(r.error); bTr.disabled = false; bTr.textContent = "Transcribe"; return; }
      if (r.started && !trChunk.checked && g.buf && g.buf.duration > CHUNK_OVER) g.trTip = true;
      say(r.started ? `Transcribing the full audio and ${g.clips.length} clips with ${trModel.value.replace("openai/", "")}… (the first time, the model has to load or download)` : "A transcription is already running. Following that one…");
      followTr();
    } catch (e) { say("Transcribe failed: " + e.message); bTr.disabled = false; bTr.textContent = "Transcribe"; }
  };
  api.fetchApi(ROUTE + "/transcribe_status").then((r) => r.json()).then((r) => { if (r.running) followTr(); }).catch(() => { });   // one was already going (the page was refreshed)
  const mainView = el("div", "gas-col"); mainView.style.gap = "6px";
  const fileLine = el("div", "gas-row"); fileLine.style.position = "relative"; fileLine.append(mainFile.box, bLoadPick, pickIn.el); g.bLoadPick = bLoadPick;
  const trOpts = el("div", "gas-row"); trOpts.style.cssText = "gap:14px;flex-wrap:wrap;"; trOpts.append(trOpt, trVocL); trVocL.style.cssText = "display:flex;gap:6px;align-items:center;color:#aaa;font-size:11px;cursor:pointer;";
  mainView.append(vaeRow, grid, mainBtns, trOpts, sessRow, fileLine);

  // --- edit view: toolbar, tracks, voice changer sidebar
  const edView = el("div", "gas-pn gas-ed"); edView.style.display = "none"; edView.tabIndex = 0;
  const ehd = el("div", "gas-hd"); const ehT = el("span", null, "✂  Edit audio"); ehT.style.flex = "1";
  const eInfo = el("span", null, ""); eInfo.style.marginRight = "8px";
  const bSide = btn("🎤 Voice changer", "Open the voice changer: convert the selected clip (or the selection on Main) to another voice.", "t");
  const bDone = btn("Done", "Keep the edits and go back to the splitter.", "pk t"); const eSessSave = btn("Save edit", "Save the edit as it is right now, under a name, so you can come back to it later (Load edit is on the main screen).", "t");
  ehd.append(ehT, eInfo, eSessSave, bSide, bDone);
  const tb = (t, tip, cls) => btn(t, tip, "t" + (cls ? " " + cls : ""));
  const sep = () => el("span", "gas-sep");
  const tb1 = el("div", "gas-tb"), tb2 = el("div", "gas-tb");
  const eHome = tb("⏮", "Playhead to the start (Home)"), ePlay = tb("▶", "Play (Space)"), eStop = tb("■", "Stop");
  const eIn = tb("[", "Start the selection at the playhead (I)"), eOut = tb("]", "End the selection at the playhead (O)");
  const zOut = tb("−", "Zoom out (or scroll)"), zIn = tb("+", "Zoom in (or scroll)"), zFit = tb("Fit", "Show the whole file (F)");
  const eSnap = tb("Snap", "Snap to H3 frames (1/24 s)", "tg");
  const eUndo = tb("↶", "Undo (Ctrl+Z)"), eRedo = tb("↷", "Redo (Ctrl+Shift+Z)");


  const eBlade = tb("Razor", "Cut the clip under the playhead in two (W). For clips on the extra tracks.");
  const eDup = tb("Duplicate track", "Copy the track you're working in (click a track's name to pick it; Main if none) onto a new track. Nothing else changes: both tracks play until you mute one (M).");
  const eTrim = tb("Trim to selection", "Keep only the selection: everything before and after it is cut away, on every track. (Undo brings it back.)");
  const eRip = tb("Ripple delete", "Cut the selection out of Main and close the gap. (Delete)"), eSil = tb("Silence", "Silence the selection on the track you're working in (its name is highlighted; Main if none). On Main the stretch becomes silence. On another track the stretch is cut out of its clips and the gap stays.");
  const eSpaceN = el("input"); eSpaceN.type = "number"; eSpaceN.value = "1.00"; eSpaceN.step = 0.01; eSpaceN.min = 0.01; eSpaceN.title = "Seconds of space to add";
  eSpaceN.onchange = () => { eSpaceN.value = Math.max(0.01, +eSpaceN.value || 1).toFixed(2); };
  const eSpace = tb("", "Add silence at the playhead; everything after it moves along.", "sp"); eSpaceN.type = "text"; eSpaceN.style.width = "34px";
  eSpace.append("Insert ", eSpaceN, " s space", pmPair((d) => { eSpaceN.value = Math.max(0.01, (+eSpaceN.value || 1) + d * 0.25).toFixed(2); }, "0.25 s less", "0.25 s more"));
  eSpaceN.addEventListener("click", (e) => e.stopPropagation());
  eSpaceN.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") eSpace.onclick(); });
  const eUnlock = tb("🔓 Unlock", "MiniMax re-makes the sound in the selection (audio_latent output). The rest stays locked. Press again on an unlocked selection to lock it.", "pk");
  const eXfN = el("input"); eXfN.type = "number"; eXfN.min = 1; eXfN.max = 96; eXfN.step = 1; eXfN.title = "Default crossfade length in frames (12 = half a second)";
  const eXfAll = tb("", "Add a crossfade at every edit point on Main. Click the diamond on a join to turn one on or off; drag its edges to change its length.", "sp"); eXfN.type = "text"; eXfN.style.width = "28px";
  eXfAll.append("Crossfade all ", eXfN, " fr", pmPair((d) => { eXfN.value = Math.max(1, Math.min(96, (+eXfN.value || 12) + d)); eXfN.onchange(); }, "1 frame shorter", "1 frame longer"));
  eXfN.addEventListener("click", (e) => e.stopPropagation()); eXfN.addEventListener("keydown", (e) => e.stopPropagation());
  // volume of the selected clip, in dB (0 = as recorded, +6 is about twice as loud, -6 about half)
  const eGainN = el("input"); eGainN.type = "text"; eGainN.inputMode = "decimal"; eGainN.value = "0.0"; eGainN.style.width = "44px";
  eGainN.title = "Volume change for the selected clip, in dB. 0 = as recorded, +6 is about twice as loud, -6 about half. From -60 to +24.";
  const eGain = tb("", "Make the selected clip louder or quieter. Click a clip on an extra track first (to change Main, use Duplicate track and change the copy).", "sp"); const gStep = (t, d, tip) => { const k = el("span", "gas-pm", t); k.title = tip; k.onclick = (e) => { e.stopPropagation(); setGain((g.E.blocks[g.selBlock]?.gain || 0) + d); }; return k; };
  eGain.append("Clip volume ", eGainN, " dB ", gStep("−", -1, "1 dB quieter"), gStep("+", 1, "1 dB louder"));
  const setGain = (v) => {
    const b = g.E.blocks[g.selBlock];
    if (!b) { say("Click a clip on an extra track first. To change Main, press Duplicate track and change the copy."); eGainN.value = "0.0"; return; }
    v = Math.max(-60, Math.min(24, Math.round((+v || 0) * 10) / 10));
    if (Math.abs(v - (b.gain || 0)) < 1e-6) { eGainN.value = v.toFixed(1); return; }
    const i = g.selBlock; edit((E) => { const k = E.blocks[i]; if (v) k.gain = v; else delete k.gain; });
    say(`Clip volume ${v > 0 ? "+" : ""}${v.toFixed(1)} dB.` + (v > 0 ? " Red in the waveform means it's over full volume: bring it down." : ""));
  };
  eGainN.onchange = () => setGain(eGainN.value);
  eGain.onclick = (e) => { if (e.target !== eGainN) eGainN.focus(); };
  eGainN.addEventListener("click", (e) => e.stopPropagation());
  eGainN.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { setGain(eGainN.value); eGainN.blur(); edView.focus(); } });   // back to the editor, so Ctrl+Z and Space work
  g.syncGain = () => { const b = g.E.blocks[g.selBlock]; if (document.activeElement !== eGainN) eGainN.value = (b?.gain || 0).toFixed(1); eGain.style.opacity = b ? "1" : ".45"; };
  const eMuteClip = tb("Mute clip", "Latent output only: click a clip, then press this (or M). It's left out of what the model samples on; the audio output keeps it. Press again to bring it back.", "pk");
  tb1.append(eHome, ePlay, eStop, sep(), eIn, eOut, sep(), zOut, zIn, zFit, sep(), eSnap, sep(), eUndo, eRedo);
  tb2.append(eBlade, eTrim, eRip, eSil, eMuteClip, eSpace, sep(), eUnlock, sep(), eXfAll, sep(), eDup, sep(), eGain);
  const AUD_ONLY = [eBlade, eTrim, eRip, eSpace, eXfAll, eDup];
  // --- audio output and latent output
  const latTabs = el("div", "gas-tabs");
  const tBoth = el("span", "gas-tab on", "Audio and latent output"), tAud = el("span", "gas-tab", "Audio output"), tLat = el("span", "gas-tab", "Latent output");
  const bSepLat = el("span", "gas-tab act", "Separate audio and latent output"), bRemLat = el("span", "gas-tab act", "Remove latent separation");
  tBoth.title = "One edit for both: what you hear is what's split and what the model samples on.";
  bSepLat.title = "Give the latent its own copy of this edit, so you can take things out of what the model samples on (music, an off-screen voice) and keep them in the audio output.";
  tAud.title = "What comes out of the audio output: connect it to your Save Video node. You can also use it as a reference.";
  tLat.title = "What the model samples on. " + "Connect the audio output to your Save Video node. You can also use the audio output as a reference.";
  bRemLat.title = "Delete the latent output's edits and go back to one edit for both.";
  latTabs.append(tBoth, tAud, tLat, bSepLat, bRemLat);
  const latNote = el("div", "gas-latnote", "Latent output: what the model samples on. Edits here don't change the audio output. Example: mute the music so the singing lines up tighter, or silence an off-screen voice. When you use this, connect the audio output to your Save Video node. You can also use the audio output as a reference.");
  const sepBar = el("div", "gas-sepbar");
  const sepModel = el("select"); for (const m of ["htdemucs", "htdemucs_ft", "htdemucs_6s", "hdemucs_mmi", "mdx"]) { const o = el("option", null, m); o.value = m; sepModel.append(o); }
  sepModel.title = "htdemucs: good and quick. htdemucs_ft: a bit better, slower. htdemucs_6s: also splits out guitar and piano.";
  const PARTS = [["vocals", "Vocals", 1], ["drums", "Drums", 1], ["bass", "Bass", 1], ["other", "Other", 1], ["guitar", "Guitar", 0], ["piano", "Piano", 0], ["instrumental", "Instrumental", 0]];
  const partBox = {};
  const sepGo = btn("Separate", "Split the picked track (click its name first) into the parts you ticked. They go under it as their own tracks. Built-in Demucs; the first time, the model downloads.", "pk t");
  sepBar.append(el("span", "gas-gl", "Separate audio tracks"), el("span", null, "Model"), sepModel);
  for (const [k, lab, on] of PARTS) { const l = el("label"), c = el("input"); c.type = "checkbox"; c.checked = !!on; partBox[k] = l; l.append(c, " " + lab); l._c = c; sepBar.append(l); }
  sepBar.append(sepGo);
  g.sepGo = sepGo; g.sepTip = sepGo.title;
  const syncParts = () => { const six = sepModel.value === "htdemucs_6s"; partBox.guitar.style.display = partBox.piano.style.display = six ? "" : "none"; };
  sepModel.onchange = syncParts; syncParts();
  sepModel.addEventListener("keydown", (e) => e.stopPropagation());
  const ec = el("canvas", "ec"); ec.width = 800; ec.height = RH + 2 * LH;
  const eov = el("canvas", "ov"); eov.width = 800; eov.height = 32;
  const eHelp = el("div", "gas-msg", "Unmuted tracks are what gets split · drag the ruler to scrub (Shift snaps to edits) · drag on a track = select there (Shift+drag on a clip) · clips: drag = move, Alt+drag = copy, edges = trim, Ctrl+drag = slip, top corners = fades · Separate audio tracks splits the picked track into parts you can edit");
  eHelp.style.fontSize = "10px";
  const ecWrap = el("div"); ecWrap.style.position = "relative";
  const trPick = makePicker("", "Load audio onto this track. Type to search.", "From my computer…"); trPick.el.classList.add("inrow", "trk"); g.offs.push(trPick.dispose);
  ecWrap.append(ec, trPick.el);
  const edLeft = el("div", "gas-edl"); edLeft.append(tb1, tb2, sepBar, ecWrap, eov, eHelp);

  const side = el("div", "gas-side"); side.style.display = "none";
  const sHd = el("div", "gas-hd"); const sT = el("span", null, "Voice changer"); sT.style.flex = "1"; const sX = el("span", "gas-ic", "×"); sHd.append(sT, sX);
  const sWhat = el("div", "gas-file"); sWhat.style.flex = "0 0 auto";
  const tSel = makePicker("pick a voice", "Target voice: an audio or video file from ComfyUI's input folder. Type to search."); tSel.el.classList.add("full"); g.offs.push(tSel.dispose);
  const tRow = el("div", "gas-row"); const tLoad = btn("Load", "Pick a voice file from your computer.", "t"); const tRec = btn("● Record", "Record the target voice.", "rec t"); const tPlay = btn("▶", "Play the target voice", "t");
  tLoad.style.flex = tRec.style.flex = "1"; tRow.append(tLoad, tRec, tPlay);
  const adv = el("div", "gas-adv", "▸ Advanced");
  const sel = (opts) => { const s = el("select"); for (const o of opts) { const op = el("option", null, o); op.value = o; s.append(op); } return s; };
  const vcInputs = { language: sel(["English"]), device: sel(["auto", "cuda", "xpu", "cpu", "mps"]), exaggeration: el("input"), temperature: el("input"),
    cfg_weight: el("input"), passes: el("input"), chunk: el("input"), chunk_method: sel(["smart", "fixed"]) };
  for (const [k, i] of Object.entries(vcInputs)) {
    if (i.tagName === "INPUT") { i.type = "number"; i.step = k === "chunk" ? 5 : k === "passes" ? 1 : 0.05; i.style.width = "56px"; } else i.style.width = "76px";
    i.onchange = () => setVc(node, { [k]: i.tagName === "INPUT" ? +i.value : i.value });
  }
  const pmNum = (k, stp, lo, hi) => { const i = vcInputs[k]; i.type = "text"; i.inputMode = "decimal"; const w = el("span"); w.style.cssText = "display:flex;align-items:center;gap:4px;";
    w.append(i, pmPair((d) => { const v = Math.max(lo, Math.min(hi, (+i.value || 0) + d * stp)); i.value = v; setVc(node, { [k]: v }); }, "Less", "More")); return w; };
  const advBox = el("div", "gas-col"); advBox.style.display = "none";
  advBox.append(wRow("device", vcInputs.device), wRow("passes", pmNum("passes", 1, 1, 10), "Refinement passes: more passes sound more like the target."),
    wRow("chunk length", pmNum("chunk", 5, 0, 120), "Seconds per piece on long audio (0 = all at once)."), wRow("chunk method", vcInputs.chunk_method, "smart cuts at quiet spots; fixed cuts equal pieces."));
  const putSeg = el("div", "gas-seg"); putSeg.style.display = "flex"; const pNew = el("span", "on", "New track"), pRep = el("span", null, "Replace clip"); pNew.style.flex = pRep.style.flex = "1"; pNew.style.textAlign = pRep.style.textAlign = "center"; putSeg.append(pNew, pRep);
  putSeg.title = "What gets converted is the selected clip, else the track whose name is highlighted, else Main. New track: the new voice goes on its own track and the one it came from is muted, so you can compare. Replace clip: the new voice takes its place on that same clip or track.";
  const bConv = btn("Convert", "Run the ChatterBox voice changer.", "pk"); bConv.style.flex = "0 0 auto";
  const bar = el("div", "gas-bar"); bar.style.flex = "0 0 5px"; bar.append(el("div"));
  const cvSt = el("div", "gas-msg", "");
  const lab = (t) => el("div", "gas-gl", t);
  // drop an audio or video file anywhere on the voice changer to use it as the target voice
  side.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); side.classList.add("drag"); });
  side.addEventListener("dragleave", (e) => { e.stopPropagation(); if (!side.contains(e.relatedTarget)) side.classList.remove("drag"); });
  side.addEventListener("drop", (e) => {
    e.preventDefault(); e.stopPropagation(); side.classList.remove("drag");
    const f = e.dataTransfer?.files?.[0]; if (!f) return;
    if (!/^(audio|video)\//.test(f.type || "") && !/\.(wav|mp3|flac|ogg|m4a|aac|opus|mp4|mov|mkv|webm)$/i.test(f.name || "")) { cvSt.textContent = "That isn't an audio or video file."; return; }
    cvSt.textContent = "loading " + f.name + "…";
    setTarget(f).then(() => { cvSt.textContent = "target voice: " + f.name; });
  });
  side.append(sHd, lab("Converting"), sWhat, lab("Target voice (pick one, or drop a file here)"), tSel.el, tRow, adv, advBox, lab("Put result on"), putSeg, bConv, bar, cvSt);
  const edBody = el("div", "gas-edb"); edBody.append(edLeft, side);
  edView.append(ehd, latTabs, latNote, edBody);

  // --- main timeline
  const tlPn = el("div", "gas-pn");
  const tl = el("div", "gas-tl");
  const cv = el("canvas", "tl"); cv.width = 800; cv.height = 276;
  tl.append(cv);
  const tlRow = el("div", "gas-row"); tlRow.style.marginTop = "4px";
  const bPlay = btn("▶ Play all", "Play the whole file. Click a pink box to play one clip; drag across the waveform to scrub.", "sm");
  const bStop = btn("■", "Stop", "sm");
  const now = el("span", "gas-msg", ""); now.style.cssText = "flex:1;text-align:right;";
  tlRow.append(bPlay, bStop, now);
  const out = el("div", "gas-out", "");
  tlPn.append(tl, tlRow, out);
  const msg = el("div", "gas-msg", "");

  // --- bypass switch: the node does nothing, the latent passes straight through, and the panel greys out
  const byRow = el("label", "gas-by"); const byBox = el("input"); byBox.type = "checkbox";
  byRow.title = "On: the node does nothing. The latent passes straight through, audio is silence and text is empty.";
  const byNote = el("span", "gas-gl", "");
  byRow.append(byBox, el("span", null, "Bypass"), byNote);
  const body = el("div", "gas-body"); body.append(mainView, edView, tlPn, trPn);
  g.syncBypass = () => { const on = !!W(node, "bypass")?.value; byBox.checked = on; body.classList.toggle("off", on);
    byNote.textContent = on ? "bypassed: the latent passes straight through, nothing is added" : ""; if (on) stop(node); };
  byBox.onchange = () => { const w = W(node, "bypass"); if (w) w.value = byBox.checked; g.syncBypass(); node.setDirtyCanvas?.(true, true); };
  root.append(credit, byRow, body, msg); g.trPn = trPn;
  swallow(root);
  Object.assign(g, { root, mainView, edView, tlPn, mainFile, pickIn, tSel, sWhat, inSec, inOv, inN, inName, inVae, secLabel, nLabel, vcInputs,
                     cv, now, out, msg, bSplit, ec, eov, eInfo, eXfN, eUnlock, eSnap, bSide, side, pNew, pRep });
  const say = (t) => { msg.textContent = t || ""; };
  g.say = say;

  // --- files
  const pick = (cb) => { const f = el("input"); f.type = "file"; f.accept = "audio/*,video/*"; f.onchange = () => f.files[0] && cb(f.files[0]); f.click(); };
  const dropOn = (box, cb) => box.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); box.classList.remove("drag"); const f = e.dataTransfer?.files?.[0]; if (f) cb(f); });
  const asAudio = async (rel) => {                // a video: the server pulls its sound out into a wav first
    if (!rel || !/\.(mp4|mov|mkv|webm|m4v|avi)$/i.test(rel)) return rel;
    say("Getting the sound out of " + base(rel) + "…");
    const r = await (await api.fetchApi(ROUTE + "/extract", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file: rel }) })).json();
    if (!r.ok) throw new Error(r.error);
    return r.file;
  };
  const setMainRel = async (rel) => {
    g.pending = null;
    try { rel = await asAudio(rel); } catch (e) { say(e.message); return; }
    stop(node); const w = W(node, "audio_file"); if (w) w.value = rel;
    setEditState(node, {}); const s = stacks(); s.u = []; s.r = []; g.sel = null; g.selBlock = -1; g.split = false; say(""); await reload(node, true);
    g.autoCheck?.(rel);
  };
  const setMain = async (file, name) => { try { say("Uploading…"); await setMainRel(await upload(file, name)); } catch (e) { say("Couldn't load: " + e.message); } };
  const setTarget = async (file, name) => { try { say("Uploading…"); setVc(node, { target: await asAudio(await upload(file, name)) }); say(""); paintFiles(node); } catch (e) { say("Couldn't load: " + e.message); } };
  g.refreshFiles = async () => { g.files = await inputAudio(); paintFiles(node); };
  bLoad.onclick = () => pick((f) => setMain(f));
  dropOn(mainFile.box, (f) => setMain(f));
  pickIn.onSelect = (f) => { g.pending = f === settings(node).audio_file ? null : f; stop(node); paintFiles(node); };   // picked: shown, not loaded
  bLoadPick.onclick = () => { const f = g.pending; g.pending = null; if (f) setMainRel(f); paintFiles(node); };
  pickIn.onOpen = () => g.refreshFiles();
  mainFile.x.onclick = () => setMainRel("");
  const playBuf = (b) => { stop(node); const s = ctx().createBufferSource(); s.buffer = b; s.connect(ctx().destination); s.start(); g.node_src = s; };
  const mStop = el("span", "gas-ic", "■"); mStop.title = "Stop"; mainFile.box.insertBefore(mStop, mainFile.x);
  mainFile.play.title = "Play the whole audio";
  let pendAudio = null;
  mainFile.play.onclick = () => {
    if (g.pending) { stop(node); pendAudio?.pause(); pendAudio = new Audio(viewURL(g.pending)); pendAudio.play().catch(() => say("Couldn't play that file.")); return; }   // picked but not loaded: just listen
    if (!g.buf) { say("Load or record audio first."); return; } play(node, g.ph > 0.02 && g.ph < g.buf.duration - 0.05 ? g.ph : 0, g.buf.duration); };
  mStop.onclick = () => { stop(node); pendAudio?.pause(); pendAudio = null; };
  tSel.onPick = async (f) => { try { setVc(node, { target: await asAudio(f) }); say(""); } catch (e) { say(e.message); } paintFiles(node); };
  tSel.onOpen = () => g.refreshFiles();
  tLoad.onclick = () => pick((f) => setTarget(f));
  tPlay.onclick = async () => { const t = vcState(node).target; if (!t) { say("Pick a target voice first."); return; } try { playBuf(await decodeRel(t)); } catch (e) { say(e.message); } };

  // --- recording
  const record = (button, status, done, idle) => async () => {
    if (g.rec) { g.rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream); const parts = []; const t0 = Date.now();
      mr.ondataavailable = (e) => parts.push(e.data);
      const tick = setInterval(() => { status.textContent = "● recording " + ((Date.now() - t0) / 1000).toFixed(1) + "s"; }, 100);
      mr.onstop = async () => {
        clearInterval(tick); stream.getTracks().forEach((t) => t.stop()); g.rec = null;   // lets go of the microphone
        if (g.dead) return;                                  // the node was deleted while recording: keep nothing
        button.classList.remove("on"); button.textContent = idle;
        try { const b = await ctx().decodeAudioData(await new Blob(parts).arrayBuffer());
          status.textContent = "kept " + b.duration.toFixed(1) + "s";
          await done(toWav(b), `rec_${new Date().toISOString().replace(/[:.]/g, "-")}.wav`); }
        catch (e) { status.textContent = ""; say("Recording failed: " + e.message); }
      };
      g.rec = mr; mr.start(); button.classList.add("on"); button.textContent = "■ Stop";
    } catch (e) { say("Microphone not available: " + e.message); }
  };
  bRec.onclick = record(bRec, msg, setMain, "● Record");
  tRec.onclick = record(tRec, cvSt, setTarget, "● Record");

  // --- main buttons
  bSplit.onclick = async () => {
    const s = settings(node); if (!s.audio_file) { say("Load or record audio first."); return; }
    bSplit.disabled = true; say("Splitting…");
    const post = async (route, body) => (await api.fetchApi(ROUTE + route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    try {
      const r = await post("/split", { ...s, vc: vcState(node), edit: editState(node) });
      if (!r.ok) say(r.error);
      else { const v = await post("/save", { split_name: s.split_name }); g.split = true;
        say(v.ok ? `Saved ${v.count} clips (${r.frames} frames each) to ${v.folder}` : v.error); }
    } catch (e) { say("Split failed: " + e.message); }
    bSplit.disabled = false; paint(node); g.checkClips();
  };
  bExport.onclick = async () => {
    const st = settings(node); if (!st.audio_file) { say("Load or record audio first."); return; }
    bExport.disabled = true; say("Exporting…");
    try {
      const r = await (await api.fetchApi(ROUTE + "/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...st, vc: vcState(node), edit: editState(node) }) })).json();
      say(r.ok ? `Exported ${r.file} (${r.seconds}s${r.edited ? ", edited" : ", no edits"}) to ${r.folder}` : r.error);
    } catch (e) { say("Export failed: " + e.message); }
    bExport.disabled = false;
  };
  bClear.onclick = async () => {
    try { await api.fetchApi(ROUTE + "/clear", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ split_name: settings(node).split_name }) }); } catch { }
    g.split = false; say("Temp clips cleared, including every Run folder for this split_name. (Saved clips in output stay.)"); paint(node);
  };
  bPlay.onclick = () => { if (g.clips.length) play(node, 0, g.clips[g.clips.length - 1].e); };
  bStop.onclick = () => stop(node);
  cv.addEventListener("pointerdown", (e) => {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * cv.width, y = (e.clientY - r.top) / r.height * cv.height;
    const t = x / cv.width * span(g);
    if (y > 144) { const hit = g.clips.map((c, i) => ({ c, i })).filter(({ c, i }) => t >= c.s && t < c.e && Math.abs(y - (166 + (i % 2) * 44)) < 22).pop();
      if (hit) { play(node, hit.c.s, hit.c.e, hit.i); return; } }
    stop(node); cv.setPointerCapture(e.pointerId); g.mdrag = true; scrubMain(e.shiftKey ? snapMain(t) : t);   // drag anywhere off the clip boxes to scrub
  });
  cv.addEventListener("pointermove", (e) => { if (!g.mdrag) return; const r = cv.getBoundingClientRect(); const t = (e.clientX - r.left) / r.width * span(g); scrubMain(e.shiftKey ? snapMain(t) : t); });
  function snapMain(t) {                           // Shift: the playhead jumps to the nearest clip start or end
    const pts = [0, ...g.clips.flatMap((c) => [c.s, c.e]), ...g.E.unlocks.flat()], tol = span(g) * 14 / cv.getBoundingClientRect().width;
    let best = t, bd = tol; for (const p of pts) { const d = Math.abs(p - t); if (d < bd) { bd = d; best = p; } } return best;
  }
  cv.addEventListener("pointerup", () => { g.mdrag = false; if (g.grain) { try { g.grain.stop(); } catch { } g.grain = null; } });
  function scrubMain(t) {                          // move the playhead and play a short grain there, so dragging "searches" the sound
    g.ph = Math.max(0, Math.min(span(g), t));
    if (g.grain) { try { g.grain.stop(); } catch { } }
    if (g.buf && g.ph < g.buf.duration - 0.01) { if (ctx().state === "suspended") ctx().resume(); const s = ctx().createBufferSource(); s.buffer = g.buf; s.connect(ctx().destination); s.start(0, g.ph, 0.09); g.grain = s; }
    paint(node);
  }

  // --- the editor
  const T = () => totalLen(g.E);
  const X = (t) => HW + (t - g.v0) / (g.v1 - g.v0) * (ec.width - HW), TT = (x) => g.v0 + (x - HW) / (ec.width - HW) * (g.v1 - g.v0);
  g.X = X;
  const laneAt = (y) => (y < RH ? -1 : Math.floor((y - RH) / LH));
  const pushUndo = () => { const s = stacks(); s.u.push(JSON.stringify(g.E)); if (s.u.length > 80) s.u.shift(); s.r = []; };
  const rerender = () => {
    if (!g.src) return;
    if (missingBufs().length) {                  // a file was let go (Undo, Unconvert, reopening the editor): load it, then mix
      if (!g.loading) { g.loading = true; loadBufs().finally(() => { g.loading = false; rerender(); }); }
      return;
    }
    const E = g.E, plain = segsPlain(E, g.src.duration);
    g.buf = trivial(E, g.src.duration) ? g.src : renderEdit(E, g.src, g.blockBufs, false);
    g.mainBuf = E.tracks[0]?.folder ? null                 // a separated Main isn't played or drawn: no need to mix it (saves a whole copy of the song)
      : plain ? g.src : (E.blocks.length || !audible(E, 0) ? renderEdit(E, g.src, g.blockBufs, true) : g.buf);
    freeBufs();
    if (g.view !== "edit") { g.blockBufs.clear(); g.mainBuf = null; }   // outside the editor only the finished mix is kept
    g.ph = Math.min(g.ph, T()); g.v1 = Math.min(Math.max(g.v1, g.v0 + 0.3), Math.max(T(), 0.3)); g.v0 = Math.max(0, Math.min(g.v0, g.v1 - 0.3));
    g.dirty = true; paint(node);
  };
  g.rerender = rerender;
  // Memory: the browser keeps only the audio files the edits use right now (both tabs). Anything else (old separations,
  // old voice changes, files only Undo would need) is let go, and loaded again from disk if it's needed later.
  const usedRels = () => new Set([g.E, g.LE, g.EA].flatMap(relsOf));
  const freeBufs = () => { if (!g.blockBufs?.size) return; const u = usedRels(); for (const k of [...g.blockBufs.keys()]) if (!u.has(k)) g.blockBufs.delete(k); };
  const missingBufs = () => [...usedRels()].filter((r) => !g.blockBufs.has(r));
  const loadBufs = async () => {
    for (const r of missingBufs()) { try { g.blockBufs.set(r, await decodeRel(r)); } catch { say("A clip's file is missing: " + base(r)); g.blockBufs.set(r, null); } }
  };
  g.loadBufs = loadBufs; g.freeBufs = freeBufs;
  const dropLat = () => { g.LE = null; UNDO.delete(node.id + ":lat"); g.syncLat?.(); };
  const guardAud = () => {                         // the audio output changes while the latent has its own edit: that edit goes
    if (!g.LE || g.tab === "lat") return true;
    if (!confirm("Editing the audio output will delete your latent output. Are you sure?")) return false;
    dropLat(); say("The latent output was removed. Audio and latent use one edit again."); return true;
  };
  g.guardAud = guardAud;
  const edit = (fn) => { if (!g.src) return; if (!guardAud()) return; stop(node); pushUndo(); const full = g.v1 - g.v0 >= T() - 1e-6; fn(g.E); mergeSegs(g.E); pruneTracks(g.E); if (g.selBlock >= g.E.blocks.length) g.selBlock = -1; if (full) { g.v0 = 0; g.v1 = T(); } rerender(); };
  const needSel = () => { if (!g.sel || g.sel[1] - g.sel[0] < 1e-6) { say("Drag across a track to select a stretch first (on a clip, hold Shift and drag)."); return null; } return g.sel; };
  const zoom = (f, at) => { const tot = T(), w = Math.max(0.3, Math.min(tot, (g.v1 - g.v0) * f)), c = at ?? (g.v0 + g.v1) / 2, r = (c - g.v0) / ((g.v1 - g.v0) || 1);
    g.v0 = Math.max(0, Math.min(tot - w, c - w * r)); g.v1 = g.v0 + w; paint(node); };
  const snapEd = (t) => {                          // Shift: the playhead jumps to the nearest edit point, clip edge, selection or unlock edge
    const E = g.E, pts = [0, T(), ...joins(E).map((j) => j.t), ...E.blocks.flatMap((b) => [b.pos, b.pos + b.len]), ...E.unlocks.flat(), ...(g.sel || [])];
    const tol = (g.v1 - g.v0) * 14 / ((ec.getBoundingClientRect().width || 400) * (ec.width - HW) / ec.width);
    let best = t, bd = tol; for (const p of pts) { const d = Math.abs(p - t); if (d < bd) { bd = d; best = p; } } return best;
  };
  const scrub = (t) => {                           // move the playhead and play a short grain there, so dragging "searches" the sound
    g.ph = Math.max(0, Math.min(T(), t));
    if (g.grain) { try { g.grain.stop(); } catch { } }
    if (g.buf && g.ph < g.buf.duration - 0.01) { const s = ctx().createBufferSource(); s.buffer = g.buf; const gn = ctx().createGain(); gn.gain.value = 0.9; s.connect(gn); gn.connect(ctx().destination); s.start(0, g.ph, 0.09); g.grain = s; }
    paint(node);
  };
  const unlockedAll = (a, b) => g.E.unlocks.some(([x, y]) => x <= a + 1e-6 && y >= b - 1e-6);
  zIn.onclick = () => zoom(0.6); zOut.onclick = () => zoom(1.6); zFit.onclick = () => { g.v0 = 0; g.v1 = T(); paint(node); };
  eHome.onclick = () => { stop(node); g.ph = 0; g.v1 -= g.v0; g.v0 = 0; paint(node); };
  eIn.onclick = () => { const t = snap(g.ph); g.sel = [t, Math.max(t, g.sel && g.sel[1] > t ? g.sel[1] : T())]; paint(node); };
  eOut.onclick = () => { const t = snap(g.ph); g.sel = [Math.min(t, g.sel && g.sel[0] < t ? g.sel[0] : 0), t]; paint(node); };
  eSnap.onclick = () => { SNAP = !SNAP; paint(node); };
  eRip.onclick = () => { const s = needSel(); if (!s) return; edit((E) => opRipple(E, s[0], s[1])); g.ph = s[0]; g.sel = null; paint(node); };
  eTrim.onclick = () => { const s = needSel(); if (!s) return; edit((E) => opTrim(E, s[0], s[1])); g.ph = 0; g.sel = null; g.v0 = 0; g.v1 = T(); paint(node); say(`Trimmed to ${(s[1] - s[0]).toFixed(2)}s.`); };
  eSil.onclick = () => {                           // on the track you're working in: the selected clip's track, else the picked track, else Main
    const s = needSel(); if (!s) return;
    const tr = g.selBlock >= 0 ? (g.E.blocks[g.selBlock]?.tr || 1) : g.activeTr > 0 && g.activeTr < g.E.tracks.length ? g.activeTr : 0;
    const ft = g.E.tracks[tr];
    if (ft?.folder) {                                // a separated track: silence all its parts
      if (ft.kids) { say("Open the separated track first (click its arrow), then press Silence again."); return; }
      const ks = kidsOf(g.E, tr); edit((E) => { for (const k of ks) opSilenceTrack(E, k, s[0], s[1]); });
      say(`Silenced ${s[0].toFixed(2)}–${s[1].toFixed(2)}s on every part of ${ft.name}.`); return;
    }
    if (tr === 0) { edit((E) => opSilence(E, s[0], s[1])); return; }
    const nm = g.E.tracks[tr].name; let n = 0;
    g.selBlock = -1;
    edit((E) => { n = opSilenceTrack(E, tr, s[0], s[1]); });
    say(n ? `Silenced ${s[0].toFixed(2)}–${s[1].toFixed(2)}s on ${nm}.` : `${nm} has no sound in that stretch.`);
  };
  eSpace.onclick = () => { const d = Math.max(1 / FPS, snap(Math.max(0.01, +eSpaceN.value || 1))), t = snap(g.ph); edit((E) => opSpace(E, t, d)); g.sel = [t, t + d]; paint(node); };
  const doCopy = () => { const s = needSel(); if (!s) return false; g.clipb = opCopy(g.E, s[0], s[1]); say(`Copied ${(s[1] - s[0]).toFixed(2)}s.`); return true; };
  const doCut = () => { const s = g.sel; if (!doCopy()) return; edit((E) => opRipple(E, s[0], s[1])); g.ph = s[0]; g.sel = null; paint(node); };
  const doPaste = () => { if (!g.clipb?.length) { say("Nothing copied yet."); return; } const t = snap(g.ph); let d = 0; edit((E) => { d = opPaste(E, t, g.clipb); }); g.sel = [t, t + d]; paint(node); };
  eUnlock.onclick = () => { const s = needSel(); if (!s) return; const lock = unlockedAll(s[0], s[1]); edit((E) => (lock ? removeUnlock(E, s[0], s[1]) : addUnlock(E, s[0], s[1]))); };
  eXfAll.onclick = () => edit((E) => E.segs.forEach((s, i) => { if (i > 0 && !s.xf) s.xf = E.xfDefault; }));
  eXfN.onchange = () => { g.E.xfDefault = Math.max(1, Math.round(+eXfN.value || 12)); g.dirty = true; };
  const restore = (from, to) => { if (from.length && !guardAud()) return; const u = from.pop(); if (!u) { say("Nothing to " + (from === stacks().u ? "undo." : "redo.")); return; } stop(node); to.push(JSON.stringify(g.E)); g.E = JSON.parse(u); g.sel = null; g.selBlock = -1; rerender(); };
  eUndo.onclick = () => restore(stacks().u, stacks().r);
  eRedo.onclick = () => restore(stacks().r, stacks().u);
  const delBlock = () => { const i = g.selBlock; if (i < 0) return; g.selBlock = -1; edit((E) => E.blocks.splice(i, 1)); };
  eDup.onclick = () => {
    if (!g.src) return;
    const E0 = g.E, from = g.activeTr >= 0 && g.activeTr < E0.tracks.length ? g.activeTr : 0;
    let copies = [];
    if (from === 0) {                                        // Main's pieces become clips that point at the same file
      let p = 0;
      for (const sg of E0.segs) { const l = segLen(sg); if (sg.sil == null && l > 1e-6) copies.push({ rel: g.srcRel, pos: p, off: sg.a, len: l, fin: 0, fout: 0, dur: g.src.duration }); p += l; }
      g.blockBufs.set(g.srcRel, g.src);
    } else copies = E0.blocks.filter((b) => b.tr === from).map((b) => ({ ...b }));
    if (!copies.length) { say(`${E0.tracks[from].name} is empty, so there's nothing to duplicate.`); return; }
    const nm = E0.tracks[from].name;
    edit((E) => { E.tracks.push({ name: trackName(nm + " copy"), keep: true }); const tr = E.tracks.length - 1; for (const b of copies) E.blocks.push({ ...b, tr }); });
    g.activeTr = g.E.tracks.length - 1; g.selBlock = -1; paint(node);
    say(`Duplicated ${nm} onto ${g.E.tracks[g.activeTr].name}. Both play now: press M on one to mute it.`);
  };
  eBlade.onclick = () => {
    const t = snap(g.ph), hit = g.E.blocks.map((b, i) => ({ b, i })).filter(({ b, i }) => t > b.pos + 1 / FPS && t < b.pos + b.len - 1 / FPS
      && (g.selBlock >= 0 ? g.selBlock === i : g.activeTr > 0 ? b.tr === g.activeTr : true));
    if (!hit.length) { say("Razor cuts a clip on the extra tracks under the playhead. On Main, drag a selection and use Ripple delete or Silence."); return; }
    edit((E) => { for (const { b } of hit) { const k = t - b.pos; E.blocks.push({ ...b, pos: t, off: b.off + k, len: b.len - k, fin: 0 }); b.len = k; b.fout = 0; } });
  };
  const trackName = (n) => { const names = new Set(g.E.tracks.map((t) => t.name)); let k = n.slice(0, 12), i = 2; while (names.has(k)) k = n.slice(0, 10) + " " + i++; return k; };
  const addBlock = async (file, name, where) => {   // a file from the computer: upload it, then put it on a track
    if (!g.src) { say("Load the main audio first."); return; }
    try { say("Adding…"); await addRel(await upload(file, name), where); } catch (e) { say("Couldn't add: " + e.message); }
  };
  const addRel = async (rel0, where = {}) => {       // a file already in the input folder
    if (!g.src) { say("Load the main audio first."); return; }
    try { const rel = await asAudio(rel0); const b = await decodeRel(rel); g.blockBufs.set(rel, b);
      const t = snap(where.pos ?? g.ph), nm = /^rec_/.test(base(rel)) ? "Rec" : base(rel).replace(/\.[^.]+$/, "");
      edit((E) => {
        let tr = where.tr === "new" ? -1
          : where.tr > 0 && where.tr < E.tracks.length ? where.tr                          // the track it was dropped on / picked for
          : g.activeTr > 0 && g.activeTr < E.tracks.length ? g.activeTr                          // the track you're working in
          : E.tracks.findIndex((k, i) => i > 0 && !E.blocks.some((x) => x.tr === i));          // else an empty track you added
        if (where.tr === "new") tr = -1;
        if (tr < 0) { E.tracks.push({ name: trackName(nm === "Rec" ? "Rec 1" : nm) }); tr = E.tracks.length - 1; }
        E.blocks.push({ rel, pos: t, off: 0, len: b.duration, fin: 0, fout: 0, dur: b.duration, tr });
      });
      const k = g.E.blocks.length - 1; g.selBlock = k; g.activeTr = g.E.blocks[k].tr; g.sel = null;
      say(`Added ${base(rel)} on ${g.E.tracks[g.activeTr].name} at ${t.toFixed(2)}s.`); paint(node); }
    catch (e) { say("Couldn't add: " + e.message); }
  };
  const addTrack = () => { edit((F) => { F.tracks.push({ name: trackName("Track " + F.tracks.length), keep: true }); }); g.activeTr = g.E.tracks.length - 1; paint(node); };

  const openTrackPick = (lane) => {                  // click an empty track (or the lane under the last one): load audio onto it
    const isNew = lane >= g.E.tracks.length, where = isNew ? { tr: "new", pos: 0 } : { tr: lane, pos: 0 };
    if (!isNew) { g.activeTr = lane; paint(node); }
    trPick.onToggle = () => fit(node);              // the loader opens right under the tracks, inside the node (the node grows to fit)
    trPick.onPick = (f) => addRel(f, where);
    trPick.onExtra = () => pick((f) => addBlock(f, undefined, where));
    trPick.onOpen = () => g.refreshFiles();
    trPick.set(g.files, ""); trPick.open();
  };
  const recBtn = { classList: { add: () => { g.recOn = true; paint(node); }, remove: () => { g.recOn = false; paint(node); } }, textContent: "" };
  const recNewTrack = record(recBtn, msg, (f, n) => addBlock(f, n, g.activeTr > 0 && !g.E.tracks[g.activeTr]?.folder && g.E.tracks[g.activeTr]?.parent == null ? { tr: g.activeTr } : { tr: "new" }), "● Record");   // the ● Record button under the tracks
  edView.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); });
  edView.addEventListener("drop", (e) => {          // drop a file on a track to put it there, where you let go
    e.preventDefault(); e.stopPropagation(); const f = e.dataTransfer?.files?.[0]; if (!f) return;
    if (g.tab === "lat") { say("The latent output only takes things away. Add audio on the Audio output tab."); return; }
    const r = ec.getBoundingClientRect(), inside = e.clientY >= r.top && e.clientY <= r.bottom && e.clientX >= r.left && e.clientX <= r.right;
    if (!inside) { addBlock(f); return; }
    const [x, y] = exy(e), lane = laneAt(y);
    addBlock(f, undefined, { tr: lane >= 1 && lane < g.E.tracks.length ? lane : -1, pos: x > HW ? Math.max(0, TT(x)) : undefined });
  });
  const edPlay = () => { if (g.playing >= 0 || g.node_src) { stop(node); return; } const s = g.sel && g.sel[1] - g.sel[0] > 1e-6 ? g.sel : [g.ph >= T() - 0.02 ? 0 : g.ph, T()]; play(node, s[0], s[1], 0); };
  ePlay.onclick = edPlay; eStop.onclick = () => stop(node);
  edView.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
    const hit = (fn) => { e.preventDefault(); fn(); };
    if (g.tab === "lat") {                        // nothing moves on the latent output
      if (k === " ") hit(edPlay); else if (k === "m") hit(eMuteClip.onclick);
      else if (c && k === "z" && e.shiftKey || c && k === "y") hit(eRedo.onclick); else if (c && k === "z") hit(eUndo.onclick);
      else if (k === "i") hit(eIn.onclick); else if (k === "o") hit(eOut.onclick); else if (k === "f") hit(zFit.onclick); else if (k === "home") hit(eHome.onclick);
      return;
    }
    if (k === " ") hit(edPlay);
    else if (k === "delete" || k === "backspace") hit(() => (g.selBlock >= 0 && !g.sel ? delBlock() : !g.sel && g.activeTr > 0 ? g.delTrack(g.activeTr) : eRip.onclick()));
    else if (c && k === "z" && e.shiftKey || c && k === "y") hit(eRedo.onclick);
    else if (c && k === "z") hit(eUndo.onclick);
    else if (c && k === "c") hit(doCopy);
    else if (c && k === "x") hit(doCut);
    else if (c && k === "v") hit(doPaste);
    else if (k === "i") hit(eIn.onclick);
    else if (k === "o") hit(eOut.onclick);
    else if (k === "w") hit(eBlade.onclick);
    else if (k === "f") hit(zFit.onclick);
    else if (k === "home") hit(eHome.onclick);
  });
  const exy = (e) => { const r = ec.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * ec.width, (e.clientY - r.top) / r.height * ec.height]; };
  ec.addEventListener("pointerdown", (e) => {
    if (!g.src) return;
    ec.setPointerCapture(e.pointerId); edView.focus();
    const [x, y] = exy(e), t = TT(x), lane = laneAt(y), E = g.E;
    if (x < HW) {                                                  // track header: M, S, and "+ Add track" under the last track
      const hit = headerHit(x, y);
      if (hit === "fold") { const i = lane; edit((F) => (F.tracks[i].kids ? foldOpen(F, i) : foldClose(F, i))); g.activeTr = i; g.selBlock = -1; paint(node); return; }
      if (g.tab === "lat" && (hit === "rec" || hit === "add" || hit === "del")) return;
      if (hit === "name" && lane >= 0 && lane < E.tracks.length && g.activeTr === lane) { renameTrack(lane); return; }
      if (hit === "M") edit((F) => { F.tracks[lane].mute = !F.tracks[lane].mute; });
      else if (hit === "S") edit((F) => { F.tracks[lane].solo = !F.tracks[lane].solo; });
      else if (hit === "rec") recNewTrack();
      else if (hit === "add") { edit((F) => { F.tracks.push({ name: trackName("Track " + F.tracks.length), keep: true }); }); g.activeTr = g.E.tracks.length - 1; paint(node); }
      else if (hit === "del") delTrack(lane);
      else if (lane >= 0 && lane < E.tracks.length) { g.activeTr = g.activeTr === lane ? -1 : lane; paint(node); }   // click a track's name to work in it
      return;
    }
    if (g.tab !== "lat") { const u = (g.unconvHits || []).find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h); if (u) { unconvert(u.i); return; } }
    if (lane < 0) { stop(node); g.drag = { kind: "scrub" }; scrub(e.shiftKey ? snapEd(t) : t); return; }
    if (lane >= 0 && lane < E.tracks.length && E.tracks[lane].folder && undoHit(x, y, lane)) { unSeparate(lane); return; }
    if (g.tab === "lat") {                                        // latent output: pick, select a stretch, pick a clip; nothing moves
      if (lane >= E.tracks.length) return;
      const i = lane === 0 ? -1 : E.blocks.findIndex((b) => b.tr === lane && t >= b.pos && t <= b.pos + b.len);
      g.selBlock = i; g.activeTr = lane; g.sel = null;
      g.drag = { kind: "sel", t0: snap(Math.max(0, Math.min(T(), t))), moved: false };
      paint(node); return;
    }
    if (lane === 0) {
      const top = RH;
      for (const j of joins(E)) {
        const jx = X(j.t), h = j.xf / FPS / 2;
        if (j.xf && (Math.abs(x - X(j.t - h)) < 8 || Math.abs(x - X(j.t + h)) < 8)) { g.drag = { kind: "xf", i: j.i, jt: j.t, undo: false }; return; }
        if (Math.abs(x - jx) < 11 && y < top + 24) { edit((F) => { const s = F.segs[j.i]; if (s.xf) delete s.xf; else s.xf = F.xfDefault; }); return; }
      }
      g.selBlock = -1; if (g.activeTr > 0) g.activeTr = -1;         // selecting on Main works on Main
      g.drag = { kind: "sel", t0: snap(Math.max(0, Math.min(T(), t))), moved: false };
      paint(node); return;
    }
    const i = lane < E.tracks.length ? E.blocks.findIndex((b) => (b.tr || 1) === lane && t >= b.pos && t <= b.pos + b.len) : -1;
    const hasClips = lane >= 1 && lane < E.tracks.length && E.blocks.some((b) => b.tr === lane);
    if (hasClips && (i < 0 || e.shiftKey)) {                       // drag a stretch on this track (Shift to start on a clip): the tools then work on this track
      g.selBlock = -1; g.activeTr = lane;
      g.drag = { kind: "sel", t0: snap(Math.max(0, Math.min(T(), t))), moved: false };
      paint(node); return;
    }
    g.selBlock = i; g.sel = null;
    if (i >= 0) {
      const b = E.blocks[i], x0 = X(b.pos), x1 = X(b.pos + b.len), ly = y - RH - lane * LH;
      const kind = ly < 24 && x - x0 < 16 ? "fin" : ly < 24 && x1 - x < 16 ? "fout" : x - x0 < 8 ? "trimL" : x1 - x < 8 ? "trimR" : e.altKey ? "copy" : (e.ctrlKey || e.metaKey) ? "slip" : "move";
      g.drag = { kind, i, t0: t, b0: { ...b }, undo: false };
    } else if (lane >= 1 && lane < E.tracks.length && !E.blocks.some((b) => b.tr === lane)) { openTrackPick(lane); return; }   // empty track: load onto it
    else if (lane === E.tracks.length) { openTrackPick(lane); return; }                         // the lane under the last track: load audio onto a new track
    else g.ph = Math.max(0, Math.min(T(), snap(t)));
    paint(node);
  });
  const delTrack = (lane) => {                       // remove an extra track and everything on it (Undo brings it back)
    if (!(lane > 0 && lane < g.E.tracks.length)) return;
    if (g.E.tracks[lane].parent != null || g.E.tracks[lane].folder) { say("Parts stay with their separated track: mute a part to leave it out, or press Undo separation to go back to one track."); return; }
    const name = g.E.tracks[lane].name, n = g.E.blocks.filter((b) => b.tr === lane).length;
    edit((F) => { F.blocks = F.blocks.filter((b) => b.tr !== lane); for (const b of F.blocks) if (b.tr > lane) b.tr--; F.tracks.splice(lane, 1); });
    g.selBlock = -1; g.activeTr = -1; say(`Removed ${name}` + (n ? ` and its ${n} clip${n > 1 ? "s" : ""}` : "") + ". Undo brings it back.");
  };
  g.delTrack = delTrack;
  const renameTrack = (lane) => {
    const t = g.E.tracks[lane]; const nm = prompt("Track name:", t.name || ""); if (nm == null) return;
    const v = nm.trim().slice(0, 24); if (!v || v === t.name) return;
    if (g.tab !== "lat" && g.LE) {                 // the latent's copy of this track gets the same name (renaming changes no sound)
      g.E.tracks[lane].name = v; if (g.LE.tracks[lane] && !g.LE.tracks[lane].parent) g.LE.tracks[lane].name = v; g.dirty = true; paint(node); return;
    }
    g.E.tracks[lane].name = v; g.dirty = true; paint(node);
  };
  const undoHit = (x, y, lane) => { const t = g.E.tracks[lane], top = RH + lane * LH, y0 = top + (t.kids ? 4 : 28), x0 = ec.width - 220; return x >= x0 && x <= x0 + 205 && y >= y0 && y <= y0 + 30; };
  const unSeparate = (i) => {
    const nm = g.E.tracks[i].name;
    edit((E) => { const t = E.tracks[i]; if (t.kids) delete t.kids; else trackRemove(E, kidsOf(E, i)); delete t.folder; delete t.open; delete t.sep; });
    g.activeTr = i; g.selBlock = -1; say(`${nm} is back to one track.`);
  };
  const HELP = eHelp.textContent;
  const toView = (v) => {
    if (v === g.tab || !g.src) return;
    stop(node);
    if (v === "lat") { if (!g.LE) return; g.EA = g.E; g.E = g.LE; g.LE = null; }
    else { g.LE = g.E; g.E = g.EA; g.EA = null; }
    g.tab = v; g.sel = null; g.selBlock = -1; g.activeTr = -1; rerender(); g.syncLat();
  };
  g.toView = toView;
  g.syncLat = () => {
    const lat = g.tab === "lat", split = lat || !!g.LE;
    tBoth.style.display = bSepLat.style.display = split ? "none" : "";
    tAud.style.display = tLat.style.display = bRemLat.style.display = split ? "" : "none";
    tAud.classList.toggle("on", !lat); tLat.classList.toggle("on", lat);
    latNote.style.display = eMuteClip.style.display = lat ? "" : "none";
    for (const b of AUD_ONLY) b.style.display = lat ? "none" : "";
    bSide.style.display = lat ? "none" : "";
    if (lat && g.sideOpen) openSide(false);
    eHelp.textContent = lat ? "Latent output: tracks are locked in place · click a track's name to pick it (again to rename) · drag on a track to select a stretch, then Silence · click a clip, then Mute clip (M) · Separate audio tracks splits the picked track" : HELP;
    fit(node);
  };
  tAud.onclick = () => toView("aud"); tLat.onclick = () => toView("lat");
  bSepLat.onclick = () => {
    if (!g.src) return;
    g.LE = clone(g.E); UNDO.delete(node.id + ":lat"); toView("lat");
    say("The latent output has its own copy now. Take out what the model shouldn't sample on; the audio output stays as it is.");
  };
  bRemLat.onclick = () => {
    if (!confirm("Remove the latent separation? The latent output's edits will be deleted, and audio and latent use one edit again.")) return;
    if (g.tab === "lat") { g.tab = "aud"; g.E = g.EA; g.EA = null; }
    g.LE = null; UNDO.delete(node.id + ":lat"); g.sel = null; g.selBlock = -1; rerender(); g.syncLat(); say("Latent separation removed.");
  };
  eMuteClip.onclick = () => {
    if (g.tab !== "lat") return;
    const i = g.selBlock;
    if (i < 0) { say("Click a clip first. On Main, drag a stretch and press Silence."); return; }
    const was = !!g.E.blocks[i].mute;
    edit((E) => { const b = E.blocks[i]; if (b.mute) delete b.mute; else b.mute = true; });
    g.selBlock = i; say(was ? "Clip back in the latent output." : "Clip muted in the latent output. The audio output still has it."); paint(node);
  };
  const mainSpans = (E) => { const out = []; let p = 0; for (const sg of E.segs) { const l = segLen(sg); if (sg.sil == null && l > 1e-6) out.push({ pos: p, len: l }); p += l; } return out; };
  const LABEL = Object.fromEntries(PARTS.map(([k, l]) => [k, l]));
  sepGo.onclick = async () => {
    if (g.separating) return;
    const i = g.activeTr >= 0 && g.activeTr < g.E.tracks.length ? g.activeTr : g.selBlock >= 0 ? g.E.blocks[g.selBlock].tr : -1;
    if (i < 0) { say("Click the name of the track to separate first (Main counts too)."); return; }
    const t = g.E.tracks[i];
    if (t.folder) { say(`${t.name} is already separated. Undo separation first to do it again.`); return; }
    if (t.parent != null) { say(`${t.name} is already a part of a separated track.`); return; }
    if (i > 0 && !g.E.blocks.some((b) => b.tr === i)) { say(`${t.name} is empty.`); return; }
    const parts = PARTS.filter(([k]) => partBox[k]._c.checked && partBox[k].style.display !== "none").map(([k]) => k);
    if (!parts.length) { say("Tick at least one part to make."); return; }
    if (g.tab !== "lat" && g.LE && !guardAud()) return;         // the audio output changes: the latent's own edit goes
    const tab = g.tab, model = sepModel.value;
    const rels = i === 0 ? [g.srcRel] : [...new Set(g.E.blocks.filter((b) => b.tr === i).map((b) => b.rel))];
    g.separating = true; sepGo.disabled = true; sepGo.textContent = "Separating…";
    try {
      const stems = {};
      for (let n = 0; n < rels.length; n++) {
        const of = rels.length > 1 ? ` (file ${n + 1} of ${rels.length})` : "";
        say(`Separating ${t.name}${of} with ${model}… (the first time, Demucs downloads the model)`);
        let r = await post("/separate", { rel: rels[n], model, parts });
        if (!r.ok) throw new Error(r.error || "couldn't start");
        for (;;) {
          await new Promise((ok) => setTimeout(ok, 800));
          const st = await (await api.fetchApi(ROUTE + "/separate_status")).json();
          if (st.running) { say(`Separating ${t.name}${of}: ${st.label || "working"}… ${Math.round(st.seconds || 0)}s`); continue; }
          if (st.error) throw new Error(st.error);
          r = st.result; break;
        }
        const got = r?.parts || {};
        for (const k of Object.keys(got)) if (!g.blockBufs.has(got[k])) g.blockBufs.set(got[k], await decodeRel(got[k]));
        stems[rels[n]] = got;
      }
      const keys = PARTS.map(([k]) => k).filter((k) => rels.some((r) => stems[r]?.[k]));
      if (!keys.length) throw new Error("no parts came back");
      if (g.tab !== tab) { say("Separated, but you switched tabs, so nothing was added. Press Separate again (it's quick now)."); return; }
      edit((E) => {
        const T0 = E.tracks[i]; T0.folder = true; T0.open = true; T0.sep = { model, parts: keys, src: true, stems };
        trackInsert(E, i + 1, keys.map((k) => ({ name: LABEL[k], parent: i, keep: true, part: k })));
        followParts(E, g.srcRel, g.src.duration);
      });
      g.activeTr = i;
      say(`${t.name} separated into ${keys.map((k) => LABEL[k]).join(", ")}. ` + (tab === "lat" ? "Mute the parts the model shouldn't sample on." :
          "Each part is its own track now: cut, move, silence, turn down or voice-change it."));
    } catch (e) { say("Couldn't separate: " + e.message); }
    finally { g.separating = false; sepGo.disabled = false; sepGo.textContent = "Separate"; paint(node); }
  };
  const TIPS = { fold: "Open or close: show or hide the parts this track was separated into.", name: "Click to pick this track: Record, dropped files, the voice changer, Silence and Separate use it. Click its name again to rename it.", M: "Mute: silence this track (it isn't heard or split)", S: "Solo: hear only this track (and any other soloed ones)",
                 add: "Add a new empty track. Then click it to load audio, or drop a file on it.", rec: "Record from the microphone onto a new track, at the playhead. Click again to stop.", del: "Remove this track and everything on it (Undo brings it back)" };
  function headerHit(x, y) {
    const lane = laneAt(y), ly = y - RH - lane * LH, E = g.E;
    if (x >= HW || lane < 0) return null;
    if (lane === E.tracks.length) return x > 6 && x < HW - 6 ? (ly > 8 && ly < 40 ? "add" : ly > 46 && ly < 78 ? "rec" : null) : null;
    if (lane > E.tracks.length) return null;
    const ind = E.tracks[lane]?.parent != null ? IND : 0;
    if (E.tracks[lane]?.folder && ly < 40 && x < 30) return "fold";
    if (ly > 44 && ly < 76 && x > 8 + ind && x < 44 + ind) return "M";
    if (ly > 44 && ly < 76 && x > 50 + ind && x < 86 + ind) return "S";
    if (g.tab === "lat" || E.tracks[lane]?.parent != null || E.tracks[lane]?.folder) { if (ly < 40) return "name"; return null; }
    if (lane > 0 && ly > 6 && ly < 34 && x > HW - 30) return "del";
    if (ly < 40) return "name";
    return null;
  }
  // the mouse pointer shows what a click would do: [ and ] trim an edge, + copies (Alt), the arrows-in-a-box slips (Ctrl), a hand moves
  const svgCur = (body, hx, hy, fb) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32' fill='none' stroke-linecap='round' stroke-linejoin='round'><g stroke='#000' stroke-width='5'>${body}</g><g stroke='#fff' stroke-width='2.2'>${body}</g></svg>`)}") ${hx} ${hy}, ${fb}`;
  const CUR = {
    trimL: svgCur("<path d='M14 5H8V27H14'/><path d='M14 16H27M22 11l5 5-5 5'/>", 8, 16, "w-resize"),
    trimR: svgCur("<path d='M18 5H24V27H18'/><path d='M18 16H5M10 11l-5 5 5 5'/>", 24, 16, "e-resize"),
    slip: svgCur("<path d='M5 6V26M27 6V26'/><path d='M9 16H23M13 12l-4 4 4 4M19 12l4 4-4 4'/>", 16, 16, "ew-resize"),
    fin: svgCur("<path d='M5 26L24 7V26Z'/>", 5, 8, "nesw-resize"),
    fout: svgCur("<path d='M27 26L8 7V26Z'/>", 27, 8, "nwse-resize"),
  };
  const hoverCursor = (e) => {
    const [x, y] = exy(e); if (headerHit(x, y)) return "pointer";
    if (x < HW || !g.src) return "";
    const lane = laneAt(y), t = TT(x), E = g.E;
    if (lane < 1 || lane >= E.tracks.length) return "";
    const b = E.blocks.find((k) => (k.tr || 1) === lane && t >= k.pos && t <= k.pos + k.len);
    if (!b) return E.blocks.some((k) => (k.tr || 1) === lane) ? "" : "pointer";      // empty part of a track with clips: drag to select; an empty track: click to load
    if (e.shiftKey) return "";                                                        // Shift+drag on a clip selects a stretch
    const x0 = X(b.pos), x1 = X(b.pos + b.len), ly = y - RH - lane * LH;
    return ly < 24 && x - x0 < 16 ? CUR.fin : ly < 24 && x1 - x < 16 ? CUR.fout : x - x0 < 8 ? CUR.trimL : x1 - x < 8 ? CUR.trimR : e.altKey ? "copy" : (e.ctrlKey || e.metaKey) ? CUR.slip : "grab";
  };
  const keyCursor = (e) => {                       // pressing or letting go of Alt / Ctrl while the mouse rests on a clip
    if (!["Alt", "Control", "Meta", "Shift"].includes(e.key) || g.view !== "edit" || !ec.isConnected || !g.hov || g.drag || !ec.matches(":hover")) return;
    if (e.key === "Alt") e.preventDefault();       // so Alt doesn't jump to the browser's menu
    ec.style.cursor = hoverCursor({ clientX: g.hov.clientX, clientY: g.hov.clientY, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey });
  };
  window.addEventListener("keydown", keyCursor, true); window.addEventListener("keyup", keyCursor, true);
  g.offs.push(() => { window.removeEventListener("keydown", keyCursor, true); window.removeEventListener("keyup", keyCursor, true); });
  ec.addEventListener("pointermove", (e) => {
    g.hov = { clientX: e.clientX, clientY: e.clientY };
    if (!g.drag) { const [x, y] = exy(e), h = headerHit(x, y); ec.title = h ? TIPS[h] : ""; ec.style.cursor = hoverCursor(e); }
    const d = g.drag; if (!d) return;
    const [x, y] = exy(e), t = TT(x);
    if (d.kind === "scrub") { scrub(e.shiftKey ? snapEd(t) : t); return; }
    if (d.kind === "sel") {
      const t1 = snap(Math.max(0, Math.min(T(), t)));
      if (Math.abs(t1 - d.t0) > 1e-6) { d.moved = true; g.sel = [Math.min(d.t0, t1), Math.max(d.t0, t1)]; }
    } else if (d.kind === "xf") {
      if (!d.undo) { pushUndo(); d.undo = true; }
      g.E.segs[d.i].xf = Math.max(1, Math.min(96, Math.round(Math.abs(t - d.jt) * 2 * FPS)));
    } else {
      if (!d.undo) { pushUndo(); d.undo = true; }
      if (d.kind === "copy") { g.E.blocks.push({ ...d.b0 }); d.i = g.E.blocks.length - 1; g.selBlock = d.i; d.kind = "move"; }   // Alt+drag: the original stays, a copy goes where you let go
      const b = g.E.blocks[d.i], o = d.b0, dt = snap(t - d.t0), dur = o.dur ?? g.blockBufs.get(o.rel)?.duration ?? o.len;
      if (d.kind === "move") { b.pos = Math.max(0, snap(o.pos + dt)); const ln = laneAt(y); if (ln >= 1 && ln < g.E.tracks.length) b.tr = ln; }
      else if (d.kind === "slip") b.off = Math.max(0, Math.min(dur - o.len, o.off - (t - d.t0)));
      else if (d.kind === "trimL") { const k = Math.max(-o.off, -o.pos, Math.min(o.len - 2 / FPS, dt)); b.pos = o.pos + k; b.off = o.off + k; b.len = o.len - k; }
      else if (d.kind === "trimR") b.len = Math.max(2 / FPS, Math.min(dur - o.off, snap(o.len + dt)));
      else if (d.kind === "fin") b.fin = Math.max(0, Math.min(b.len / 2, t - b.pos));
      else if (d.kind === "fout") b.fout = Math.max(0, Math.min(b.len / 2, b.pos + b.len - t));
    }
    paint(node);
  });
  ec.addEventListener("pointerup", () => {
    const d = g.drag; g.drag = null; if (!d) return;
    if (d.kind === "scrub") { if (g.grain) { try { g.grain.stop(); } catch { } g.grain = null; } return; }
    if (d.kind === "sel") { if (!d.moved) { g.sel = null; g.ph = d.t0; } paint(node); }
    else if (d.undo) { stop(node); pruneTracks(g.E); rerender(); }
  });
  ec.addEventListener("wheel", (e) => {
    e.preventDefault();
    const [x] = exy(e);
    if (e.shiftKey) { const w = g.v1 - g.v0, dd = (e.deltaY || e.deltaX) / 600 * w; g.v0 = Math.max(0, Math.min(T() - w, g.v0 + dd)); g.v1 = g.v0 + w; paint(node); }
    else zoom(e.deltaY > 0 ? 1.25 : 0.8, TT(Math.max(HW, x)));
  }, { passive: false });
  let ovd = false;
  const ovGo = (e) => { const r = eov.getBoundingClientRect(), c = (e.clientX - r.left) / r.width * T(), w = g.v1 - g.v0; g.v0 = Math.max(0, Math.min(T() - w, c - w / 2)); g.v1 = g.v0 + w; paint(node); };
  eov.addEventListener("pointerdown", (e) => { eov.setPointerCapture(e.pointerId); ovd = true; ovGo(e); });
  eov.addEventListener("pointermove", (e) => { if (ovd) ovGo(e); });
  eov.addEventListener("pointerup", () => { ovd = false; });
  bEdit.onclick = async () => { if (!g.src) { say("Load or record audio first."); return; }
    if (missingBufs().length) { say("Loading the clips…"); await loadBufs(); say(""); }
    g.v0 = 0; g.v1 = T(); g.sel = null; setView(node, "edit"); g.syncLat(); rerender(); edView.focus(); };
  // --- saved edit sessions: Save edit / Load edit
  const post = async (route, body) => (await api.fetchApi(ROUTE + route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
  const stem = (rel) => base(rel).replace(/\.[^.]+$/, "");
  const sessData = (auto) => {
    const E = g.tab === "lat" ? g.EA : g.E, Lt = g.tab === "lat" ? g.E : g.LE, st = settings(node), v = { ...vcState(node) }; delete v.source; delete v.converted; v.use = "original";
    const packB = (bs) => bs.map(({ rel: r, pos, off, len, fin, fout, dur, tr, gain, mute }) => ({ rel: r, pos, off, len, fin, fout, dur, tr, ...(gain ? { gain } : {}), ...(mute ? { mute } : {}) }));
    return { audio_file: baseRel(node), auto: !!auto, settings: { clip_seconds: st.clip_seconds, overlap_frames: st.overlap_frames, split_name: st.split_name }, vc: v,
      edit: { dur: g.src.duration, segs: clone(E.segs), tracks: clone(E.tracks), unlocks: clone(E.unlocks), xfDefault: E.xfDefault,
              blocks: packB(E.blocks),
              latent: Lt ? { segs: clone(Lt.segs), tracks: clone(Lt.tracks), unlocks: clone(Lt.unlocks), xfDefault: Lt.xfDefault, blocks: packB(Lt.blocks) } : null } };
  };
  const closeSess = () => { sess.style.display = "none"; sess.innerHTML = ""; fit(node); };
  const openSess = (host, after) => { sess.innerHTML = ""; after.after(sess); sess.style.display = "flex"; };
  const saveSess = (after) => {
    if (!g.src || !baseRel(node)) { say("Load or record audio first. Then there's an edit to save."); return; }
    openSess(null, after);
    const row = el("div", "gas-row"), name = el("input"), ok = btn("Save", "Save under this name.", "pk"), no = btn("Cancel", "Close without saving."), note = el("div", "hint", "Saved edits keep pointing at the audio files in your input folder, so leave those where they are.");
    name.type = "text"; name.placeholder = "Name this edit"; name.value = g.sessName || stem(baseRel(node)); row.append(name, ok, no); sess.append(row, note); fit(node);
    name.focus(); name.select();
    const go = async (overwrite) => {
      const nm = name.value.trim(); if (!nm) { note.textContent = "Give it a name first."; return; }
      ok.disabled = true;
      try {
        const r = await post("/session_save", { name: nm, data: sessData(false), overwrite: !!overwrite });
        if (r.ok) { g.sessName = r.name; closeSess(); say(`Saved the edit as "${r.name}". Load edit brings it back.`); }
        else if (r.exists) { note.textContent = r.error + " Press Overwrite to replace it, or change the name."; ok.textContent = "Overwrite"; ok.onclick = () => go(true); name.oninput = () => { ok.textContent = "Save"; ok.onclick = () => go(false); }; }
        else note.textContent = r.error || "Couldn't save.";
      } catch (e) { note.textContent = "Couldn't save: " + e.message; }
      ok.disabled = false;
    };
    ok.onclick = () => go(false); no.onclick = closeSess;
    name.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") ok.onclick(); else if (e.key === "Escape") closeSess(); });
  };
  const applySession = async (r) => {
    const d = r.data || {}, e = d.edit || {}, rel = d.audio_file, missing = r.missing || [];
    if (!rel || missing.includes(rel)) { say(`Can't load "${r.name}": its main audio file (${base(rel)}) isn't in the input folder any more.`); return false; }
    stop(node); openSide(false);
    const st = stacks();
    if (rel === baseRel(node) && g.src) pushUndo(); else { st.u = []; st.r = []; }       // same file: Undo brings the old edit back
    const set = (n, v) => { const w = W(node, n); if (w && v != null) w.value = v; };
    set("audio_file", rel);
    if (d.settings) { set("clip_seconds", d.settings.clip_seconds); set("overlap_frames", d.settings.overlap_frames); set("split_name", d.settings.split_name); }
    if (d.vc) setVc(node, { ...d.vc, use: "original" });
    setEditState(node, { v: 2, base: rel, dur: e.dur, segs: e.segs || [], tracks: e.tracks || [], blocks: (e.blocks || []).filter((b) => !missing.includes(b.rel)), unlocks: e.unlocks || [], xfDefault: e.xfDefault || 12, rendered: "", ...(e.latent ? { latent: { ...e.latent, rendered: "" } } : {}) });
    g.pending = null; g.sel = null; g.selBlock = -1; g.activeTr = -1; g.split = false; bAuto.style.display = "none";
    say(`Loading "${r.name}"…`);
    await reload(node, true);
    if (!g.src) return false;
    const lost = (e.segs || []).length && Math.abs((e.dur || 0) - g.src.duration) >= 0.5;    // the file isn't the same length as when the edit was saved
    await commitEdit(node);
    g.sessName = d.auto ? g.sessName : r.name; g.v0 = 0; g.v1 = T(); g.ph = 0;
    const gone = missing.filter((f) => f !== rel);
    say(lost ? `Loaded ${base(rel)}, but it's a different length than when "${r.name}" was saved, so the edits couldn't be put back.`
      : `Loaded "${r.name}".` + (gone.length ? ` Missing from the input folder, so left out: ${gone.map(base).join(", ")}.` : ""));
    paintFiles(node); paint(node);
    return true;
  };
  const loadSess = async (after) => {
    openSess(null, after);
    const row = el("div", "gas-row"), q = el("input"), no = btn("Cancel", "Close."), ls = el("div", "ls");
    q.type = "text"; q.placeholder = "Search saved edits…"; row.append(q, no); sess.append(row, ls); no.onclick = closeSess; fit(node);
    let all = [];
    const when = (t) => { const x = new Date(t * 1000); return x.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + x.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };
    const render = () => {
      const words = q.value.toLowerCase().split(/\s+/).filter(Boolean); ls.innerHTML = "";
      const hit = all.filter((x) => words.every((w) => (x.name + " " + x.file).toLowerCase().includes(w)));
      if (!hit.length) { ls.append(el("div", "hint", all.length ? "No saved edit matches." : "No saved edits yet. Use Save edit to make one.")); fit(node); return; }
      for (const x of hit) {
        const it = el("div", "it"); it.title = `${x.name}\n${x.file} · ${x.tracks} track${x.tracks === 1 ? "" : "s"}, ${x.clips} clip${x.clips === 1 ? "" : "s"}`;
        it.append(el("span", "n", x.name), ...(x.auto ? [el("span", "au", "autosave")] : []), el("span", "d", x.file), el("span", "d", when(x.mtime)));
        it.onclick = async () => { closeSess(); try { const r = await post("/session_load", { name: x.name }); if (!r.ok) say(r.error); else await applySession(r); } catch (e) { say("Couldn't load: " + e.message); } };
        ls.append(it);
      }
      fit(node);
    };
    q.oninput = render; q.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") closeSess(); else if (e.key === "Enter") ls.querySelector(".it")?.click(); });
    try { const r = await (await api.fetchApi(ROUTE + "/sessions")).json(); all = r.ok ? r.sessions : []; if (!r.ok) say(r.error); } catch (e) { say("Couldn't list saved edits: " + e.message); }
    render(); q.focus();
  };
  bSessSave.onclick = () => saveSess(sessRow); eSessSave.onclick = () => saveSess(ehd); bSessLoad.onclick = () => loadSess(sessRow);
  // autosave: every Done keeps a copy named after the file; loading that file again later offers to bring it back
  const autoName = (rel) => "autosave - " + stem(rel);
  g.autoSave = async () => { try { if (g.src && baseRel(node) && !trivial(g.E, g.src.duration)) await post("/session_save", { name: autoName(baseRel(node)), data: sessData(true), overwrite: true }); } catch { } };
  g.autoCheck = async (rel) => {
    bAuto.style.display = "none";
    try {
      const r = await post("/session_load", { name: autoName(rel) });
      if (!r.ok || r.data?.audio_file !== rel || (r.missing || []).includes(rel) || baseRel(node) !== rel) return;
      bAuto.style.display = ""; bAuto.onclick = () => applySession(r); fit(node);
    } catch { }
  };
  bDone.onclick = async () => { stop(node); bDone.disabled = true; await commitEdit(node); if (g.tab === "lat") toView("aud"); g.autoSave(); bDone.disabled = false; g.split = false; openSide(false); closeSess(); setView(node, "main");
    g.blockBufs.clear(); g.mainBuf = null; g.capsFor = null; };     // the main screen only needs the finished mix: the clips load again when Edit is opened

  // --- voice changer sidebar
  const openSide = (on) => {
    if (on === g.sideOpen) return;
    g.sideOpen = on; side.style.display = on ? "flex" : "none"; bSide.classList.toggle("on", on);
    node.setSize([Math.max(minW(node), node.size[0] + (on ? SIDE_W : -SIDE_W)), node.size[1]]);
    if (on) { g.refreshFiles(); api.fetchApi(ROUTE + "/vc_available").then((r) => r.json()).then((r) => { if (!r.ok) cvSt.textContent = "The voice changer can't run: " + (r.error || "a library is missing") + ". Restart ComfyUI after installing this node's requirements."; }).catch(() => { }); }
    paint(node); fit(node);
  };
  bSide.onclick = () => openSide(!g.sideOpen); sX.onclick = () => openSide(false);
  adv.onclick = () => { g.adv = !g.adv; advBox.style.display = g.adv ? "flex" : "none"; adv.textContent = (g.adv ? "▾" : "▸") + " Advanced"; fit(node); };
  pNew.onclick = () => { g.vcPut = "new"; paint(node); }; pRep.onclick = () => { g.vcPut = "replace"; paint(node); };
  // while a conversion runs, Convert is a Stop button
  const convIdle = () => { g.converting = false; bConv.disabled = false; bConv.textContent = "Convert"; bConv.classList.remove("stop"); bConv.title = "Run the ChatterBox voice changer."; bar.classList.remove("busy"); };
  const convBusy = () => { g.converting = true; bConv.disabled = false; bConv.textContent = "■ Stop"; bConv.classList.add("stop"); bConv.title = "Stop the conversion. Nothing is changed."; bar.classList.add("busy"); };
  const waitConv = async () => {                   // ask how it's going until it's done, stopped or failed
    let misses = 0;
    for (;;) {
      await new Promise((r) => setTimeout(r, 700));
      let r;
      try { r = await (await api.fetchApi(ROUTE + "/convert_status")).json(); misses = 0; } catch { if (++misses > 40) return { ok: false, error: "Lost touch with ComfyUI." }; continue; }
      if (r.running) { cvSt.textContent = (r.stopping || g.convStop ? "stopping… " : "converting… ") + mmss(r.seconds); continue; }
      return r;
    }
  };
  // Unconvert: a clip made by "Replace" goes back to what was there before it
  const unconvert = (i) => {
    const b0 = g.E.blocks[i]; if (!b0?.unconv) return;
    let ok = true;
    edit((F) => {
      const b = F.blocks[i], u = b.unconv;
      if (u.rel) { Object.assign(b, { rel: u.rel, off: u.off, len: u.len, dur: u.dur, fin: u.fin, fout: u.fout }); delete b.unconv; return; }
      if (u.pieces) { const d = b.pos - u.pos0; F.blocks.splice(i, 1); for (const k of u.pieces) F.blocks.push({ ...k, pos: k.pos + d, tr: b.tr }); return; }
      if (u.main) {                                     // the stretch of Main that became silence gets its sound back
        let p = 0, at = -1;
        for (let j = 0; j < F.segs.length; j++) { const sg = F.segs[j]; if (sg.sil != null && Math.abs(p - u.main.at) < 1e-3 && Math.abs(sg.sil - u.main.len) < 1e-3) { at = j; break; } p += segLen(sg); }
        if (at < 0) { ok = false; return; }
        F.segs.splice(at, 1, ...clone(u.main.segs));
        const tr = b.tr; F.blocks.splice(i, 1);
        if (tr > 0 && !F.blocks.some((k) => k.tr === tr) && !F.tracks[tr].folder && F.tracks[tr].parent == null) {      // the voice's own track goes too, if it's empty now
          F.blocks = F.blocks; for (const k of F.blocks) if (k.tr > tr) k.tr--; for (const t of F.tracks) if (t.parent != null && t.parent > tr) t.parent--; F.tracks.splice(tr, 1);
        }
      }
    });
    if (!ok) { const s = stacks(); s.u.pop(); say("Main has changed in that stretch since, so it can't be put back by itself. Use Undo instead."); return; }
    g.selBlock = -1; say("Unconverted: the original sound is back."); paint(node);
  };
  g.unconvert = unconvert;
  bConv.onclick = async () => {
    if (g.converting) {                            // Stop
      if (g.convStop) return;
      g.convStop = true; bConv.disabled = true; bConv.textContent = "Stopping…"; cvSt.textContent = "stopping…";
      try { await api.fetchApi(ROUTE + "/convert_stop", { method: "POST" }); } catch { }
      return;
    }
    const v = vcState(node), E = g.E;
    if (!g.src) return;
    if (!v.target) { cvSt.textContent = "Pick, load or record a target voice first."; return; }
    // what gets converted: a highlighted stretch (on the track you're working in, or the picked clip's track) comes first,
    // then the picked clip, then the whole track you're working in (its name is highlighted), else Main
    const hasSel = g.sel && g.sel[1] - g.sel[0] > 1e-6;
    const pick = g.selBlock >= 0 ? E.blocks[g.selBlock] : null;
    const sb = hasSel ? null : pick, bb = sb && g.blockBufs.get(sb.rel);
    if (sb && !bb) { cvSt.textContent = "That clip's file is missing."; return; }
    const want = g.activeTr > 0 ? g.activeTr : hasSel && pick ? pick.tr || 1 : 0;
    const trk = !sb && want > 0 && want < E.tracks.length && E.blocks.some((k) => (k.tr || 1) === want) ? want : 0;
    const mine = trk ? E.blocks.filter((k) => (k.tr || 1) === trk) : [];
    const range = sb ? null : hasSel ? [g.sel[0], g.sel[1]] : trk ? [Math.max(0, Math.min(...mine.map((k) => k.pos))), Math.min(T(), Math.max(...mine.map((k) => k.pos + k.len)))] : [0, T()];
    const whole = !sb && !hasSel;
    let piece;
    if (sb) piece = sliceBuf(bb, sb.off, sb.off + sb.len);
    // a part needs its separated track unmuted to be heard
    else if (trk) { const E2 = clone(E), par = E.tracks[trk].parent; E2.tracks.forEach((t, i) => { t.mute = i !== trk && i !== par; delete t.solo; }); piece = sliceBuf(renderEdit(E2, g.src, g.blockBufs), range[0], range[1]); }   // that track by itself
    else if (!g.mainBuf) { cvSt.textContent = "Main is separated: pick one of its parts (click its name) to convert."; return; }
    else piece = sliceBuf(g.mainBuf, range[0], range[1]);
    if (!piece || piece.duration < 0.05) { cvSt.textContent = "There's no sound there to convert."; return; }
    const pos = sb ? sb.pos : range[0], from = sb ? E.tracks[sb.tr || 1].name : trk ? E.tracks[trk].name : "Main";
    stop(node); g.convStop = false; convBusy(); cvSt.textContent = "converting…";
    try {
      const rel = await upload(toWav(piece), `vc_${Date.now().toString(36)}.wav`, "geiru_audio/vc_src");
      let r = g.convStop ? { ok: true, stopped: true } : await (await api.fetchApi(ROUTE + "/convert", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vc: { ...v, source: rel } }) })).json();
      if (r.ok && r.started) { if (g.convStop) { try { await api.fetchApi(ROUTE + "/convert_stop", { method: "POST" }); } catch { } } r = await waitConv(); }
      if (r.stopped) { cvSt.textContent = "stopped · nothing was changed"; }
      else if (r.error || !r.converted) { cvSt.textContent = r.error || "Convert failed."; }
      else {
        const cb = await decodeRel(r.converted); g.blockBufs.set(r.converted, cb);
        const len = Math.min(cb.duration, piece.duration), rep = g.vcPut === "replace";
        edit((F) => {
          if (rep && sb) Object.assign(sb, { unconv: sb.unconv || { rel: sb.rel, off: sb.off, len: sb.len, dur: sb.dur, fin: sb.fin || 0, fout: sb.fout || 0 }, rel: r.converted, off: 0, len, dur: cb.duration, fin: Math.min(sb.fin || 0, len / 2), fout: Math.min(sb.fout || 0, len / 2) });
          else if (rep && trk) {                             // replace on that same track: its old sound in the stretch goes, the new voice takes its place
            const was = F.blocks.filter((k) => k.tr === trk && k.pos < range[1] && k.pos + k.len > range[0]).map((k) => {   // what Unconvert puts back
              const a = Math.max(k.pos, range[0]), e = Math.min(k.pos + k.len, range[1]);
              return { ...clone(k), pos: a, off: k.off + (a - k.pos), len: e - a, fin: a > k.pos ? 0 : k.fin || 0, fout: e < k.pos + k.len ? 0 : k.fout || 0 };
            });
            opSilenceTrack(F, trk, range[0], range[1]);
            F.blocks.push({ rel: r.converted, pos, off: 0, len, fin: 0, fout: 0, dur: cb.duration, tr: trk, unconv: { pos0: pos, pieces: was } });
          } else if (trk) {                                  // new track: the track it came from is muted (only when all of it was converted)
            F.tracks.push({ name: trackName(from.slice(0, 9) + " VC") });
            F.blocks.push({ rel: r.converted, pos, off: 0, len, fin: 0, fout: 0, dur: cb.duration, tr: F.tracks.length - 1 });
            if (whole) F.tracks[trk].mute = true;
          } else {
            F.tracks.push({ name: trackName(from.slice(0, 9) + " VC") });
            F.blocks.push({ rel: r.converted, pos, off: 0, len, fin: 0, fout: 0, dur: cb.duration, tr: F.tracks.length - 1 });
            if (sb) F.tracks[sb.tr || 1].mute = true;
            else if (rep) {                                    // Main: remember the pieces that become silence, for Unconvert
              const F2 = clone(F), i0 = splitAt(F2, range[0]), i1 = splitAt(F2, range[1]);
              F.blocks[F.blocks.length - 1].unconv = { main: { at: range[0], len: range[1] - range[0], segs: F2.segs.slice(i0, i1) } };
              opSilence(F, range[0], range[1]);
            }
            else if (whole) F.tracks[0].mute = true;
          }
        });
        cvSt.textContent = rep ? `converted · replaced on ${from}` : sb || whole ? `converted · on a new track, ${from} is muted` : "converted · on a new track. Silence or mute the original stretch to hear only the new voice.";
      }
    } catch (e) { cvSt.textContent = "Convert failed: " + e.message; }
    g.convStop = false; convIdle();
  };

  const dom = node.addDOMWidget("audio_splitter", "GEIRU_AUDIO_SPLITTER", root, { serialize: false, getMinHeight: () => contentHeight(root) ?? 400 });
  dom.computeSize = (width) => [Math.max(width, minW(node)), contentHeight(root) ?? 400];
  if (vcState(node).use !== "original") setVc(node, { use: "original" });
  g.refreshFiles();
  return g;
}

const span = (g) => Math.max(g.buf ? g.buf.duration : 0, g.clips.length ? g.clips[g.clips.length - 1].e : 0) || 1;

function contentHeight(root0) {
  const root = root0.querySelector(":scope > .gas-body") || root0, extra = root === root0 ? 0 : [...root0.children].filter((k) => k !== root && k.style.display !== "none").reduce((a, k) => a + k.offsetHeight + 6, 0);
  const kids = [...root.children].filter((k) => k.style.display !== "none");
  if (!root.isConnected || !root.offsetWidth || !kids.length) return null;
  const h = kids.reduce((a, k) => a + k.offsetHeight, 0);
  return h ? h + 6 * (kids.length - 1) + 10 + extra : null;
}
function fitIfChanged(node) {          // a redraw only re-fits the height when the contents got taller or shorter, so dragging the corner isn't fought
  const g = node._gas, h = contentHeight(g.root);
  if (h == null || h === g.fitH) return;
  g.fitH = h; fit(node);
}
function fit(node) {
  requestAnimationFrame(() => {
    const min = node.computeSize?.();
    if (!min || contentHeight(node._gas.root) == null) return;
    if (Math.abs(node.size[1] - min[1]) > 2 || node.size[0] < minW(node)) {
      node.setSize([Math.max(node.size[0], minW(node)), min[1]]);
      node.setDirtyCanvas?.(true, true);
    }
  });
}
function setView(node, v) {
  const g = node._gas; g.view = v;
  g.mainView.style.display = v === "main" ? "flex" : "none";
  g.edView.style.display = v === "edit" ? "block" : "none";
  g.tlPn.style.display = v === "edit" ? "none" : "block";
  g.trPn.style.display = v === "edit" || !g.tr ? "none" : "block"; if (v === "main") g.loadTr?.();
  paintFiles(node); paint(node); fit(node);
}

// keep the edits: the edit list goes in the workflow, the mix of the unmuted tracks is rendered here and saved as its own wav
async function commitEdit(node) {
  const g = node._gas, rel = baseRel(node);
  if (!g.src || !rel) { setEditState(node, {}); return; }
  await g.loadBufs?.();                             // the mix needs every clip's file: load any that were let go
  const E = g.tab === "lat" ? g.EA : g.E, Lt = g.tab === "lat" ? g.E : g.LE;
  const pack = (b) => { const { rel: r, pos, off, len, fin, fout, dur, tr, gain, mute, sine, unconv } = b; return { rel: r, pos, off, len, fin, fout, dur, tr, ...(gain ? { gain } : {}), ...(mute ? { mute } : {}), ...(sine ? { sine } : {}), ...(unconv ? { unconv } : {}) }; };
  const st = { v: 2, base: rel, dur: g.src.duration, segs: E.segs, tracks: E.tracks,
                        blocks: E.blocks.map(pack),
                        unlocks: E.unlocks, xfDefault: E.xfDefault, rendered: "" };
  if (Lt) {                                          // "Separate audio and latent output": the latent gets its own mix
    st.latent = { segs: Lt.segs, tracks: Lt.tracks, blocks: Lt.blocks.map(pack), unlocks: Lt.unlocks, xfDefault: Lt.xfDefault, rendered: "" };
    try {
      g.say("Saving the latent output…");
      const name = `${base(rel).replace(/\.[^.]+$/, "")}_latent_${hash(JSON.stringify([st.latent.segs, st.latent.blocks, st.latent.tracks, rel]))}.wav`;
      st.latent.rendered = await upload(toWav(renderEdit(Lt, g.src, g.blockBufs, false)), name, "geiru_audio/edited");
    } catch (e) { g.say("Couldn't save the latent output: " + e.message); return; }
  }
  if (!trivial(E, g.src.duration)) {
    try {
      g.say("Saving the edited audio…");
      const name = `${base(rel).replace(/\.[^.]+$/, "")}_${hash(JSON.stringify([st.segs, st.blocks, st.tracks, rel]))}.wav`;
      st.rendered = await upload(toWav(renderEdit(E, g.src, g.blockBufs, false)), name, "geiru_audio/edited");
      g.say(`Edits kept · ${g.buf.duration.toFixed(2)}s.`);
    } catch (e) { g.say("Couldn't save the edited audio: " + e.message); return; }
  }
  setEditState(node, st); g.dirty = false;
}

// ------------------------------------------------------------------ painting
function syncInputs(node) {
  const g = node._gas, s = settings(node);
  const set = (i, v) => { if (document.activeElement !== i) i.value = v; };
  set(g.inSec, secTxt(clipFrames(s.clip_seconds))); set(g.inOv, s.overlap_frames); set(g.inN, s.number_of_clips); set(g.inName, s.split_name);
  set(g.inVae, W(node, "audio_vae")?.value ?? "none"); set(g.eXfN, g.E.xfDefault);
  const linked = (nm) => node.inputs?.some((i) => i.name === nm && i.link != null);
  const fIn = linked("clip_frames"), oIn = linked("context_overlap");
  g.inSec.disabled = fIn; g.inSec.style.opacity = fIn ? ".55" : ""; g.inOv.disabled = oIn; g.inOv.style.opacity = oIn ? ".55" : "";
  g.inSec.title = fIn ? "Set by the clip_frames input. The wired number arrives when you press Run, so this shows the last run's value." : "";
  g.inOv.title = oIn ? "Set by the context_overlap input. The wired number arrives when you press Run, so this shows the last run's value." : "";
  const fr = clipFrames(s.clip_seconds), m3 = fr % 3 === 0;          // multiples of 3 (192, 243, 294...) show green
  g.secLabel.textContent = fr + "f" + (fIn ? " · from input" : "");
  g.secLabel.style.color = m3 ? "#5DCAA5" : "#999"; g.inSec.style.color = m3 ? "#5DCAA5" : "";
  g.secLabel.title = m3 ? fr + " frames: a multiple of 3, a good length." : "";
  g.nLabel.textContent = g.clips.length ? String(g.clips.length) : "–";
  const v = vcState(node);
  for (const [k, i] of Object.entries(g.vcInputs)) set(i, v[k]);
}
const DUR = new Map();
const fmtDur = (d) => (d == null ? "" : d >= 60 ? `${Math.floor(d / 60)}:${String(Math.floor(d % 60)).padStart(2, "0")}` : `${d.toFixed(1)}s`);
// a dropdown with a search box on top: typing filters the list to file names that contain every word typed
function makePicker(label, tip, extraLabel) {
  const wrap = el("div", "gas-dd"), btn = el("button", "gas-dd-b"), pop = el("div", "gas-dd-pop"), q = el("input"), list = el("div", "gas-dd-list"), cnt = el("div", "gas-dd-more");
  btn.title = tip; q.placeholder = "type to search… (Enter loads the top match)"; pop.style.display = "none";
  pop.append(q, cnt, list); wrap.append(btn, pop);
  if (extraLabel) { const xb = el("button", "gas-b t", extraLabel); xb.style.alignSelf = "flex-start"; pop.insertBefore(xb, cnt); xb.onclick = () => { close(); P.onExtra?.(); }; }
  const P = { el: wrap, pop, files: [], cur: "", onPick: null, onOpen: null, onExtra: null };
  let prev = null, prevBtn = null;                 // one preview at a time, plain <audio> so videos play their sound too
  const stopPrev = () => { if (prev) { prev.pause(); prev = null; } if (prevBtn) { prevBtn.textContent = "▶"; prevBtn = null; } };
  const preview = (f, b) => {
    if (prevBtn === b) return stopPrev();
    stopPrev(); prev = new Audio(viewURL(f)); prevBtn = b; b.textContent = "■";
    prev.onended = stopPrev; prev.onerror = () => { b.textContent = "✕"; prev = null; prevBtn = null; };
    prev.play().catch(() => { b.textContent = "✕"; prev = null; prevBtn = null; });
  };
  const close = () => { stopPrev(); pop.style.display = "none"; P.onToggle?.(false); };
  const render = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    const m = words.length ? P.files.filter((f) => { const n = f.toLowerCase(); return words.every((w) => n.includes(w)); }) : P.files;
    stopPrev(); list.innerHTML = "";
    for (const f of m.slice(0, 300)) {
      const it = el("div", "gas-dd-i" + (f === P.cur ? " on" : "")), nm = el("span", "n", base(f)), du = el("span", "d", fmtDur(DUR.get(f))),
            pb = el("span", "p", "▶"), lb = el("span", "l", "Load");
      it.title = f + (P.selectMode ? "\nClick to pick it (then press Load)" : "\nClick to listen · Load to use it"); pb.title = "Listen (doesn't load it)"; lb.title = "Load this file";
      it.append(nm, du, pb); if (!P.selectMode) it.append(lb); du._f = f;
      it.onclick = P.selectMode ? () => { close(); P.onSelect?.(f); } : () => preview(f, pb);   // select mode: picking only chooses it
      pb.onclick = (e) => { e.stopPropagation(); preview(f, pb); };
      lb.onclick = (e) => { e.stopPropagation(); close(); P.onPick?.(f); };
      list.append(it);
    }
    const need = m.slice(0, 300).filter((f) => !DUR.has(f));       // lengths: asked from the server for the files on show
    if (need.length) api.fetchApi(ROUTE + "/durations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ files: need }) })
      .then((r) => r.json()).then((r) => { if (!r.ok) return; for (const [k, v] of Object.entries(r.d)) DUR.set(k, v);
        for (const d of list.querySelectorAll(".gas-dd-i .d")) d.textContent = fmtDur(DUR.get(d._f)); }).catch(() => { });
    cnt.textContent = !m.length ? "no file names match" : m.length > 300 ? `showing 300 of ${m.length} — keep typing` : `${m.length} file${m.length === 1 ? "" : "s"}`;
  };
  P.open = () => { pop.style.display = "flex"; q.value = ""; render(); q.focus(); P.onOpen?.(); P.onToggle?.(true); };
  btn.onclick = () => { if (pop.style.display !== "none") return close(); P.open(); };
  q.addEventListener("input", render);
  q.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); else if (e.key === "Enter") (P.selectMode ? list.querySelector(".gas-dd-i") : list.querySelector(".gas-dd-i .l"))?.click(); });
  const outside = (e) => { if (pop.style.display !== "none" && !wrap.contains(e.target)) close(); };
  document.addEventListener("pointerdown", outside, true);
  P.dispose = () => document.removeEventListener("pointerdown", outside, true);
  P.set = (files, cur) => { P.files = files; P.cur = cur || ""; btn.textContent = (P.cur ? base(P.cur) : label) + " ▾"; if (pop.style.display !== "none") render(); };
  return P;
}
function fillPick(selEl, files, cur, first) {
  const want = [first, ...files, ...(cur && !files.includes(cur) ? [cur] : [])];
  if (selEl._sig !== want.join("|")) {
    selEl._sig = want.join("|"); selEl.innerHTML = "";
    want.forEach((f, i) => { const o = el("option", null, i === 0 ? f : base(f)); o.value = i === 0 ? "" : f; selEl.append(o); });
  }
  if (document.activeElement !== selEl) selEl.value = cur && want.includes(cur) ? cur : "";
}
function paintFiles(node) {
  const g = node._gas, v = vcState(node), s = settings(node);
  const shown = g.pending || s.audio_file;
  g.mainFile.nm.textContent = (shown ? base(shown) : "click to pick input audio, or drop a file") + (g.pending ? "  (not loaded)" : "") + " ▾";
  g.mainFile.nm.classList.toggle("dim", !shown); g.mainFile.nm.style.color = g.pending ? "#EF9F27" : "";
  g.bLoadPick.style.display = g.pending ? "" : "none";
  g.mainFile.du.textContent = g.pending ? fmtDur(DUR.get(g.pending)) : g.mainFile.du.textContent;
  g.pickIn.set(g.files, s.audio_file);
  g.tSel.set(g.files, v.target);
  syncInputs(node);
}
async function reload(node, force) {
  const g = node._gas, rel = baseRel(node);
  if (!rel) { g.src = null; g.srcRel = null; g.buf = null; g.mainBuf = null; g.E = freshEdit(1); g.LE = null; g.tab = "aud"; g.syncLat?.(); }
  else if (force || rel !== g.srcRel) {
    try {
      g.src = await decodeRel(rel); g.srcRel = rel;
      const es = editState(node);
      if (es.base === rel && Array.isArray(es.segs) && es.segs.length && Math.abs((es.dur || 0) - g.src.duration) < 0.5) {
        g.E = normalize({ segs: clone(es.segs), blocks: clone(es.blocks || []), tracks: clone(es.tracks || []), unlocks: clone(es.unlocks || []), xfDefault: es.xfDefault || 12 });
        const lt = es.latent && Array.isArray(es.latent.segs) ? es.latent : null;
        g.LE = lt ? normalize({ segs: clone(lt.segs), blocks: clone(lt.blocks || []), tracks: clone(lt.tracks || []), unlocks: clone(lt.unlocks || []), xfDefault: lt.xfDefault || 12 }) : null;
        const rels = [...g.E.blocks, ...(g.LE ? g.LE.blocks : []), ...(g.LE ? g.LE.tracks.flatMap((t) => (t.kids || []).flatMap((k) => k.blocks)) : [])].map((b) => b.rel);
        for (const r of new Set(rels)) if (!g.blockBufs.has(r)) { try { g.blockBufs.set(r, await decodeRel(r)); } catch { g.say("A clip's file is missing: " + base(r)); } }
      } else { g.E = freshEdit(g.src.duration, es.xfDefault || 12); g.LE = null; if (es.base && es.base !== rel) setEditState(node, {}); }
      g.tab = "aud"; g.EA = null; g.syncLat?.();
      g.rerender(); g.dirty = false; g.retry = 0;
    } catch (e) {
      g.src = null; g.srcRel = null; g.buf = null; g.mainBuf = null; g.say(e.message);
      if (/fetch|network/i.test(e.message || "") && (g.retry = (g.retry || 0) + 1) <= 3) setTimeout(() => { if (baseRel(node) === rel && !g.src) reload(node, true); }, 1500);   // the page was still starting up
    }
  }
  if (!g.pending) g.mainFile.du.textContent = g.buf ? g.buf.duration.toFixed(1) + "s" + (g.src && g.buf !== g.src ? " · edited" : "") : "";
  paintFiles(node); paint(node); g.loadTr?.();
}
function drawWave(c, buf, a, b, x0, x1, y, h, col, vol = 1) {   // vol: the clip's volume, so louder clips draw taller (red where it goes over full volume)
  const d = buf.getChannelData(0), sr = buf.sampleRate;
  c.fillStyle = col;
  for (let x = x0; x < x1; x += 1) {
    const ta = a + (x - x0) / (x1 - x0) * (b - a), tb = a + (x + 1 - x0) / (x1 - x0) * (b - a);
    const s0 = Math.max(0, Math.floor(ta * sr)), s1 = Math.min(d.length, Math.floor(tb * sr)), st = Math.max(1, (s1 - s0) >> 6);
    let m = 0;
    for (let i = s0; i < s1; i += st) { const v = Math.abs(d[i]); if (v > m) m = v; }
    const lv = m * vol, hh = Math.max(1.5, Math.min(1, lv) * h);
    if (lv > 1) { c.fillStyle = "#E24B4A"; c.fillRect(x, y + h / 2 - hh / 2, 1, hh); c.fillStyle = col; }
    else c.fillRect(x, y + h / 2 - hh / 2, 1, hh);
  }
}
// Whisper's phrase times run back to back (each phrase starts where the last one ended), so a pause before a phrase
// would put its caption early. Each phrase is pulled in to where its sound really starts and stops.
function caps(g) {
  const ch = (g.tr?.chunks || []).filter((k) => k[0] != null);
  if (!g.buf || !ch.length) return ch;
  if (g.capsFor?.tr === g.tr && g.capsFor?.buf === g.buf) return g.capsFor.out;
  const sr = g.buf.sampleRate, W = Math.round(sr * 0.02), n = Math.floor(g.buf.length / W), lv = new Float32Array(n);
  for (let c = 0; c < g.buf.numberOfChannels; c++) { const d = g.buf.getChannelData(c); for (let i = 0; i < n; i++) { let m = 0; for (let j = i * W, e = j + W; j < e; j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; } if (m > lv[i]) lv[i] = m; } }
  let pk = 0; for (let i = 0; i < n; i++) if (lv[i] > pk) pk = lv[i];
  const th = Math.max(0.01, pk * 0.08), loud = (i) => lv[i] > th && (lv[i + 1] > th || lv[i - 1] > th);      // two loud windows in a row, so a click doesn't count
  const out = ch.map(([a, b, t]) => {
    const i0 = Math.max(0, Math.floor(a / 0.02)), i1 = Math.min(n - 1, Math.ceil((b ?? a + 3) / 0.02) - 1);
    let f = i0; while (f <= i1 && !loud(f)) f++;
    if (f > i1) return [a, b, t];                           // nothing loud in there: leave Whisper's times alone
    let l = i1; while (l > f && !loud(l)) l--;
    return [Math.max(a, f * 0.02 - 0.04), Math.min(b ?? Infinity, (l + 1) * 0.02 + 0.04), t];
  });
  g.capsFor = { tr: g.tr, buf: g.buf, out };
  return out;
}
function paint(node) {
  { const c = node._gas?.trChunk; if (c && document.activeElement !== c) c.checked = !!vcState(node).whisper_chunk; }
  { const c = node._gas?.trVoc; if (c && document.activeElement !== c) c.checked = !!vcState(node).whisper_vocals; }   // follows a loaded workflow or saved edit
  const g = node._gas; if (!g) return;
  const s = settings(node), dur = g.buf ? g.buf.duration : 0;
  const lay = layoutClips(dur, s); g.clips = lay.clips; g.L = lay.L;
  syncInputs(node);
  if (!g.pending) g.mainFile.du.textContent = g.buf ? g.buf.duration.toFixed(1) + "s" + (g.src && g.buf !== g.src ? " · edited" : "") : "";
  if (g.view === "edit") { drawEditor(node); return; }
  fitCanvas(g.cv);
  const cv = g.cv, c = cv.getContext("2d"), Wd = cv.width, H = cv.height, T = span(g), px = (t) => t / T * Wd;
  c.clearRect(0, 0, Wd, H);
  if (g.buf) {
    c.fillStyle = "#151515"; c.fillRect(0, 2, Wd, 138); c.fillStyle = "#2a2a2a"; c.fillRect(0, 70, Wd, 1);
    drawWave(c, g.buf, 0, dur, 0, px(dur), 4, 134, "#8a8a8a");
    if (px(dur) < Wd) { c.fillStyle = "#333"; c.fillRect(px(dur), 4, Wd - px(dur), 134); }
    if (g.tr?.chunks?.length) {                 // captions: each phrase sits where it is spoken (after Transcribe)
      c.font = "17px sans-serif"; c.textBaseline = "alphabetic";
      const ch = caps(g);
      ch.forEach((k, i) => {
        const x0 = px(k[0]), x1 = i + 1 < ch.length ? px(ch[i + 1][0]) : Math.max(px(k[1] ?? dur), x0 + 60), room = x1 - x0 - 8;
        c.fillStyle = "#5DCAA5"; c.fillRect(x0, 118, 1.5, 20);
        if (room < 14) return;
        let t = k[2]; if (c.measureText(t).width > room) { while (t.length > 1 && c.measureText(t + "…").width > room) t = t.slice(0, -1); t += "…"; }
        const w = c.measureText(t).width; c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(x0 + 2, 119, w + 6, 20); c.fillStyle = "#E1F5EE"; c.fillText(t, x0 + 5, 134);
      });
    }
    c.fillStyle = "#D4537E";                    // unlocked stretches: a thin pink line under the waveform
    for (const [a, b] of g.E.unlocks) c.fillRect(px(a), 141, Math.max(3, px(b) - px(a)), 4);
    for (const [a, b] of g.E.unlocks) {              // and right on the waveform: a pink band with edges and an open-lock tag (this part gets re-made)
      const x0 = px(a), w = Math.max(3, px(b) - px(a));
      c.fillStyle = "rgba(212,83,126,.28)"; c.fillRect(x0, 4, w, 134);
      c.fillStyle = "#D4537E"; c.fillRect(x0, 4, 2, 134); c.fillRect(x0 + w - 2, 4, 2, 134);
      c.font = "bold 17px sans-serif"; c.textBaseline = "alphabetic";
      const t = w > 150 ? "🔓 re-made" : w > 34 ? "🔓" : "";
      if (t) { const tw = c.measureText(t).width; c.fillStyle = "rgba(0,0,0,.55)"; c.fillRect(x0 + 4, 7, tw + 8, 22); c.fillStyle = "#F4C0D1"; c.fillText(t, x0 + 8, 24); }
    }
  } else { c.fillStyle = "#777"; c.font = "22px sans-serif"; c.fillText("Load or record audio to see it here", 12, 38); }
  g.clips.forEach((cl, i) => {
    const y = 148 + (i % 2) * 44, x0 = px(cl.s) + 2, w = Math.max(6, px(cl.e) - px(cl.s) - 4), on = i === g.playing, cur = i === g.shot - 1;
    c.fillStyle = on ? "#D4537E" : "rgba(0,0,0,0)"; c.strokeStyle = cur ? "#fff" : "#D4537E"; c.lineWidth = cur ? 4 : 2.5;
    c.beginPath(); c.roundRect ? c.roundRect(x0, y, w, 36, 6) : c.rect(x0, y, w, 36); c.fill(); c.stroke();
    c.fillStyle = on ? "#fff" : "#F4C0D1"; c.font = "22px sans-serif";
    c.fillText(`${i + 1}${cl.pad > 0.01 ? " · pad" : ""}${cur ? " · shot" : ""}`, x0 + 8, y + 25);
  });
  c.fillStyle = "#fff"; c.fillRect(px(g.ph) - 1.5, 0, 3, 240);
  c.fillStyle = "#888"; c.font = "18px sans-serif";
  const stp = T > 120 ? 30 : T > 40 ? 10 : 5;
  for (let t = 0; t <= T; t += stp) c.fillText(t + "s", Math.min(px(t) + 2, Wd - 40), 268);
  if (g.tr?.chunks?.length && (g.playing >= 0 || g.mdrag)) { const k = caps(g).find((q) => g.ph >= q[0] && g.ph < (q[1] ?? q[0] + 3)); if (k) g.now.textContent = "“" + k[2] + "”"; }
  if (g.trPn) [...g.trPn.querySelectorAll(".gas-trc")].forEach((r, i) => r.classList.toggle("on", i === g.shot - 1));
  if (!g.clips.length) g.out.textContent = g.buf ? "" : "No audio yet.";
  else if (g.shot > g.clips.length) g.out.textContent = `Shot ${g.shot} is past the last clip (${g.clips.length}). Run will stop with an error.`;
  else {
    const k = g.clips[g.shot - 1], un = g.E.unlocks.filter(([a, b]) => b > k.s && a < k.e).length;
    g.out.textContent = `Shot ${g.shot}${g.shotHow} → clip ${g.shot} of ${g.clips.length} · ${k.s.toFixed(2)}–${k.e.toFixed(2)}s · ${g.L} frames` + (k.pad > 0.01 ? ` · ${k.pad.toFixed(2)}s silence` : "") + (un ? ` · ${un} unlocked` : "");
  }
  fitIfChanged(node);
}
function drawEditor(node) {
  fitCanvas(node._gas.ec); fitCanvas(node._gas.eov);
  const g = node._gas, E = g.E, ec = g.ec, c = ec.getContext("2d"), tot = totalLen(E), X = g.X;
  if (g.sepGo && !g.separating) {                // nothing left to separate: the button greys out
    const pk = g.activeTr >= 0 ? E.tracks[g.activeTr] : g.selBlock >= 0 ? E.tracks[E.blocks[g.selBlock]?.tr] : null;
    const done = !!pk && (pk.folder || pk.parent != null), ok = canSeparate(E) && !done;   // the picked track is already separated (or is a part)
    g.sepGo.disabled = !ok;
    g.sepGo.title = ok ? g.sepTip : done ? "This track is already separated. Pick another track, or Undo separation to do it again."
      : "Nothing left to separate: every track with sound is already separated. Undo separation on one to do it again.";
  }
  const lat = g.tab === "lat", lanes = E.tracks.length + (lat ? 0 : 1), Hh = RH + lanes * LH;   // one extra lane at the bottom holds "+ Add track" (not on the latent output)
  ec.style.height = Hh / 2 + "px";                             // a fixed height, so widening the node never stretches the tracks
  if (ec.height !== Hh) { ec.height = Hh; fit(node); }          // height:auto keeps the canvas in proportion, so nothing stretches
  const Wd = ec.width;
  c.clearRect(0, 0, Wd, Hh);
  if (!g.buf) return;
  const vis = (a, b) => b >= g.v0 && a <= g.v1, rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); };
  c.save(); c.beginPath(); c.rect(HW, 0, Wd - HW, Hh); c.clip();
  c.fillStyle = "#1a1a1a"; c.fillRect(HW, 0, Wd - HW, RH);
  for (let i = 0; i < lanes; i++) { c.fillStyle = i === g.activeTr ? "#1d1218" : i % 2 ? "#151515" : "#111"; c.fillRect(HW, RH + i * LH, Wd - HW, LH - 1); }
  // Main
  const on0 = audible(E, 0);
  if (g.mainBuf) drawWave(c, g.mainBuf, g.v0, g.v1, HW, Wd, RH + 26, LH - 34, on0 ? "#ED93B1" : "#5a3a46");
  for (const j of joins(E)) {
    if (!vis(j.t - 2, j.t + 2)) continue;
    const x = X(j.t);
    c.strokeStyle = "#D4537E"; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(x, RH + 22); c.lineTo(x, RH + LH - 4); c.stroke(); c.setLineDash([]);
    if (j.xf) { const h = X(j.t + j.xf / FPS / 2) - x; c.fillStyle = "rgba(212,83,126,.55)"; c.beginPath(); c.moveTo(x - h, RH + 26); c.lineTo(x + h, RH + LH - 6); c.lineTo(x + h, RH + 26); c.lineTo(x - h, RH + LH - 6); c.closePath(); c.fill();
      c.fillStyle = "#F4C0D1"; c.font = "16px sans-serif"; c.fillText(j.xf + "f", x + 12, RH + 18); }
    c.fillStyle = j.xf ? "#D4537E" : "#2b2b2b"; c.strokeStyle = "#D4537E"; c.lineWidth = 2; c.beginPath(); c.moveTo(x, RH + 3); c.lineTo(x + 9, RH + 12); c.lineTo(x, RH + 21); c.lineTo(x - 9, RH + 12); c.closePath(); c.fill(); c.stroke();
  }
  // clips on the extra tracks
  g.unconvHits = [];
  E.blocks.forEach((b, i) => {
    if (!vis(b.pos, b.pos + b.len)) return;
    const tr = b.tr || 1, top = RH + tr * LH + 3, h = LH - 7, x0 = X(b.pos), x1 = X(b.pos + b.len), selB = i === g.selBlock, on = audible(E, tr), vc = /\/converted\//.test(b.rel);
    c.fillStyle = vc ? "#2d2550" : "#24424a"; c.strokeStyle = selB ? "#fff" : vc ? "#AFA9EC" : "#5DCAA5"; c.lineWidth = selB ? 3 : 1.5; c.globalAlpha = on ? 1 : 0.45;
    rr(x0, top, x1 - x0, h, 5); c.fill(); c.stroke();
    const bb = g.blockBufs.get(b.rel);
    if (bb) { c.save(); c.beginPath(); c.rect(x0, top, x1 - x0, h); c.clip(); drawWave(c, bb, b.off, b.off + b.len, x0, x1, top + 16, h - 22, vc ? "#CECBF6" : "#9FE1CB", Math.pow(10, (b.gain || 0) / 20)); c.restore(); }
    c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.beginPath();
    c.moveTo(x0, top + h); c.lineTo(X(b.pos + (b.fin || 0)), top + 2); c.lineTo(X(b.pos + b.len - (b.fout || 0)), top + 2); c.lineTo(x1, top + h); c.stroke();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(X(b.pos + (b.fin || 0)), top + 4, 5, 0, 7); c.arc(X(b.pos + b.len - (b.fout || 0)), top + 4, 5, 0, 7); c.fill();
    if (b.gain) { const t = (b.gain > 0 ? "+" : "") + b.gain.toFixed(1) + " dB"; c.font = "bold 15px sans-serif"; const tw = c.measureText(t).width;
      if (x1 - x0 > tw + 40) { c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(x0 + 20, top + h - 22, tw + 10, 19); c.fillStyle = b.gain > 0 ? "#FAC775" : "#9FE1CB"; c.fillText(t, x0 + 25, top + h - 7); } }
    if (b.unconv && !lat) {                        // made by "Replace": a button on the clip puts the original back
      const t = "↺ Unconvert"; c.font = "bold 15px sans-serif"; const bw = c.measureText(t).width + 16, bx = Math.min(x1, Wd) - bw - 10, by = top + 10;
      if (bx > Math.max(x0, HW) + 4) { c.globalAlpha = 1; c.fillStyle = "#3C3489"; c.strokeStyle = "#AFA9EC"; c.lineWidth = 1.5; rr(bx, by, bw, 24, 4); c.fill(); c.stroke();
        c.fillStyle = "#EEEDFE"; c.fillText(t, bx + 8, by + 17); g.unconvHits.push({ i, x: bx, y: by, w: bw, h: 24 }); c.globalAlpha = on ? 1 : 0.45; }
    }
    if (b.mute) { c.globalAlpha = 1; c.fillStyle = "rgba(20,20,20,.72)"; c.fillRect(x0, top, x1 - x0, h); c.strokeStyle = "#ED93B1"; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(x0, top + h); c.lineTo(x1, top); c.stroke(); c.fillStyle = "#F4C0D1"; c.font = "15px sans-serif"; c.fillText("muted", x0 + 6, top + 18); }
    c.globalAlpha = 1;
  });
  g.syncGain?.();
  if (!lat) { const top = RH + E.tracks.length * LH; c.fillStyle = "#555"; c.font = "18px sans-serif"; c.fillText("click to load audio onto a new track, or drop a file here", HW + 12, top + 50); }
  if (g.recOn) { const top = RH + E.tracks.length * LH; c.fillStyle = "rgba(121,31,31,.35)"; c.fillRect(HW, top, Wd - HW, LH - 1); }
  E.tracks.forEach((t, i) => { if (!lat && i > 0 && !t.folder && !E.blocks.some((b) => b.tr === i)) { c.fillStyle = "#6a6a6a"; c.font = "18px sans-serif"; c.fillText("empty: click to load audio, or drop a file here", HW + 12, RH + i * LH + 50); } });
  E.tracks.forEach((t, i) => {
    if (!t.folder) return;
    const top = RH + i * LH, ps = partsOf(E, i), on = ps.filter((k) => !k.mute);
    if (!t.kids) {
      c.fillStyle = "rgba(28,28,28,.72)"; c.fillRect(HW, top, Wd - HW, LH - 1);
      c.strokeStyle = "rgba(237,147,177,.35)"; c.lineWidth = 2; for (let x = HW - LH; x < Wd; x += 18) { c.beginPath(); c.moveTo(x, top + LH - 1); c.lineTo(x + LH, top); c.stroke(); }
      const tx = `Separated into ${ps.length} track${ps.length === 1 ? "" : "s"} below. This track isn't played.`;
      c.font = "18px sans-serif"; c.fillStyle = "#1c1c1c"; c.fillRect(HW + 10, top + 28, c.measureText(tx).width + 16, 30); c.fillStyle = "#F4C0D1"; c.fillText(tx, HW + 18, top + 50);
    } else {
      const tx = `${ps.length} parts · ${ps.length - on.length} muted` + (on.length ? ` (plays ${on.map((k) => k.name).join(", ")})` : " (nothing plays)");
      c.font = "16px sans-serif"; c.fillStyle = "#1c1c1c"; c.fillRect(HW + 10, top + 4, c.measureText(tx).width + 14, 24); c.fillStyle = "#F4C0D1"; c.fillText(tx, HW + 16, top + 22);
    }
    const y = top + (t.kids ? 4 : 28); c.fillStyle = "#3a1f2c"; c.strokeStyle = "#ED93B1"; c.lineWidth = 1.5; rr(Wd - 220, y, 205, 30, 5); c.fill(); c.stroke();
    c.fillStyle = "#F4C0D1"; c.font = "17px sans-serif"; c.fillText("↶ Undo separation", Wd - 205, y + 21);
  });
  // unlocked stretches, selection, ruler, playhead: across every track
  for (const [a, b] of E.unlocks) if (vis(a, b)) { c.fillStyle = "rgba(212,83,126,.25)"; c.fillRect(X(a), RH, X(b) - X(a), Hh - RH); c.fillStyle = "#D4537E"; c.fillRect(X(a), RH, 1.5, Hh - RH); c.fillRect(X(b) - 1.5, RH, 1.5, Hh - RH);
    c.fillStyle = "#F4C0D1"; c.font = "16px sans-serif"; c.fillText("unlocked", X(a) + 5, Hh - 6); }
  if (g.sel) { c.fillStyle = "rgba(133,183,235,.22)"; c.fillRect(X(g.sel[0]), 0, X(g.sel[1]) - X(g.sel[0]), Hh); c.fillStyle = "#85B7EB"; c.fillRect(X(g.sel[0]) - 1, 0, 2, Hh); c.fillRect(X(g.sel[1]) - 1, 0, 2, Hh); }
  c.fillStyle = "#888"; c.font = "17px sans-serif";
  const sp = g.v1 - g.v0, stp = sp > 120 ? 30 : sp > 40 ? 10 : sp > 15 ? 5 : sp > 6 ? 2 : sp > 2.5 ? 0.5 : 0.1;
  for (let t = Math.ceil(g.v0 / stp) * stp; t <= g.v1; t += stp) { const x = X(t); c.fillRect(x, RH - 8, 1, 8); c.fillText((stp < 1 ? t.toFixed(1) : Math.round(t)) + "s", x + 4, 18); }
  const px = X(g.ph); c.fillStyle = "#fff"; c.fillRect(px - 1.5, 0, 3, Hh); c.beginPath(); c.moveTo(px - 9, 0); c.lineTo(px + 9, 0); c.lineTo(px, 14); c.closePath(); c.fill();
  c.restore();
  // track headers
  c.fillStyle = "#1c1c1c"; c.fillRect(0, 0, HW, Hh); c.fillStyle = "#333"; c.fillRect(HW - 1, 0, 1, Hh);
  E.tracks.forEach((t, i) => {
    const top = RH + i * LH, on = audible(E, i);
    if (i === g.activeTr) { c.fillStyle = "#4b1528"; c.fillRect(0, top, HW - 1, LH - 1); c.fillStyle = "#D4537E"; c.fillRect(0, top, 4, LH - 1); }
    c.fillStyle = "#333"; c.fillRect(0, top + LH - 1, HW, 1);
    const ind = t.parent != null ? IND : 0;
    if (ind) { c.fillStyle = "#555"; c.fillRect(12, top, 2, LH - 1); }
    const shown = (t.folder ? (t.kids ? "▸ " : "▾ ") : ind ? "↳ " : "") + String(t.name || "Track");
    c.fillStyle = on || t.folder ? "#ddd" : "#777"; c.font = "18px sans-serif"; c.fillText(shown.slice(0, ind ? 9 : 11), 8 + ind, top + 26);
    const box = (x, lab, lit, col) => { c.fillStyle = lit ? col : "#2a2a2a"; c.strokeStyle = lit ? "#fff" : "#555"; c.lineWidth = 1.5; rr(x, top + 46, 34, 28, 4); c.fill(); c.stroke(); c.fillStyle = lit ? "#fff" : "#aaa"; c.font = "17px sans-serif"; c.fillText(lab, x + 10, top + 66); };
    box(9 + ind, "M", !!t.mute, "#854F0B"); box(51 + ind, "S", !!t.solo, "#0F6E56");
    if (i > 0 && !lat && !t.folder && t.parent == null) { c.fillStyle = "#999"; c.font = "20px sans-serif"; c.fillText("×", HW - 24, top + 26); }
  });
  if (!lat) { const top = RH + E.tracks.length * LH;                     // the "+ Add track" button
    c.fillStyle = "#333"; c.fillRect(0, top + LH - 1, HW, 1);
    c.fillStyle = "#24424a"; c.strokeStyle = "#5DCAA5"; c.lineWidth = 1.5; rr(8, top + 8, HW - 16, 32, 5); c.fill(); c.stroke();
    c.fillStyle = "#E1F5EE"; c.font = "16px sans-serif"; c.fillText("+ Add track", 14, top + 30);
    c.fillStyle = g.recOn ? "#791F1F" : "#2a2a2a"; c.strokeStyle = g.recOn ? "#fff" : "#a33"; rr(8, top + 46, HW - 16, 32, 5); c.fill(); c.stroke();
    c.fillStyle = g.recOn ? "#fff" : "#F09595"; c.fillText(g.recOn ? "■ Stop" : "● Record", 14, top + 68); }
  const o = g.eov.getContext("2d"), ow = g.eov.width;
  o.clearRect(0, 0, ow, 32); drawWave(o, g.buf, 0, tot, 0, ow, 2, 28, "#777");
  o.fillStyle = "#D4537E"; for (const [a, b] of E.unlocks) o.fillRect(a / tot * ow, 28, Math.max(2, (b - a) / tot * ow), 4);
  o.strokeStyle = "#D4537E"; o.lineWidth = 3; o.strokeRect(g.v0 / tot * ow + 1.5, 1.5, Math.max(4, (g.v1 - g.v0) / tot * ow - 3), 29);
  o.fillStyle = "#fff"; o.fillRect(g.ph / tot * ow - 1, 0, 2, 32);
  g.eInfo.textContent = (g.sel ? `selection ${g.sel[0].toFixed(2)}–${g.sel[1].toFixed(2)}s · ` : `playhead ${g.ph.toFixed(2)}s · `) + `${tot.toFixed(2)}s` + (g.src && Math.abs(tot - g.src.duration) > 0.01 ? ` (was ${g.src.duration.toFixed(2)}s)` : "");
  const lock = g.sel && E.unlocks.some(([x, y]) => x <= g.sel[0] + 1e-6 && y >= g.sel[1] - 1e-6);
  g.eUnlock.textContent = lock ? "🔒 Lock" : "🔓 Unlock"; g.eSnap.classList.toggle("on", SNAP);
  const sb = g.selBlock >= 0 ? E.blocks[g.selBlock] : null;
  { const hs = g.sel && g.sel[1] - g.sel[0] > 1e-6, tk = !sb && g.activeTr > 0 && g.activeTr < E.tracks.length && E.blocks.some((k) => (k.tr || 1) === g.activeTr) ? g.activeTr : 0, nm = tk ? E.tracks[tk].name : "Main";
    g.sWhat.textContent = sb ? `${E.tracks[sb.tr || 1]?.name || "clip"} (selected clip)` : hs ? `${nm} ${g.sel[0].toFixed(2)}–${g.sel[1].toFixed(2)}s` : `${nm} (whole track)`; }
  g.pNew.classList.toggle("on", g.vcPut === "new"); g.pRep.classList.toggle("on", g.vcPut === "replace");
}

// ------------------------------------------------------------------ playback
function stop(node) {
  const g = node._gas;
  cancelAnimationFrame(g.raf);
  if (g.node_src) { try { g.node_src.stop(); } catch { } g.node_src = null; }
  g.playing = -1; g.now.textContent = ""; paint(node);
}
function play(node, a, b, fixed) {
  const g = node._gas; stop(node);
  if (!g.buf) return;
  if (ctx().state === "suspended") ctx().resume();
  const dur = g.buf.duration, t0 = ctx().currentTime, ed = g.view === "edit";
  if (a < dur) { const s = ctx().createBufferSource(); s.buffer = g.buf; s.connect(ctx().destination); s.start(0, a, Math.min(b, dur) - a); g.node_src = s; }
  const step = () => {
    const t = Math.min(b, a + (ctx().currentTime - t0));
    g.ph = t;
    let act = fixed; if (act === undefined) { act = 0; g.clips.forEach((c, i) => { if (t >= c.s && t < c.e) act = i; }); }
    g.playing = act;
    if (ed && (t > g.v1 || t < g.v0)) { const w = g.v1 - g.v0; g.v0 = Math.max(0, Math.min(Math.max(0, dur - w), t - w * 0.1)); g.v1 = g.v0 + w; }
    g.now.textContent = ed ? "" : (t > dur ? "padding · " : "playing · ") + `clip ${act + 1}`;
    paint(node);
    if (t < b) g.raf = requestAnimationFrame(step);
    else { g.playing = -1; g.node_src = null; g.now.textContent = ed ? "" : "done"; paint(node); }
  };
  g.raf = requestAnimationFrame(step);
}

// ------------------------------------------------------------------ register
app.registerExtension({
  name: "geiru.audio_splitter",
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== NODE) return;
    const optLabels = (n) => { for (const k of ["shot_number", "latent", "clip_frames", "context_overlap"]) { const i = n.inputs?.find((x) => x.name === k); if (i) i.label = k + " (optional)"; } };
    const onCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const r = onCreated?.apply(this, arguments);
      this.color = TITLE_PINK; this.bgcolor = BODY_PINK;
      for (const n of HIDDEN) hideWidget(W(this, n));
      dropHiddenSockets(this);
      optLabels(this);
      build(this); this._gas.syncBypass();
      setView(this, "main");
      this.setSize?.([MIN_W, 420]);
      reload(this);
      return r;
    };
    const onConfigure = nodeType.prototype.onConfigure;
    nodeType.prototype.onConfigure = function () {
      const r = onConfigure?.apply(this, arguments);
      for (const n of HIDDEN) hideWidget(W(this, n));
      dropHiddenSockets(this);
      optLabels(this);
      const nc = W(this, "number_of_clips"); if (nc) nc.value = 0;      // no clips box any more: always as many as the file fills
      this._gas?.syncBypass();
      if (this._gas) { if (vcState(this).use !== "original") setVc(this, { use: "original" }); setView(this, "main"); reload(this, true); }
      return r;
    };
    const onResize = nodeType.prototype.onResize;
    nodeType.prototype.onResize = function (size) {          // dragging the corner can't squeeze the buttons out of the node
      if (size && this._gas) { size[0] = Math.max(size[0], minW(this)); requestAnimationFrame(() => paint(this)); }
      return onResize?.apply(this, arguments);
    };
    const onRemoved = nodeType.prototype.onRemoved;
    nodeType.prototype.onRemoved = function () {             // free the audio and listeners when the node is deleted
      const g = this._gas;
      if (g) {
        g.dead = true;
        try { stop(this); } catch { }
        try { if (g.rec) g.rec.stop(); } catch { }
        try { if (g.grain) g.grain.stop(); } catch { }
        for (const f of g.offs || []) { try { f(); } catch { } }
        g.offs = []; g.blockBufs?.clear?.(); g.src = g.buf = g.mainBuf = null; g.capsFor = null;
      }
      return onRemoved?.apply(this, arguments);
    };
    const onExecuted = nodeType.prototype.onExecuted;
    nodeType.prototype.onExecuted = function (message) {
      const r = onExecuted?.apply(this, arguments);
      const s = message?.geiru_shot?.[0], wd = message?.geiru_wired?.[0];
      if (wd && this._gas) {                        // a wired clip length / overlap: the panel takes it over, so the timeline and buttons match the run
        let ch = false;
        const cs = W(this, "clip_seconds"), ov = W(this, "overlap_frames");
        if (wd.frames && cs && clipFrames(+cs.value) !== wd.frames) { cs.value = +(wd.frames / FPS).toFixed(4); ch = true; }
        if (wd.overlap != null && ov && +ov.value !== wd.overlap) { ov.value = wd.overlap; ch = true; }
        if (ch) { this._gas.split = false; this._gas.loadTr?.(); }
        syncInputs(this);
      }
      if (s && this._gas) { this._gas.shot = +s; if (this._gas.view !== "edit") paint(this); }
      return r;
    };
  },
});

// follow the shot: a wired number first, else the Geiru Shot Counter in the workflow
setInterval(async () => {
  for (const n of app.graph?._nodes || []) {
    if (n.type !== NODE || !n._gas) continue;
    const g = n._gas;
    let s = linkedShot(n), how = "";
    if (s == null) { const inp = n.inputs?.find((i) => i.name === "shot_number"); if (!inp || inp.link == null) { s = await counterShot(); how = s != null ? " (Shot Counter)" : " (no counter)"; } }
    if (s == null) s = how ? 1 : g.shot;
    if ((s !== g.shot || how !== g.shotHow) && g.playing < 0) { g.shot = s; g.shotHow = how; if (g.view !== "edit") paint(n); }
  }
}, 1500);
