/** Yeni sipariş geldiğinde kısa bir "ding" çalar (ses dosyası gerekmez). */
export function playNewOrderSound() {
  try {
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    [0, 0.25].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = i === 0 ? 880 : 1175;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.4, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.25);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    // Tarayıcı ses çalmaya izin vermiyorsa sessizce geç
  }
}
