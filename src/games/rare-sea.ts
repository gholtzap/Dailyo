import { designValue, designDuration, reducedMotion } from "../design.js";

// This is presentation, not game state. Restoring a result paints its final depth;
// it never replays an answer or awards points. A new dive cancels the old reveal.
type SeaView = {
  phase: string;
  depth: number;
  answer?: string;
  points?: number;
};
export class RareSea {
  readonly canvas = document.createElement("canvas");
  private context: CanvasRenderingContext2D;
  private submarine = new Image();
  private happy = new Image();
  private ocean = new Image();
  private view: SeaView = { phase: "ready", depth: 0 };
  private depth = 0;
  private startDepth = 0;
  private start = 0;
  private frame = 0;
  private lastPaint = 0;
  private finish: (() => void) | null = null;
  private width = 1;
  private height = 1;
  private colors: Record<string, string> = {};
  private fontBody: string;
  private fontAnswer: string;
  private diveDuration: number;
  private audio: AudioContext | undefined;
  private audible = false;
  private resize: ResizeObserver;
  constructor(host: HTMLElement) {
    const family = designValue("--font-sans");
    this.fontBody = `${designValue("--font-weight-body")} ${designValue("--font-size-12")} ${family}`;
    this.fontAnswer = `${designValue("--font-weight-bold")} ${designValue("--font-size-18")} ${family}`;
    this.diveDuration = designDuration("--duration-dive");
    this.canvas.className = "rare-ocean";
    this.canvas.setAttribute("aria-hidden", "true");
    this.context = this.canvas.getContext("2d")!;
    host.prepend(this.canvas);
    const paints = {
      water: "--ocean-water",
      deep: "--ocean-deep",
      ink: "--ocean-ink",
      glow: "--ocean-glow",
      mist: "--ocean-mist",
      coral: "--ocean-coral",
      gold: "--accent",
      white: "--ink",
    } as const;
    for (const [key, token] of Object.entries(paints))
      this.colors[key] = designValue(token, host);
    this.submarine.onload = () => this.paint(performance.now());
    this.submarine.src = "/assets/oddfish/submarine.webp";
    this.happy.onload = () => this.paint(performance.now());
    this.happy.src = "/assets/oddfish/submarine-happy.webp";
    this.ocean.onload = () => this.paint(performance.now());
    this.ocean.src = "/assets/oddfish/ocean.webp";
    this.resize = new ResizeObserver(() => this.size());
    this.resize.observe(host);
    this.size();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancelAnimationFrame(this.frame);
      else this.animate(performance.now());
    });
    reducedMotion().addEventListener("change", () => {
      if (reducedMotion().matches && this.start) {
        this.start = 0;
        this.depth = this.view.depth;
        const finish = this.finish;
        this.finish = null;
        finish?.();
      }
      this.animate(performance.now());
    });
    this.animate(performance.now());
  }
  private size() {
    const bounds = this.canvas.parentElement!.getBoundingClientRect();
    this.width = bounds.width;
    this.height = bounds.height;
    const ratio = Math.min(devicePixelRatio, 2);
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.paint(performance.now());
  }
  set(view: SeaView, reveal = false, landed?: () => void) {
    this.finish = null;
    this.startDepth = this.depth;
    this.view = view;
    this.start = reveal && !reducedMotion().matches ? performance.now() : 0;
    if (this.start) this.finish = landed ?? null;
    else {
      this.depth = view.depth;
      landed?.();
    }
    this.animate(performance.now());
  }
  sound(on: boolean) {
    this.audible = on;
    if (on) {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    }
  }
  private note(
    frequency: number,
    at: number,
    duration: number,
    volume: number,
  ) {
    if (!this.audible || !this.audio) return;
    const t = this.audio.currentTime + at;
    const voice = this.audio.createOscillator(),
      gain = this.audio.createGain();
    voice.type = "sine";
    voice.frequency.setValueAtTime(frequency, t);
    voice.frequency.exponentialRampToValueAtTime(
      frequency * 0.65,
      t + duration,
    );
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    voice.connect(gain).connect(this.audio.destination);
    voice.start(t);
    voice.stop(t + duration + 0.03);
  }
  cast() {
    this.note(420, 0, 0.2, 0.06);
    this.note(160, 0.06, 0.3, 0.04);
  }
  private animate = (time: number) => {
    cancelAnimationFrame(this.frame);
    if (document.hidden) return;
    if (this.start) {
      const progress = Math.min(1, (time - this.start) / this.diveDuration);
      const eased =
        progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
      this.depth =
        this.startDepth + (this.view.depth - this.startDepth) * eased;
      if (progress === 1) {
        this.start = 0;
        const finish = this.finish;
        this.finish = null;
        [260, 330, this.view.points === 100 ? 660 : 390].forEach((n, i) =>
          this.note(n, i * 0.09, 0.3, 0.035),
        );
        finish?.();
      }
    }
    if (time - this.lastPaint > 32 || reducedMotion().matches) {
      this.paint(time);
      this.lastPaint = time;
    }
    if (!reducedMotion().matches || this.start)
      this.frame = requestAnimationFrame(this.animate);
  };
  private paint(time: number) {
    const c = this.context,
      w = this.width,
      h = this.height,
      colors = this.colors;
    if (!colors.water) return;
    const t = reducedMotion().matches ? 0 : time / 1000;
    c.clearRect(0, 0, w, h);
    const water = c.createLinearGradient(0, 0, 0, h);
    water.addColorStop(0, colors.water);
    water.addColorStop(1, colors.deep);
    c.fillStyle = water;
    c.fillRect(0, 0, w, h);
    // Painted scenery moves past the viewport with the actual accumulated score.
    if (this.ocean.complete && this.ocean.naturalWidth) {
      const imageWidth = w;
      const imageHeight = Math.max(
        (imageWidth * this.ocean.naturalHeight) / this.ocean.naturalWidth,
        h * 1.45,
      );
      const offset =
        Math.max(0, imageHeight - h) * Math.min(1, this.depth / 7000);
      c.drawImage(
        this.ocean,
        (w - imageWidth) / 2,
        -offset,
        imageWidth,
        imageHeight,
      );
    }
    const glow = c.createRadialGradient(
      w * 0.5,
      h * 0.48,
      0,
      w * 0.5,
      h * 0.48,
      w * 0.55,
    );
    glow.addColorStop(0, colors.glow);
    glow.addColorStop(1, colors.deep);
    c.globalAlpha = 0.13;
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    c.globalAlpha = 1;
    // A cinematic vignette keeps the HUD and cockpit readable over every depth.
    for (const [from, to] of [
      [0, h * 0.38],
      [h, h * 0.62],
    ]) {
      const shade = c.createLinearGradient(0, from, 0, to);
      shade.addColorStop(0, colors.ink);
      shade.addColorStop(1, `${colors.ink}00`);
      c.globalAlpha = 0.68;
      c.fillStyle = shade;
      c.fillRect(0, Math.min(from, to), w, Math.abs(to - from));
    }
    c.globalAlpha = 1;
    // Small schools and dust give a sense of scale, without competing with text.
    for (let i = 0; i < 42; i++) {
      const x = (((i * 97.3 + Math.sin(t * 0.14 + i) * 8) % w) + w) % w;
      const y =
        (((i * 137.7 - this.depth * (0.018 + (i % 4) * 0.007) - t * 3) % h) +
          h) %
        h;
      c.globalAlpha = 0.1 + (i % 4) * 0.06;
      c.fillStyle = colors.mist;
      c.beginPath();
      c.arc(x, y, i % 5 === 0 ? 2 : 0.8, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    const wide = w > 700;
    const ready = this.view.phase === "ready",
      feedback = this.view.phase === "feedback",
      complete = this.view.phase === "complete";
    const subY = h * (ready ? 0.52 : complete ? 0.58 : feedback ? 0.6 : 0.53);
    // Depth marks scroll rather than simply replacing a number in a card.
    const scaleX = w - (wide ? 55 : 18),
      step = h / 4;
    c.strokeStyle = colors.mist;
    c.fillStyle = colors.mist;
    c.font = this.fontBody;
    const base = Math.floor(this.depth / 250) * 250;
    c.textAlign = "right";
    c.globalAlpha = 0.45;
    for (let i = -4; i < 5; i++) {
      const value = base + i * 250;
      if (value < 0) continue;
      const y = subY + ((value - this.depth) / 250) * step;
      c.beginPath();
      c.moveTo(scaleX - 8, y);
      c.lineTo(scaleX + 7, y);
      c.stroke();
      if (wide) c.fillText(`${value.toLocaleString()}m`, scaleX - 14, y + 4);
    }
    c.globalAlpha = 1;
    c.fillStyle = colors.gold;
    c.beginPath();
    c.moveTo(scaleX + 5, subY);
    c.lineTo(scaleX + 14, subY - 5);
    c.lineTo(scaleX + 14, subY + 5);
    c.closePath();
    c.fill();
    const subSize =
      Math.min(wide ? 260 : 205, w * 0.54) * (feedback || complete ? 0.95 : 1);
    const subX = w * (wide ? 0.5 : 0.48);
    const wobble = Math.sin(t * 1.35) * 4;
    // A soft headlamp looks into the surrounding world, anchored to the hull.
    const beam = c.createRadialGradient(
      subX - subSize * 0.4,
      subY,
      0,
      subX - subSize * 0.7,
      subY,
      subSize * 1.2,
    );
    beam.addColorStop(0, colors.gold);
    beam.addColorStop(1, colors.deep);
    c.globalAlpha = 0.1;
    c.fillStyle = beam;
    c.beginPath();
    c.moveTo(subX - subSize * 0.3, subY - 10);
    c.lineTo(subX - subSize * 1.8, subY - 110);
    c.lineTo(subX - subSize * 1.8, subY + 110);
    c.closePath();
    c.fill();
    c.globalAlpha = 1;
    const sprite =
      !this.start &&
      ((feedback && (this.view.points ?? 0) >= 75) ||
        (complete && this.depth > 0)) &&
      this.happy.complete &&
      this.happy.naturalWidth
        ? this.happy
        : this.submarine;
    if (sprite.complete && sprite.naturalWidth) {
      c.save();
      c.translate(subX, subY + wobble);
      c.rotate(Math.sin(t * 0.8) * 0.025 + (this.start ? 0.12 : 0));
      c.drawImage(sprite, -subSize / 2, -subSize / 2, subSize, subSize);
      c.restore();
    }
    // Bubble trail speeds up only while the submarine is descending.
    for (let i = 0; i < 8; i++) {
      const progress = (t * (this.start ? 0.7 : 0.13) + i * 0.14) % 1;
      c.globalAlpha = (1 - progress) * 0.35;
      c.strokeStyle = colors.mist;
      c.beginPath();
      c.arc(
        subX + subSize * 0.45 + Math.sin(i + t) * 10,
        subY - progress * subSize - 10,
        2 + (i % 3) * 2,
        0,
        Math.PI * 2,
      );
      c.stroke();
    }
    c.globalAlpha = 1;
    if (this.start && this.view.answer) {
      c.save();
      c.translate(subX, subY - subSize * 0.7);
      c.rotate(Math.sin(t * 5) * 0.04);
      c.font = this.fontAnswer;
      c.textAlign = "center";
      c.fillStyle = colors.gold;
      c.fillText(this.view.answer, 0, 0, w * 0.7);
      c.restore();
    }
    const output = document.querySelector("#rare-depth");
    const depthText = `${Math.round(this.depth).toLocaleString()}m`;
    if (output && output.textContent !== depthText)
      output.textContent = depthText;
  }
}
