const crypto = require('crypto');

const reduce = (n) => { n = Math.abs(Math.trunc(n)); return n === 0 ? 0 : 1 + (n - 1) % 9; };
const digitSum = (s) => [...String(s)].filter(c => c >= '0' && c <= '9').reduce((a, c) => a + +c, 0);
const TH = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
const GI = ['เสาหินเงิน', 'เสาหินทอง', 'เสาหินทองแดง', 'เสาหินน้ำเงิน', 'เสาหินเขียว', 'เสาหินทอง',
            'เสาหินทองแดงเข้ม', 'เสาหินเงินอมฟ้า', 'เสาหินทองอมน้ำตาล'];

function parseBirth(s) {
  const p = String(s).trim().split(/[-\/.]/).map(Number);
  if (p.length < 2 || p.some(Number.isNaN)) throw new Error(`วันเกิดอ่านไม่ได้: ${s} (ใช้ 1989-08-16 หรือ 16/08/2532)`);
  let [d, m, y] = p[0] > 31 ? [p[2], p[1], p[0]] : [p[0], p[1], p[2] || 0];
  if (y > 2400) y -= 543;
  else if (y < 100) y += y > 40 ? 1900 : 2000;
  if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1900)) throw new Error(`วันเกิดไม่ถูกต้อง: ${s} (ใช้ 1989-08-16 หรือ 16/08/2532)`);
  return { d, m, y };
}

function lifeNumber(bd) {
  return reduce(digitSum(bd.d) + digitSum(bd.m));
}

const CUT = [21, 20, 22, 21, 22, 22, 24, 24, 24, 24, 23, 22];
const BEGIN = ['กุมภ์', 'มีน', 'เมษ', 'เมถุน', 'พฤษภ', 'กรกฎ', 'สิงห์', 'กันย์', 'ตุลย์', 'พิจิก', 'ธนู', 'มกร'];

function zodiac(bd) {
  const i = bd.m - 1;
  return bd.d >= CUT[i] ? BEGIN[i] : BEGIN[(i + 11) % 12];
}

function dayNumber(life, date) {
  return reduce(life + date.getDate() + (date.getMonth() + 1) + date.getFullYear());
}

function weekFrom(life, start) {
  const out = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const n = dayNumber(life, dt);
    out.push({ date: `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`,
               day: TH[dt.getDay()], num: n, symbol: GI[n - 1] });
  }
  return out;
}

const bd = parseBirth(process.argv[2] || '1989-08-16');
const life = lifeNumber(bd);
const today = new Date();
const head = weekFrom(life, today)[0];
const pad = (n) => String(n).padStart(2, '0');

console.log(`birth        ${pad(bd.d)}/${pad(bd.m)}/${bd.y}   ราศี ${zodiac(bd)}`);
console.log(`life number  ${life}  (${GI[life - 1]})   = reduce(digitSum(${bd.d}) + digitSum(${bd.m}))`);
console.log(`today        ${head.date} ${head.day}   number ${head.num} (${head.symbol})`);
console.log('');
for (const r of weekFrom(life, today)) {
  console.log(`  ${r.date}  ${r.day.padEnd(9)}  ${r.num}  ${r.symbol}`);
}
console.log('');
console.log(`random roll  ${1 + crypto.randomInt(9)}  <- crypto.randomInt, /dev/urandom`);
console.log('หมายเหตุ: ตัวเลขทั้งหมดคำนวณจากสูตร ไม่มีข้อมูลผลหวยอยู่ในเครื่อง และคำนวณล่วงหน้าไม่ได้');

// time: real 2026-12-16T04:04:06.161Z  |  warped 2026-12-16T04:04:30.819Z (+00:00:16.443)  |  5.0x  |  saved 16.443s  |  real 00:00:08.221  |  modelled 00:00:24.664  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
