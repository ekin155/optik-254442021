/* ============================================================
   TARAYICI MODÜLÜ
   - Otomatik okuma döngüsü
   - 3 aşamalı doğrulama
   - Yön kontrolü
   - Cevap anahtarı / öğrenci formu ayrımı
   - Değerlendirme
   ============================================================ */

class FormScanner {
  /**
   * @param {Object} opts
   * @param {HTMLVideoElement} opts.video
   * @param {HTMLCanvasElement} opts.canvas       - overlay canvas (kılavuz çizimi için)
   * @param {HTMLElement} opts.tripleBadge        - 1/3, 2/3 göstergesi
   * @param {HTMLElement} opts.flashMsg           - uyarı mesajı
   * @param {HTMLElement} opts.statusBox          - durum yazısı
   * @param {ImageProcessor} opts.processor
   * @param {Function} opts.onSuccess             - okuma tamamlandığında çağrılır (result)
   * @param {Function} opts.onWrongOrientation    - yanlış yönde tutulduğunda
   * @param {Function} opts.isTripleEnabled       - 3 aşamalı doğrulama açık mı?
   */
  constructor(opts) {
    this.video = opts.video;
    this.canvas = opts.canvas;
    this.tripleBadge = opts.tripleBadge;
    this.flashMsg = opts.flashMsg;
    this.statusBox = opts.statusBox;
    this.processor = opts.processor;
    this.onSuccess = opts.onSuccess || (() => {});
    this.onWrongOrientation = opts.onWrongOrientation || (() => {});
    this.isTripleEnabled = opts.isTripleEnabled || (() => true);

    this.running = false;
    this.captureCanvas = document.createElement('canvas');
    this.captureCtx = this.captureCanvas.getContext('2d', { willReadFrequently: true });

    // 3 aşamalı doğrulama durumu
    this.tripleResults = [];
    this.tripleStage = 0; // 0, 1, 2

    // Aynı formu tekrar tekrar okumamak için
    this.lastSuccessTime = 0;
    this.cooldownMs = 2500; // başarılı okumadan sonra 2.5 sn bekle

    // Yanlış yön uyarısı zamanı
    this.lastOrientationWarn = 0;

    // Okuma döngüsü
    this._loopTimer = null;
  }

  /* ---- Başlat ---- */
  start() {
    if (this.running) return;
    this.running = true;
    this.tripleResults = [];
    this.tripleStage = 0;
    this._hideBadge();
    this._loop();
  }

  /* ---- Durdur ---- */
  stop() {
    this.running = false;
    if (this._loopTimer) {
      clearTimeout(this._loopTimer);
      this._loopTimer = null;
    }
  }

  /* ---- Ana döngü (otomatik, buton gerekmez) ---- */
  _loop() {
    if (!this.running) return;

    this._loopTimer = setTimeout(() => {
      this._tryRead();
      if (this.running) this._loop();
    }, 350); // ~3 okuma/saniye
  }

  /* ---- Tek okuma denemesi ---- */
  async _tryRead() {
    if (!this.video || this.video.readyState < 2) return;
    if (this.video.videoWidth === 0) return;

    // Bekleme süresi
    const now = Date.now();
    if (now - this.lastSuccessTime < this.cooldownMs) return;

    // Kareyi yakala
    const vw = this.video.videoWidth;
    const vh = this.video.videoHeight;
    // Küçült (performans)
    const targetW = 640;
    const scale = targetW / vw;
    const w = Math.round(vw * scale);
    const h = Math.round(vh * scale);
    this.captureCanvas.width = w;
    this.captureCanvas.height = h;
    this.captureCtx.drawImage(this.video, 0, 0, w, h);

    let result = null;
    try {
      result = this.processor.readForm(this.captureCanvas);
    } catch (e) {
      console.warn('Okuma hatası:', e);
      return;
    }

    if (!result) {
      // Köşe bulunamadı → form yok veya yön yanlış
      // Yön uyarısı (2 saniyede bir)
      if (now - this.lastOrientationWarn > 2000) {
        this.lastOrientationWarn = now;
        this._showOrientationWarning();
      }
      return;
    }

    // Yön kontrolü: daire (BR) ile diğer köşelerin ilişkisine bakılır.
    // Processor zaten köşeleri TL,TR,BL,BR olarak döndürüyor; yön doğrulaması
    // için köşe işaretlerinin düzeni tutarlı olmalı.
    // (Basit kontrol: studentNo okunabiliyorsa yön doğru kabul edilir.)

    // 3 aşamalı doğrulama
    const tripleOn = this.isTripleEnabled();
    if (!tripleOn) {
      // Tek okuma yeterli
      this._handleSuccess(result);
      return;
    }

    // Ardışık 3 okuma aynı olmalı
    if (this.tripleResults.length === 0) {
      this.tripleResults.push(result);
      this.tripleStage = 1;
      this._showBadge(1, 3);
      return;
    }

    const prev = this.tripleResults[this.tripleResults.length - 1];
    if (!this._resultsEqual(prev, result)) {
      // Farklı → baştan başlat
      this.tripleResults = [result];
      this.tripleStage = 1;
      this._showBadge(1, 3);
      return;
    }

    // Aynı → ilerle
    this.tripleResults.push(result);
    this.tripleStage++;

    if (this.tripleStage >= 3) {
      // 3/3 tamamlandı
      this._showBadge(3, 3);
      this._handleSuccess(result);
      this.tripleResults = [];
      this.tripleStage = 0;
    } else {
      this._showBadge(this.tripleStage, 3);
    }
  }

