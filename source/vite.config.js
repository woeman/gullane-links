import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Adds Hamish's recordings (voice/hamish.voice) to the end of the page as base64, after the game's own code. The game script is
// marked async and moved below #app, so the browser runs it as soon as it arrives instead of waiting for the recordings.
function hamishVoice(file = new URL('./voice/hamish.voice', import.meta.url)) {
  const tag = () => (existsSync(file) ? `<script type="text/plain" id="hamish-voice">${readFileSync(file).toString('base64')}</script>\n` : '');
  const append = (html) => { const i = html.lastIndexOf('</body>'); return html.slice(0, i) + tag() + html.slice(i); };
  return {
    name: 'hamish-voice', enforce: 'post',
    transformIndexHtml: { order: 'post', handler: (html, ctx) => (ctx.server ? append(html) : html) },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const page = bundle['index.html']; if (!page) return;
        let html = String(page.source);
        const a = html.indexOf('<script type="module"'), z = html.indexOf('</script>', a) + '</script>'.length;
        if (a >= 0 && a < html.indexOf('<body')) {
          const js = html.slice(a, z).replace('<script type="module"', '<script type="module" async');
          html = html.slice(0, a) + html.slice(z);
          const i = html.lastIndexOf('</body>');
          html = html.slice(0, i) + js + '\n' + html.slice(i);
        }
        page.source = append(html);
      },
    },
  };
}

// opus-decoder carries its WebAssembly as text full of control characters. Browsers drop some of those (NUL) from a script inside a
// page, which breaks the decoder, so store that text as base64 instead.
function plainTextWasm() {
  return {
    name: 'plain-text-wasm', enforce: 'pre', apply: 'build',
    transform(code, id) {
      if (!/node_modules\/(opus-decoder|@wasm-audio-decoders)\//.test(id) || !code.includes('dynEncode')) return null;
      return { code: code.replace(/String\.raw`(dynEncode[^`]*)`/g, (_, s) => `atob("${Buffer.from(s, 'latin1').toString('base64')}")`), map: null };
    },
  };
}

export default defineConfig({ base: './', plugins: [plainTextWasm(), viteSingleFile(), hamishVoice()], build: { target: 'es2020', chunkSizeWarningLimit: 4000 } });
