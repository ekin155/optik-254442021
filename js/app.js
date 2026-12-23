/* ============================================================
   ANA UYGULAMA
   ============================================================ */

(function () {
  'use strict';

  /* ---------- MASAÜSTÜ / MOBİL AYRIMI ---------- */
  function isMobileDevice() {
    return true;
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (isMobileDevice()) {
      document.getElementById('desktopNotice').classList.add('hidden');
      document.getElementById('mobileApp').classList.remove('hidden');
      initMobileApp();
    } else {
      document.getElementById('desktopNotice').classList.remove('hidden');
      document.getElementById('mobileApp').classList.add('hidden');
    }
    // Service Worker kaydı
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW kaydı:', e));
    }
  });

  /* ---------- MODAL YÖNETİMİ ---------- */
  const Modal = {
    el: null, box: null, iconEl: null, titleEl: null, msgEl: null,
    inputWrap: null, inputEl: null, actionsEl: null,

    init() {
      this.el = document.getElementById('modalOverlay');
      this.box = document.getElementById('modalBox');
      this.iconEl = document.getElementById('modalIcon');
      this.titleEl = document.getElementById('modalTitle');
      this.msgEl = document.getElementById('modalMessage');
      this.inputWrap = document.getElementById('modalInputWrap');
      this.inputEl = document.getElementById('modalInput');
      this.actionsEl = document.getElementById('modalActions');
    },

    show({ icon = 'ℹ️', title = '', message = '', type = 'info', buttons = [], input = false, inputPlaceholder = '' }) {
      this.box.className = 'modal-box';
      if (type === 'success') this.box.classList.add('success');
      else if (type === 'danger') this.box.classList.add('danger');
      else if (type === 'warning') this.box.classList.add('warning');

      this.iconEl.textContent = icon;
      this.titleEl.textContent = title;
      this.msgEl.textContent = message;

      if (input) {
        this.inputWrap.classList.remove('hidden');
        this.inputEl.value = '';
        this.inputEl.placeholder = inputPlaceholder;
      } else {
        this.inputWrap.classList.add('hidden');
      }

      this.actionsEl.innerHTML = '';
      buttons.forEach((b) => {
        const btn = document.createElement('button');
        btn.className = 'btn ' + (b.className || 'btn-primary');
        btn.textContent = b.label;
        btn.addEventListener('click', () => {
          const val = input ? this.inputEl.value.trim() : undefined;
          this.hide();
          if (b.onClick) b.onClick(val);
        });
        this.actionsEl.appendChild(btn);
      });

      this.el.classList.remove('hidden');
    },

    hide() {
      this.el.classList.add('hidden');
    }
  };

  /* ---------- ANA UYGULAMA ---------- */
  let keyCamera, scanCamera;
  let keyScanner, scanScanner;
  let evaluator;
  let processor;

  function initMobileApp() {
    Modal.init();
    processor = new ImageProcessor();
    evaluator = new Evaluator();

    initTabs();
    initKeyTab();
    initScanTab();
    initResultsTab();
    initTripleVerifySwitch();
    updateKeyUI();
    renderResults();
  }

  /* ---------- SEKMELER ---------- */
  function initTabs() {
    const navBtns = document.querySelectorAll('.nav-btn');
    const tabs = document.querySelectorAll('.tab');

    navBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;

        // Sekme içeriğini değiştir
        navBtns.forEach((b) => b.classList.toggle('active', b === btn));
        tabs.forEach((t) => t.classList.toggle('active', t.id === 'tab-' + target));

        // Kamerayı sekmeye göre aç/kapat
        if (target === 'key') {
          stopScanner(scanScanner, scanCamera);
          startKeyScanner();
        } else if (target === 'scan') {
          stopScanner(keyScanner, keyCamera);
          // Cevap anahtarı yoksa uyarı göster
          if (!STORAGE.getAnswerKey()) {
            Modal.show({
              icon: '⚠️',
              title: 'Cevap Anahtarı Yok',
              message: 'Öğrenci formu okutabilmek için önce cevap anahtarını okutmalısınız.',
              type: 'danger',
              buttons: [{ label: 'Tamam', className: 'btn-danger' }]
            });
            // Anahtara dön
            document.querySelector('.nav-btn[data-tab="key"]').click();
            return;
          }
          startScanScanner();
        } else if (target === 'results') {
          stopScanner(keyScanner, keyCamera);
          stopScanner(scanScanner, scanCamera);
          renderResults();
        }
      });
    });
  }

  /* ---------- ANAHTAR SEKME ---------- */
  function initKeyTab() {
    const video = document.getElementById('keyVideo');
    const flashBtn = document.getElementById('keyFlashBtn');
    const flashMsg = document.getElementById('keyFlashMsg');

    keyCamera = new CameraController(video, flashBtn, flashMsg);

    document.getElementById('deleteKeyBtn').addEventListener('click', () => {
      Modal.show({
        icon: '🗑️',
        title: 'Anahtarı Sil',
        message: 'Cevap anahtarı silinecek. Emin misiniz?',
        type: 'warning',
        buttons: [
          { label: 'İptal', className: 'btn-primary' },
          { label: 'Sil', className: 'btn-danger', onClick: () => {
            STORAGE.deleteAnswerKey();
            updateKeyUI();
            showSuccessPopup('Anahtar silindi');
          }}
        ]
      });
    });
  }

  function updateKeyUI() {
    const key = STORAGE.getAnswerKey();
    const status = document.getElementById('keyStatus');
    const preview = document.getElementById('keyPreview');
    const delBtn = document.getElementById('deleteKeyBtn');

    if (key) {
      status.innerHTML = '✅ Cevap anahtarı yüklü. (' + key.totalQuestions + ' soru)';
      preview.classList.remove('hidden');
      delBtn.classList.remove('hidden');
      preview.innerHTML = '';
      for (let i = 0; i < 25; i++) {
        const a = key.answers[i];
        const el = document.createElement('div');
        el.className = 'key-item';
        let label = '—';
        if (a === null || a === undefined) label = '—';
        else if (a === -2) label = '××';
        else label = ['A', 'B', 'C', 'D', 'E'][a];
        el.innerHTML = `<span class="q">${i + 1}</span><span class="a">${label}</span>`;
        preview.appendChild(el);
      }
    } else {
      status.textContent = 'Cevap anahtarı bekleniyor... (Öğrenci no: 000000000)';
      preview.classList.add('hidden');
      delBtn.classList.add('hidden');
    }
  }

  async function startKeyScanner() {
    const ok = await keyCamera.start();
    if (!ok) return;
    if (!keyScanner) {
      keyScanner = new FormScanner({
        video: document.getElementById('keyVideo'),
        canvas: document.getElementById('keyCanvas'),
        tripleBadge: document.getElementById('keyTripleBadge'),
        flashMsg: document.getElementById('keyFlashMsg'),
        statusBox: document.getElementById('keyStatus'),
        processor: processor,
        isTripleEnabled: () => document.getElementById('tripleVerifySwitch').checked,
        onSuccess: handleKeyRead
      });
    }
    keyScanner.start();
  }

  function handleKeyRead(result) {
    if (result.studentNo !== '000000000') {
      showErrorPopup('Bu form cevap anahtarı değil! Öğrenci no 000000000 olmalı.');
      return;
    }

    // Cevap anahtarını kaydet
    let total = 0;
    for (let i = 0; i < 25; i++) {
      const a = result.answers[i];
      if (a !== null && a !== undefined && a !== -2) total++;
    }

    const keyData = {
      answers: result.answers,
      totalQuestions: total,
      createdAt: Date.now()
    };
    STORAGE.saveAnswerKey(keyData);
    updateKeyUI();
    showSuccessPopup(`Cevap anahtarı kaydedildi! (${total} soru)`);
  }

  /* ---------- ÖĞRENCİ TARAMA SEKME ---------- */
  function initScanTab() {
    const video = document.getElementById('scanVideo');
    const flashBtn = document.getElementById('scanFlashBtn');
    const flashMsg = document.getElementById('scanFlashMsg');
    scanCamera = new CameraController(video, flashBtn, flashMsg);
  }

  async function startScanScanner() {
    const ok = await scanCamera.start();
    if (!ok) return;
    if (!scanScanner) {
      scanScanner = new FormScanner({
        video: document.getElementById('scanVideo'),
        canvas: document.getElementById('scanCanvas'),
        tripleBadge: document.getElementById('scanTripleBadge'),
        flashMsg: document.getElementById('scanFlashMsg'),
        statusBox: document.getElementById('scanStatus'),
        processor: processor,
        isTripleEnabled: () => document.getElementById('tripleVerifySwitch').checked,
        onSuccess: handleStudentRead
      });
    }
    scanScanner.start();
  }

  function handleStudentRead(result) {
    const key = STORAGE.getAnswerKey();
    if (!key) {
      Modal.show({
        icon: '⚠️',
        title: 'Cevap Anahtarı Yok',
        message: 'Önce cevap anahtarını okutmalısınız.',
        type: 'danger',
        buttons: [{ label: 'Tamam', className: 'btn-danger' }]
      });
      return;
    }

    if (result.studentNo === '000000000') {
      showErrorPopup('Bu form cevap anahtarı! Öğrenci formu okutun.');
      return;
    }

    const registeredName = getStudentName(result.studentNo);
    const evalResult = evaluator.evaluate(key, result.answers);

    if (registeredName) {
      // Kayıtlı öğrenci → doğrudan kaydet
      const record = {
        studentNo: result.studentNo,
        name: registeredName,
        answers: result.answers,
        evaluation: evalResult,
        timestamp: Date.now()
      };
      STORAGE.addResult(record);
      showSuccessPopup(`${registeredName} — ${evalResult.score} puan`);
    } else {
      // Kayıtsız → ad gir
      Modal.show({
        icon: '✏️',
        title: 'Öğrenci Kayıtlı Değil',
        message: `Öğrenci no: ${result.studentNo}. Lütfen adını ve soyadını girin.`,
        type: 'info',
        input: true,
        inputPlaceholder: 'Ad Soyad',
        buttons: [
          { label: 'İptal', className: 'btn-danger' },
          { label: 'Kaydet', className: 'btn-primary', onClick: (val) => {
            const name = (val || '').trim() || 'Bilinmeyen';
            const record = {
              studentNo: result.studentNo,
              name: name,
              answers: result.answers,
              evaluation: evalResult,
              timestamp: Date.now()
            };
            STORAGE.addResult(record);
            showSuccessPopup(`${name} — ${evalResult.score} puan`);
          }}
        ]
      });
    }
  }

  /* ---------- SONUÇLAR SEKME ---------- */
  function initResultsTab() {
    document.getElementById('exportCsvBtn').addEventListener('click', exportCsv);
    document.getElementById('clearResultsBtn').addEventListener('click', () => {
      Modal.show({
        icon: '🗑️',
        title: 'Sonuçları Temizle',
        message: 'Tüm sonuçlar silinecek. Cevap anahtarı korunur. Emin misiniz?',
        type: 'warning',
        buttons: [
          { label: 'İptal', className: 'btn-primary' },
          { label: 'Sil', className: 'btn-danger', onClick: () => {
            STORAGE.clearResults();
            renderResults();
            showSuccessPopup('Sonuçlar silindi');
          }}
        ]
      });
    });
  }

  function renderResults() {
    const list = document.getElementById('resultsList');
    const results = STORAGE.getResults();
    if (results.length === 0) {
      list.innerHTML = '<div class="status-box">Henüz sonuç yok.</div>';
      return;
    }
    list.innerHTML = '';
    results.forEach((r) => {
      const card = document.createElement('div');
      card.className = 'result-card';
      const ev = r.evaluation;
      let gridHtml = '';
      ev.details.forEach((d) => {
        let label = d.q + '. ';
        if (d.status === 'boş') label += '—';
        else if (d.status === 'mükerrer') label += '××';
        else label += ['A', 'B', 'C', 'D', 'E'][d.student];
        gridHtml += `<div class="ans ${d.color}">${label}</div>`;
      });
      card.innerHTML = `
        <div class="result-top">
          <div>
            <div class="result-name">${escapeHtml(r.name)}</div>
            <div class="result-no">No: ${r.studentNo}</div>
          </div>
          <div class="result-score">${ev.score}<small>/100</small></div>
        </div>
        <div class="result-stats">
          <div class="stat doğru">✓ ${ev.correct}</div>
          <div class="stat yanlış">✗ ${ev.wrong}</div>
          <div class="stat boş">○ ${ev.empty}</div>
          <div class="stat mükerrer">× ${ev.duplicate}</div>
        </div>
        <div class="answer-grid">${gridHtml}</div>
        <div class="result-actions">
          <button class="link-danger" data-no="${r.studentNo}">Bu sonucu sil</button>
        </div>
      `;
      card.querySelector('.link-danger').addEventListener('click', () => {
        STORAGE.deleteResult(r.studentNo);
        renderResults();
        showSuccessPopup('Sonuç silindi');
      });
      list.appendChild(card);
    });
  }

  function exportCsv() {
    const results = STORAGE.getResults();
    if (results.length === 0) {
      showErrorPopup('Dışa aktarılacak sonuç yok.');
      return;
    }
    const lines = [];
    lines.push('Öğrenci No,Ad Soyad,Puan,Doğru,Yanlış,Boş,Mükerrer');
    results.forEach((r) => {
      const ev = r.evaluation;
      lines.push([
        r.studentNo,
        '"' + r.name.replace(/"/g, '""') + '"',
        ev.score,
        ev.correct, ev.wrong, ev.empty, ev.duplicate
      ].join(','));
    });
    const csv = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'optik_sonuclar_' + Date.now() + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showSuccessPopup('CSV indirildi');
  }

  /* ---------- 3 AŞAMALI DOĞRULAMA SWITCH ---------- */
  function initTripleVerifySwitch() {
    // Varsayılan: işaretli (HTML'de checked)
  }

  /* ---------- POPUP'LAR ---------- */
  function showSuccessPopup(msg) {
    Modal.show({
      icon: '✅',
      title: 'Başarılı',
      message: msg,
      type: 'success',
      buttons: [{ label: 'Tamam', className: 'btn-primary' }]
    });
  }

  function showErrorPopup(msg) {
    Modal.show({
      icon: '⚠️',
      title: 'Hata',
      message: msg,
      type: 'danger',
      buttons: [{ label: 'Tamam', className: 'btn-danger' }]
    });
  }

  function stopScanner(scanner, camera) {
    if (scanner) scanner.stop();
    if (camera) camera.stop();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
  }

})();