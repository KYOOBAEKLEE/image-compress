// 사진 용량 줄이기 — 순수 계산 로직(브라우저·Node 공용). node img.js 로 자체검사.
// 1KB를 1,000바이트로 본다: 1,024 기준으로 검사하는 곳에서도 그대로 통과한다.
var KB = 1000;

// 긴 변이 maxSide를 넘으면 비율 유지로 줄인다(키우지는 않는다).
function fitSize(w, h, maxSide) {
  if (!maxSide || Math.max(w, h) <= maxSide) return { w: w, h: h };
  var r = maxSide / Math.max(w, h);
  return { w: Math.max(1, Math.round(w * r)), h: Math.max(1, Math.round(h * r)) };
}

// encode(w,h,q) → Promise<Blob 같은 {size}>. 목표 바이트 이하 중 화질이 가장 높은 결과를 찾는다.
// 최저 화질로도 넘치면 가로·세로를 0.85배씩 줄여 다시 찾는다(최대 12번, 약 14%까지).
async function fitTarget(encode, w, h, target) {
  var cur = { w: w, h: h };
  for (var step = 0; step < 12; step++) {
    var lo = 0.05, hi = 0.95, best = null;
    var top = await encode(cur.w, cur.h, hi);
    if (top.size <= target) return { blob: top, w: cur.w, h: cur.h, q: hi };
    var low = await encode(cur.w, cur.h, lo);
    if (low.size <= target) {
      best = { blob: low, w: cur.w, h: cur.h, q: lo };
      for (var i = 0; i < 7; i++) {
        var mid = (lo + hi) / 2, b = await encode(cur.w, cur.h, mid);
        if (b.size <= target) { lo = mid; best = { blob: b, w: cur.w, h: cur.h, q: mid }; } else hi = mid;
      }
      return best;
    }
    if (cur.w <= 16 || cur.h <= 16) break;
    cur = { w: Math.max(1, Math.round(cur.w * 0.85)), h: Math.max(1, Math.round(cur.h * 0.85)) };
  }
  return null;
}

function fmtBytes(n) {
  if (n < KB) return n + 'B';
  if (n < KB * KB) return (n / KB).toFixed(n < 10 * KB ? 1 : 0) + 'KB';
  return (n / KB / KB).toFixed(2) + 'MB';
}

function outName(name, mime) {
  var ext = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' }[mime] || 'jpg';
  return name.replace(/\.[^.]+$/, '') + '_small.' + ext;
}

if (typeof module !== 'undefined' && require.main === module) {
  var assert = require('assert');
  assert.deepStrictEqual(fitSize(4032, 3024, 1920), { w: 1920, h: 1440 });
  assert.deepStrictEqual(fitSize(3024, 4032, 1920), { w: 1440, h: 1920 });
  assert.deepStrictEqual(fitSize(800, 600, 1920), { w: 800, h: 600 });
  assert.deepStrictEqual(fitSize(800, 600, 0), { w: 800, h: 600 });
  assert.strictEqual(fmtBytes(999), '999B');
  assert.strictEqual(fmtBytes(512000), '512KB');
  assert.strictEqual(fmtBytes(3500000), '3.50MB');
  assert.strictEqual(outName('IMG_0001.HEIC', 'image/jpeg'), 'IMG_0001_small.jpg');
  // 가짜 인코더: 용량 = 픽셀 수 × (0.05 + 화질) × 0.5 바이트 (화질·크기에 단조 증가)
  var calls = 0, enc = function (w, h, q) { calls++; return Promise.resolve({ size: Math.round(w * h * (0.05 + q) * 0.5) }); };
  (async function () {
    var r = await fitTarget(enc, 4032, 3024, 500 * KB);  // 화질만으론 안 돼 크기를 줄여야 하는 경우
    assert(r && r.blob.size <= 500 * KB && r.w < 4032 && Math.abs(r.w / r.h - 4 / 3) < 0.01, JSON.stringify(r));
    var s = await fitTarget(enc, 1000, 1000, 300 * KB);   // 화질 조정만으로 맞는 경우: 목표에 근접(90% 이상)
    assert(s.w === 1000 && s.blob.size <= 300 * KB && s.blob.size > 270 * KB, JSON.stringify(s));
    var t = await fitTarget(enc, 100, 100, 50 * KB);      // 이미 작으면 최고 화질 그대로
    assert.strictEqual(t.q, 0.95);
    assert.strictEqual(await fitTarget(enc, 4000, 4000, 1), null); // 불가능한 목표
    console.log('img.js 자체검사 통과 (인코딩 호출 ' + calls + '회)');
  })().catch(function (e) { console.error(e); process.exit(1); });
}
