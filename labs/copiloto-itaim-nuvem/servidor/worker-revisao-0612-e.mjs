import app from './worker-session-r101-vigente.mjs';
import {retryNavigation} from './agora-reconexao-r2-20261205.mjs';
export default {async fetch(request,env,ctx){return retryNavigation(request,await app.fetch(request,env,ctx));}};
