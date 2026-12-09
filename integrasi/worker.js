// Adaptor Cloudflare Workers: kunci mitra dipasang sebagai secret (wrangler secret put AVELA_API_KEY, dst).
// Handler dibuat sekali per isolate supaya cache di memori tetap terpakai antar permintaan.
import { buatHandler } from './src/handler.js';

let handler;
export default {
  fetch(request, env) {
    handler ||= buatHandler(env);
    return handler(request);
  },
};
