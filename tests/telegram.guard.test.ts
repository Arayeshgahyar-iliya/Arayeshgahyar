import assert from 'node:assert/strict';
import test from 'node:test';
import {
  validateName, validatePhone, validateAddress, validateFreeText,
  validateSearch, validateDiscountInput, validateReceiptText,
  sanitizeReceiptImage, riskScore,
} from '../api/src/routes/telegram/guard';

test('bot guard: junk/spam inputs rejected, Persian normalized', () => {
  assert.equal(validateName('علی رضایی').ok, true);
  assert.equal(validateName('اااااااا').ok, false);
  assert.equal(validateName('http://spam.example').ok, false);
  assert.equal(validatePhone('۰۹۱۷۰۰۰۰۰۰۱').ok, true);
  assert.equal(validatePhone('09111111111').ok, false);
  assert.equal(validateAddress('شیراز، خیابان قصردشت، پلاک ۱۲، واحد ۳، کد پستی ۷۱۳۴۸۱۳۴۵۶').ok, true);
  assert.equal(validateAddress('تهران تهران تهران 1111111111').ok, false);
  assert.equal(validateAddress('شیراز خیابان قصردشت پلاک ۱۲').ok, false); // no postal
  assert.equal(validateFreeText('سلام، سفارشم کی می‌رسد؟', 5, 2000, 'پیام').ok, true);
  assert.equal(validateFreeText('خرید کنید www.spam.example', 5, 2000, 'پیام').ok, false);
  assert.equal(validateSearch('كارت به كارت').ok, true);
  assert.deepEqual(validateDiscountInput(' یلدا۱۲۳ '), { ok: false, message: 'کد تخفیف معتبر نیست؛ همان کد را بدون فاصله اضافی بفرستید.' });
  assert.equal(validateDiscountInput(' yalda ۱۲۳ ').ok, true); // forgiving digits/spaces/case
  assert.equal(validateReceiptText('پیگیری ۱۲۳۴۵۶۷۸۹').ok, true);
  assert.equal(validateReceiptText('پرداخت کردم').ok, false);
  assert.ok(riskScore({ burst: true, duplicate: true }) > riskScore({ newAccount: true }));
});

function jpeg(width = 200, height = 200, trailing = false): Uint8Array {
  const head = [0xff,0xd8, 0xff,0xe1,0,10, ...Array(8).fill(0x45), // EXIF APP1
    0xff,0xc0,0,17,8,(height>>8)&255,height&255,(width>>8)&255,width&255,3,
    1,0x22,0, 2,0x11,1, 3,0x11,1,
    0xff,0xda,0,12,3, 1,0,2,0x11,3,0x11,0,0x3f,0];
  const extra = trailing ? 30 : 0;
  const body = new Uint8Array(1600 + extra); body.set(head); body.fill(0x11, head.length, 1598);
  body[1598] = 0xff; body[1599] = 0xd9;
  if (trailing) body.set(new TextEncoder().encode('<script>alert(1)</script>'), 1600);
  return body;
}

test('receipt image: only genuine png/jpg/webp by content, renamed, metadata stripped', () => {
  const ok = sanitizeReceiptImage(jpeg());
  assert.ok(ok); assert.equal(ok.mime, 'image/jpeg');
  assert.match(ok.filename, /^receipt-[0-9a-f]{32}\.jpg$/);
  assert.ok(ok.bytes.length < 1600); // EXIF segment removed
  // Fake image (PDF / executable / script renamed .jpg) rejected.
  assert.equal(sanitizeReceiptImage(new TextEncoder().encode('%PDF-1.4 ' + 'x'.repeat(2000))), null);
  assert.equal(sanitizeReceiptImage(new Uint8Array([0x4d,0x5a, ...Array(2000).fill(0)])), null);
  assert.equal(sanitizeReceiptImage(jpeg(200, 200, true)), null); // appended payload
  assert.equal(sanitizeReceiptImage(jpeg(20, 20)), null); // too small
  assert.equal(sanitizeReceiptImage(jpeg(9000, 9000)), null); // pixel bomb
});

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { secureCode, generateUniqueCode, claimNextProductSku } from '../api/src/codes';

test('automatic codes: unique, unguessable, readable, concurrent-safe', async () => {
  const codes = Array.from({ length: 5000 }, () => secureCode('ORD'));
  assert.equal(new Set(codes).size, 5000);
  assert.match(codes[0], /^ORD-[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/);

  const sqlite = new DatabaseSync(':memory:');
  const dir = path.resolve(process.cwd(), 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort())
    sqlite.exec(fs.readFileSync(path.join(dir, f), 'utf-8'));
  sqlite.exec(`INSERT INTO products (id, slug, name, category, price, sku, supply_type, commission_rate, seller_name, description, stock_qty, is_active)
    VALUES ('p-old','p-old','قدیمی','ابزار',1000,'AY-1005','warehouse',0,'انبار','توضیح',1,1)`);
  const db = {
    prepare: (q: string) => ({
      bind: (...v: unknown[]) => ({
        first: async () => sqlite.prepare(q).get(...(v as never[])) ?? null,
        all: async () => ({ results: sqlite.prepare(q).all(...(v as never[])) }),
        run: async () => ({ meta: { changes: Number(sqlite.prepare(q).run(...(v as never[])).changes) } }),
      }),
      first: async () => sqlite.prepare(q).get() ?? null,
      all: async () => ({ results: sqlite.prepare(q).all() }),
      run: async () => ({ meta: { changes: Number(sqlite.prepare(q).run().changes) } }),
    }),
  } as never;
  // 100 parallel SKU claims: all distinct, above existing AY-1005.
  const skus = await Promise.all(Array.from({ length: 100 }, () => claimNextProductSku(db)));
  assert.equal(new Set(skus).size, 100);
  assert.ok(skus.every((s) => /^AY-\d+$/.test(s) && Number(s.slice(3)) > 1005));
  const orders = await Promise.all(Array.from({ length: 100 },
    () => generateUniqueCode(db, 'store_orders.order_code', 'ORD')));
  assert.equal(new Set(orders).size, 100);
});