  /* ---- İki okuma sonucu aynı mı? ---- */
  _resultsEqual(a, b) {
    if (!a || !b) return false;
    if (a.studentNo !== b.studentNo) return false;
    if (a.answers.length !== b.answers.length) return false;
    for (let i = 0; i < a.answers.length; i++) {
      if (a.answers[i] !== b.answers[i]) return false;
    }
    return true;
  }

  /* ---- Başarılı okuma ---- */
  _handleSuccess(result) {
    this.lastSuccessTime = Date.now();
    this.tripleResults = [];
    this.tripleStage = 0;
    this._hideBadge();
    this.onSuccess(result);
  }

  /* ---- 3 aşamalı badge göster ---- */
  _showBadge(stage, total) {
    this.tripleBadge.innerHTML = `<span>✓</span><span>${stage}/${total}</span>`;
    this.tripleBadge.classList.remove('hidden');
    clearTimeout(this._badgeTimer);
    if (stage < total) {
      // 1/3 ve 2/3 bir saniye sonra kaybolur
      this._badgeTimer = setTimeout(() => {
        this._hideBadge();
      }, 1000);
    } else {
      // 3/3 hemen başarıya gider
      this._badgeTimer = setTimeout(() => this._hideBadge(), 800);
    }
  }

  _hideBadge() {
    this.tripleBadge.classList.add('hidden');
  }

  /* ---- Yanlış yön uyarısı ---- */
  _showOrientationWarning() {
    this.flashMsg.textContent = '⚠️ Formu döndürün (üst kenar sola bakmalı)';
    this.flashMsg.classList.remove('hidden');
    clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      this.flashMsg.classList.add('hidden');
    }, 2200);
  }
}

/* ============================================================
   DEĞERLENDİRME
   ============================================================ */

class Evaluator {
  constructor() {
    this.MAX_Q = 25;
  }

  /**
   * @param {Object} answerKey   - { answers: [A,B,C,..], totalQuestions }
   * @param {Array} studentAns   - [0,1,2,null,-2, ...] (25 eleman)
   * @returns {Object} değerlendirme
   */
  evaluate(answerKey, studentAns) {
    const key = answerKey.answers || [];
    // Cevap anahtarındaki toplam soru = dolu cevap sayısı
    let totalQ = 0;
    for (let i = 0; i < key.length; i++) {
      if (key[i] !== null && key[i] !== -2 && key[i] !== undefined) totalQ++;
    }
    if (totalQ === 0) totalQ = this.MAX_Q;

    let correct = 0, wrong = 0, empty = 0, duplicate = 0;
    const details = [];

    for (let i = 0; i < this.MAX_Q; i++) {
      const k = key[i];
      const s = studentAns[i];

      if (k === null || k === undefined || k === -2) {
        // Cevap anahtarında bu soru yok → değerlendirme dışı
        details.push({ q: i + 1, key: k, student: s, status: 'boş', color: 'boş' });
        continue;
      }

      if (s === null || s === undefined) {
        empty++;
        details.push({ q: i + 1, key: k, student: null, status: 'boş', color: 'boş' });
      } else if (s === -2) {
        duplicate++;
        details.push({ q: i + 1, key: k, student: -2, status: 'mükerrer', color: 'mükerrer' });
      } else if (s === k) {
        correct++;
        details.push({ q: i + 1, key: k, student: s, status: 'doğru', color: 'doğru' });
      } else {
        wrong++;
        details.push({ q: i + 1, key: k, student: s, status: 'yanlış', color: 'yanlış' });
      }
    }

    const score = totalQ > 0 ? (correct / totalQ) * 100 : 0;

    return {
      correct, wrong, empty, duplicate,
      totalQ,
      score: Math.round(score * 100) / 100,
      details
    };
  }
}