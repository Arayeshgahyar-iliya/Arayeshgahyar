import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const bad = [];
function walk(dir, exts, out=[]) {
  for (const e of fs.readdirSync(dir, {withFileTypes:true})) {
    if (e.name==='node_modules' || e.name==='dist' || e.name==='.git') continue;
    const p=path.join(dir,e.name);
    if (e.isDirectory()) walk(p,exts,out);
    else if (exts.some(x=>e.name.endsWith(x))) out.push(p);
  }
  return out;
}
const frontend = walk(path.join(root,'src'), ['.ts','.tsx','.js','.jsx','.css']);
const secretRe = /(SESSION_PEPPER|TELEGRAM_BOT_TOKEN|TELEGRAM_WEBHOOK_SECRET|EMAIL_WEBHOOK_SECRET|CARD_PAYMENT|BEGIN (RSA |EC )?PRIVATE KEY|sk-[A-Za-z0-9]{20,})/;
const sinkRe = /(dangerouslySetInnerHTML|\beval\s*\(|new Function\s*\()/;
for (const f of frontend) {
  const s=fs.readFileSync(f,'utf8');
  if (secretRe.test(s)) bad.push(`${path.relative(root,f)}: possible secret in frontend`);
  if (sinkRe.test(s)) bad.push(`${path.relative(root,f)}: dangerous HTML/code sink`);
  for (const m of s.matchAll(/https?:\/\/[^\s'"`)<]+/g)) {
    if (m[0].startsWith('http://') && !m[0].includes('localhost') && !m[0].includes('www.w3.org')) {
      bad.push(`${path.relative(root,f)}: insecure http URL ${m[0].slice(0,80)}`);
    }
  }
}
const wf = fs.readFileSync(path.join(root,'.github/workflows/deploy.yml'),'utf8');
if (/permissions:\s*write-all/.test(wf)) bad.push('workflow write-all permission');
if (!wf.includes('npm ci')) bad.push('workflow must use npm ci');
if (!wf.includes('persist-credentials: false')) bad.push('checkout credentials must not persist');
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log(`security check ok (${frontend.length} frontend files)`);
