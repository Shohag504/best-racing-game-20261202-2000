// Input: keyboard state plus mouse clicks, kept in one place so the game
// loop never touches the DOM directly.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.clicks = [];
    this.pressed = new Set(); // keys pressed since last poll
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.key.toLowerCase());
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.clicks.push({
        x: (e.clientX - rect.left) * (canvas.width / rect.width),
        y: (e.clientY - rect.top) * (canvas.height / rect.height),
      });
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  /** True once for a key pressed since the last frame; consumed on read. */
  wasPressed(name) {
    const hit = this.pressed.has(name);
    if (hit) this.pressed.delete(name);
    return hit;
  }

  /** Driving input for the player car: steer -1..1, throttle/brake 0/1. */
  driving() {
    const steer = (this.down('arrowleft', 'a') ? -1 : 0) + (this.down('arrowright', 'd') ? 1 : 0);
    return {
      steer,
      throttle: this.down('arrowup', 'w') ? 1 : 0,
      brake: this.down('arrowdown', 's') ? 1 : 0,
    };
  }

  /** Clicks since the last frame, in canvas coordinates. */
  takeClicks() {
    const out = this.clicks;
    this.clicks = [];
    return out;
  }

  endFrame() {
    this.pressed.clear();
  }
}
