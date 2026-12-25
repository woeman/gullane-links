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

export default defineConfig({ base: './', plugins: [viteSingleFile(), hamishVoice()], build: { target: 'es2020', chunkSizeWarningLimit: 4000 } });
