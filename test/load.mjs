import fs from 'fs';
import { makeGoogle } from '../src/demo/gas.js';
export function load(hooks) {
  const env = makeGoogle(hooks), names = Object.keys(env.g);
  const src = fs.readFileSync(new URL('../server/Code.gs', import.meta.url), 'utf8');
  const s = new Function(...names, src + '\nreturn {doPost,doGet,hourly,daily,sign_,verify_,mul_,G_,big_,sha_,bytes32_,addMonths_,vapid_};')(...names.map((k) => env.g[k]));
  const call = (a, o = {}) => JSON.parse(s.doPost({ postData: { contents: JSON.stringify({ a, ...o }) } }).s);
  return { ...env, s, call };
}
