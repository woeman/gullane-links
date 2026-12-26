// Watch me play: the shared pieces (address, fades, one caption, talking to the channel page). Plain script, no dependencies.
// The game's own watch script calls: WatchKit.on, .style, .chapter, .tv, .ready(style, seconds), .part(title), .ended(), .failed(why), .say(text, secs), await .cut(fn)
(() => {
  const q = new URLSearchParams(location.search), GAME = document.currentScript?.dataset.game || 'game', CHANNEL = 'https://woeman.github.io';
  let from = location.origin; try { if (parent !== window) from = location.ancestorOrigins?.[0] || (document.referrer ? new URL(document.referrer).origin : CHANNEL); } catch { from = CHANNEL; }
  const to = from === location.origin ? from : CHANNEL;
  const K = window.WatchKit = { on: q.get('watch') === '1', style: q.get('style') || '', chapter: q.has('chapter') ? +q.get('chapter') : null, tv: q.get('tv') === '1', paused: false, onpause: null, done: false };
  const send = (event, more) => { try { parent.postMessage({ app: 'watch', event, game: GAME, ...more }, to); } catch { /* no channel listening */ } };
  K.send = send;
  if (!K.on) return;
  const css = document.createElement('style');
  css.textContent = '#wkFade{position:fixed;inset:0;background:#000;opacity:0;transition:opacity .45s ease;pointer-events:none;z-index:99998}#wkFade.on{opacity:1}#wkSay{position:fixed;left:4.5vw;bottom:5vh;max-width:70vw;color:#fff;font:italic clamp(17px,2.1vw,38px)/1.25 Georgia,serif;text-shadow:0 1px 3px rgba(0,0,0,.7),0 0 22px rgba(0,0,0,.45);opacity:0;transition:opacity .8s ease;pointer-events:none;z-index:99999}#wkSay.on{opacity:.95}body.wk{cursor:none}';
  const fade = document.createElement('div'), say = document.createElement('div'); fade.id = 'wkFade'; say.id = 'wkSay'; fade.className = 'on';
  const put = () => { document.head.append(css); document.body.append(fade, say); document.body.classList.add('wk'); }; document.body ? put() : addEventListener('DOMContentLoaded', put);
  let sayT = 0; const wait = s => new Promise(r => setTimeout(r, s * 1000));
  K.fade = async on => { fade.classList.toggle('on', on); await wait(.5); };
  K.cut = async fn => { await K.fade(true); await fn?.(); await wait(.15); await K.fade(false); };            // short fade between places
  K.say = (text, secs = 4) => { clearTimeout(sayT); say.textContent = text; say.classList.toggle('on', !!text); if (text) sayT = setTimeout(() => say.classList.remove('on'), secs * 1000); }; // one caption at a time, a few words
  K.ready = (style, seconds) => { K.style = style; fade.classList.remove('on'); send('ready', { style, seconds }); };
  K.part = title => send('chapter', { title });
  K.ended = () => { if (!K.done) { K.done = true; send('ended', { style: K.style }); } };
  K.failed = reason => send('failed', { reason: String(reason).slice(0, 200) });
  addEventListener('message', e => { if (e.origin !== CHANNEL && e.origin !== location.origin) return; const d = e.data; if (!d || d.app !== 'watch' || !d.do) return; K.paused = d.do === 'pause'; K.onpause?.(K.paused); });
  const leave = () => { css.remove(); fade.remove(); say.remove(); document.body.classList.remove('wk'); K.on = false; };
  K.leave = leave; // call when the viewer takes over
})();
