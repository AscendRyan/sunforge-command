export class PlaceholderAudio {
  private context: AudioContext | undefined;
  private muted = false;
  private volume = 0.16;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
  }

  cue(kind: "alert" | "ready" | "attack" | "select"): void {
    if (this.muted) {
      return;
    }
    const context = this.context ?? new AudioContext();
    this.context = context;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const frequency =
      kind === "alert" ? 220 : kind === "ready" ? 520 : kind === "attack" ? 160 : 360;
    oscillator.frequency.value = frequency;
    oscillator.type = kind === "alert" ? "sawtooth" : "square";
    gain.gain.value = this.volume;
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.08);
  }
}
