/* ============================================================
   GÖRÜNTÜ İŞLEME MODÜLÜ
   Gri tonlama → Otsu eşikleme → Bağlantılı bileşen analizi
   → Köşe işaretleri → Homografi (perspektif düzeltme)
   → Baloncuk doluluk analizi
   ============================================================ */

class ImageProcessor {
  constructor() {
    // Düzeltilmiş formun hedef boyutu (A4 dikey oranı)
        // Köşe işaretleri arasındaki gerçek A4 ölçüsü: 175mm x 262mm
      this.NORM_W = 700;   // 175mm * 4
    this.NORM_H = 1048;  // 262mm * 4

    // Standart form.html yerleşimine göre normalize koordinatlar (0-1 arası)
    // ⚠️ form.html'deki gerçek yerleşime göre bu değerleri ayarlayın!

    // Standart form.html yerleşimine göre normalize koordinatlar (0-1 arası)
    // Form: A4 210mm x 297mm
    this.LAYOUT = {
      // 4 köşe işareti (TL, TR, BL = kare, BR = daire)
      corners: {
        TL: { x: 17.5 / 210, y: 17.5 / 297 },   // 0.0833, 0.0589
        TR: { x: 192.5 / 210, y: 17.5 / 297 },  // 0.9167, 0.0589
        BL: { x: 17.5 / 210, y: 279.5 / 297 },  // 0.0833, 0.9411
        BR: { x: 192.5 / 210, y: 279.5 / 297 }  // 0.9167, 0.9411
      },
      // Öğrenci numarası: 9 hane (satır), 0-9 baloncuk (sütun)
      studentNo: {
        startX: 60 / 210,       // 0.2857
        startY: 62 / 297,       // 0.2088
        colGap: 10 / 210,       // 0.0476
        rowGap: 8 / 297,        // 0.0269
        bubbleW: 7 / 210,       // 0.0333
        bubbleH: 7 / 297        // 0.0236
      },
      // Cevaplar: 25 soru, 3 sütun, 5 seçenek
      answers: {
        startX: 31 / 210,       // 0.1476 (1. sorunun A'sı)
        startY: 145 / 297,      // 0.4882 (1. sorunun A'sı)
        colGap: 9 / 210,        // 0.0429 (A-E arası)
        rowGap: 13 / 297,       // 0.0438 (sorular arası)
        bubbleW: 6.5 / 210,     // 0.0310
        bubbleH: 6.5 / 297      // 0.0219
      }
    };
  }
  /* ---- 1. GRI TONLAMA ---- */
  toGrayscale(imageData) {
    const { data, width, height } = imageData;
    const gray = new Uint8ClampedArray(width * height);
    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      gray[j] = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) | 0;
    }
    return { gray, width, height };
  }

  /* ---- 2. OTSU EŞİKLEME ---- */
  otsuThreshold(gray) {
    const hist = new Array(256).fill(0);
    for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
    const total = gray.length;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, max = 0, th = 0;
    for (let i = 0; i < 256; i++) {
      wB += hist[i];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += i * hist[i];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const v = wB * wF * (mB - mF) * (mB - mF);
      if (v > max) { max = v; th = i; }
    }
    return th;
  }

  /* ---- 3. İKİLİ EŞİKLEME ---- */
  toBinary(gray, th) {
    const bin = new Uint8Array(gray.length);
    for (let i = 0; i < gray.length; i++) {
      bin[i] = gray[i] < th ? 1 : 0; // 1 = siyah, 0 = beyaz
    }
    return bin;
  }

  /* ---- 4. BAĞLANTILI BİLEŞEN ANALİZİ ---- */
  connectedComponents(bin, w, h) {
    const labels = new Int32Array(w * h).fill(-1);
    const comps = [];
    const stack = [];
    let lab = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (bin[i] === 1 && labels[i] === -1) {
          stack.push([x, y]);
          labels[i] = lab;
          let minX = x, maxX = x, minY = y, maxY = y, area = 0, sx = 0, sy = 0;
          while (stack.length) {
            const [cx, cy] = stack.pop();
            area++;
            sx += cx; sy += cy;
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;
            // 4-komşuluk
            const nb = [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]];
            for (const [nx, ny] of nb) {
              if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
                const ni = ny * w + nx;
                if (bin[ni] === 1 && labels[ni] === -1) {
                  labels[ni] = lab;
                  stack.push([nx, ny]);
                }
              }
            }
          }
          comps.push({
            label: lab, area,
            minX, maxX, minY, maxY,
            cx: sx / area, cy: sy / area,
            w: maxX - minX + 1,
            h: maxY - minY + 1
          });
          lab++;
        }
      }
    }
    return { comps, labels };
  }

  /* ---- 5. KÖŞE İŞARETLERİNİ BULMA ---- */
  findCornerMarkers(comps, w, h) {
    const minS = Math.min(w, h) * 0.025;
    const maxS = Math.min(w, h) * 0.12;

    // İçi boş kare/daire adayları: bbox büyük, alan küçük
    const cands = comps.filter((c) => {
      if (c.w < minS || c.h < minS) return false;
      if (c.w > maxS || c.h > maxS) return false;
      const ar = c.w / c.h;
      if (ar < 0.7 || ar > 1.4) return false;
      const fill = c.area / (c.w * c.h);
      return fill > 0.05 && fill < 0.5;
    });

    if (cands.length < 4) return null;

    // Görüntünün 4 köşesine en yakın 4 adayı seç
    const targets = [
      { x: 0, y: 0, n: 'TL' },
      { x: w, y: 0, n: 'TR' },
      { x: 0, y: h, n: 'BL' },
      { x: w, y: h, n: 'BR' }
    ];
    const result = {};
    for (const t of targets) {
      let best = null, bd = Infinity;
      for (const c of cands) {
        const d = Math.hypot(c.cx - t.x, c.cy - t.y);
        if (d < bd) { bd = d; best = c; }
      }
      if (!best) return null;
      result[t.n] = { x: best.cx, y: best.cy };
    }
    return result;
  }

  /* ---- 6. HOMOGRAFİ HESABI (4 nokta → 3x3 matris) ---- */
  computeHomography(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const { x, y } = src[i];
      const { x: X, y: Y } = dst[i];
      A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); b.push(X);
      A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); b.push(Y);
    }
    const h = this.solveLinear(A, b);
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }

  solveLinear(A, b) {
    const n = b.length;
    for (let i = 0; i < n; i++) {
      // Kısmi pivoting
      let maxRow = i;
      for (let r = i + 1; r < n; r++) {
        if (Math.abs(A[r][i]) > Math.abs(A[maxRow][i])) maxRow = r;
      }
      [A[i], A[maxRow]] = [A[maxRow], A[i]];
      [b[i], b[maxRow]] = [b[maxRow], b[i]];
      const piv = A[i][i] || 1e-9;
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const f = A[r][i] / piv;
        for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
        b[r] -= f * b[i];
      }
    }
    return b.map((v, i) => v / (A[i][i] || 1e-9));
  }

  applyH(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return {
      x: (H[0] * x + H[1] * y + H[2]) / w,
      y: (H[3] * x + H[4] * y + H[5]) / w
    };
  }

  /* ---- 7. PERSPEKTİF DÜZELTME (Warp) ---- */
  warpPerspective(srcCanvas, corners) {
    const W = this.NORM_W, Hh = this.NORM_H;
    const out = document.createElement('canvas');
    out.width = W; out.height = Hh;
    const octx = out.getContext('2d');
    const sctx = srcCanvas.getContext('2d');
    const sw = srcCanvas.width, sh = srcCanvas.height;
    const srcData = sctx.getImageData(0, 0, sw, sh).data;

    // src = köşe noktaları (video), dst = formun tamamı üzerindeki köşe konumları
    const src = [corners.TL, corners.TR, corners.BR, corners.BL];
    const dst = [
      { x: (17.5 / 210) * W, y: (17.5 / 297) * Hh },   // TL
      { x: (192.5 / 210) * W, y: (17.5 / 297) * Hh },  // TR
      { x: (192.5 / 210) * W, y: (279.5 / 297) * Hh }, // BR
      { x: (17.5 / 210) * W, y: (279.5 / 297) * Hh }   // BL
    ];
    // Ters yön: düzeltilmiş form pikselinden video pikseline
    const Hinv = this.computeHomography(dst, src);

    const outData = octx.createImageData(W, Hh);
    for (let y = 0; y < Hh; y++) {
      for (let x = 0; x < W; x++) {
        const p = this.applyH(Hinv, x, y);
        const sx = Math.round(p.x), sy = Math.round(p.y);
        if (sx < 0 || sx >= sw || sy < 0 || sy >= sh) continue;
        const si = (sy * sw + sx) * 4;
        const di = (y * W + x) * 4;
        outData.data[di]     = srcData[si];
        outData.data[di + 1] = srcData[si + 1];
        outData.data[di + 2] = srcData[si + 2];
        outData.data[di + 3] = 255;
      }
    }
    octx.putImageData(outData, 0, 0);
    return out;
  }

  /* ---- 8. BALONCUK DOLULUK ANALİZİ ---- */
  measureBubbleDensity(gray, w, h, cx, cy, bw, bh) {
    const x0 = Math.max(0, Math.round(cx - bw / 2));
    const x1 = Math.min(w - 1, Math.round(cx + bw / 2));
    const y0 = Math.max(0, Math.round(cy - bh / 2));
    const y1 = Math.min(h - 1, Math.round(cy + bh / 2));

    let darkCount = 0, total = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        total++;
        if (gray[y * w + x] < 128) darkCount++;
      }
    }
    return total > 0 ? darkCount / total : 0;
  }

  /* ---- 9. ÖĞRENCİ NUMARASI OKUMA ---- */
  readStudentNo(gray, w, h) {
    const L = this.LAYOUT.studentNo;
    const digits = [];
    for (let d = 0; d < 9; d++) {
      // Bu hane için 10 baloncuk (0-9)
      // Yerleşim: hane başına sütun grubu (10 sütun) → satır = hane, sütun = rakam
      let bestVal = -1, bestDigit = -1;
      const densities = [];
      for (let v = 0; v < 10; v++) {
        // Sütun: d * 10 + v
        const col = d * 10 + v;
        const cx = (L.startX + col * L.colGap) * w;
        const cy = (L.startY + d * L.rowGap) * h;
        const bw = L.bubbleW * w;
        const bh = L.bubbleH * h;
        const dens = this.measureBubbleDensity(gray, w, h, cx, cy, bw, bh);
        densities.push(dens);
        if (dens > bestVal) { bestVal = dens; bestDigit = v; }
      }
      // En yüksek doluluk 0.30'dan fazlaysa o rakam işaretli
      digits.push(bestVal > 0.30 ? bestDigit : -1);
    }

    // Tüm haneler -1 ise okunamadı
    if (digits.every((d) => d === -1)) return null;
    // Eksik hane varsa yine de string'e çevir (bilinmeyen = 0)
    let str = '';
    for (const d of digits) str += d === -1 ? '0' : String(d);
    return str;
  }

  /* ---- 10. CEVAPLARI OKUMA ---- */
  readAnswers(gray, w, h) {
    const L = this.LAYOUT.answers;
    const answers = new Array(25).fill(null);
    const colStartsMM = [25, 82.5, 140];

    for (let q = 0; q < 25; q++) {
      const col = Math.floor(q / 10);
      const row = q % 10;
      if (col === 2 && row > 4) continue;

      const startXMM = colStartsMM[col] + 6;
      const startYMM = 145 + row * 13;

      const marked = [];
      for (let o = 0; o < 5; o++) {
              // Köşe işaretleri arasındaki alana göre
                const cx = ((startXMM + o * 9) / 210) * w;
        const cy = (startYMM / 297) * h;
        const bw = L.bubbleW * w;
        const bh = L.bubbleH * h;
        const dens = this.measureBubbleDensity(gray, w, h, cx, cy, bw, bh);
       
     if (dens > 0.08) marked.push(o);
      }

      if (marked.length === 0) answers[q] = null;
      else if (marked.length === 1) answers[q] = marked[0];
      else answers[q] = -2;
    }
    return answers;
  }

  /* ---- 11. TAM OKUMA PIPELINE ---- */
  /**
   * Verilen video/canvas'tan formu okur.
   * @param {HTMLCanvasElement} captureCanvas - Kameradan alınan kare
   * @returns {Object|null} { studentNo, answers } veya null (okunamadı)
   */
    readForm(captureCanvas) {
    const w = captureCanvas.width;
    const h = captureCanvas.height;
    const ctx = captureCanvas.getContext('2d');
    const imageData = ctx.getImageData(0, 0, w, h);

    // 1) Gri
    const { gray } = this.toGrayscale(imageData);

    // 2) Eşikle
    const th = this.otsuThreshold(gray);
    const bin = this.toBinary(gray, th);

    // 3) Bağlantılı bileşenler
    const { comps } = this.connectedComponents(bin, w, h);

    // 4) Köşe işaretleri
    const corners = this.findCornerMarkers(comps, w, h);
    if (!corners) return null;

    // 5) Perspektif düzelt
    const warped = this.warpPerspective(captureCanvas, corners);
    const wctx = warped.getContext('2d');
    const wImg = wctx.getImageData(0, 0, warped.width, warped.height);
    const { gray: wGray } = this.toGrayscale(wImg);

    // 6) Öğrenci no ve cevaplar
    const studentNo = this.readStudentNo(wGray, warped.width, warped.height);
    const answers = this.readAnswers(wGray, warped.width, warped.height);

    if (!studentNo) return null;

    return { studentNo, answers, corners };
  }
}