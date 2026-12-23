/* ============================================================
   KAMERA + FENER KONTROLÜ
   ============================================================ */

class CameraController {
  constructor(videoEl, flashBtn, flashMsgEl) {
    this.video = videoEl;
    this.flashBtn = flashBtn;
    this.flashMsg = flashMsgEl;
    this.stream = null;
    this.track = null;
    this.flashOn = false;
    this.flashSupported = false;
    this._msgTimer = null;

    this.flashBtn.addEventListener('click', () => this.toggleFlash());
  }

  async start() {
    if (this.stream) return true;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.showFlashMsg('Tarayıcı kamera API\'sini desteklemiyor');
      return false;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 1280 }
        },
        audio: false
      });

      this.video.srcObject = this.stream;
      await this.video.play();

      this.track = this.stream.getVideoTracks()[0];

      // Fener desteğini kontrol et
      try {
        const caps = this.track.getCapabilities ? this.track.getCapabilities() : {};
        this.flashSupported = !!caps.torch;
      } catch { this.flashSupported = false; }

      if (!this.flashSupported) {
        this.showFlashMsg('Bu cihaz fener kontrolünü desteklemiyor');
      }
      return true;

    } catch (err) {
      console.error('Kamera hatası:', err);
      let msg = 'Kamera izni gerekli';
      if (err.name === 'NotAllowedError') msg = 'Kamera izni reddedildi. Ayarlardan izin verin.';
      else if (err.name === 'NotFoundError') msg = 'Kamera bulunamadı';
      else if (err.name === 'NotReadableError') msg = 'Kamera başka uygulama tarafından kullanılıyor';
      this.showFlashMsg(msg);
      return false;
    }
  }

  stop() {
    if (this.track) {
      try { this.track.stop(); } catch {}
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
    }
    this.stream = null;
    this.track = null;
    this.flashOn = false;
    this.flashBtn.classList.remove('on');
  }

  async toggleFlash() {
    if (!this.flashSupported) {
      this.showFlashMsg('Bu cihaz fener kontrolünü desteklemiyor');
      return;
    }
    try {
      this.flashOn = !this.flashOn;
      await this.track.applyConstraints({
        advanced: [{ torch: this.flashOn }]
      });
      this.flashBtn.classList.toggle('on', this.flashOn);
    } catch (e) {
      console.error('Fener hatası:', e);
      this.showFlashMsg('Fener kullanılamadı');
      this.flashOn = false;
      this.flashBtn.classList.remove('on');
    }
  }

  showFlashMsg(msg) {
    this.flashMsg.textContent = msg;
    this.flashMsg.classList.remove('hidden');
    clearTimeout(this._msgTimer);
    this._msgTimer = setTimeout(() => {
      this.flashMsg.classList.add('hidden');
    }, 2500);
  }

  isActive() {
    return this.stream !== null;
  }
}