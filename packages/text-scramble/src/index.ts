/**
 * TextScramble: Glitchy text animation effect
 *
 * Scrambles characters during text transitions with randomized timing.
 * Each character independently transitions from old to new through random
 * intermediate characters.
 *
 * @example
 * ```ts
 * import { TextScramble } from '@geepers/text-scramble';
 *
 * const el = document.getElementById('title')!;
 * const scramble = new TextScramble(el);
 *
 * const phrases = ['Hello World', 'Goodbye World', 'Text Scramble'];
 * let counter = 0;
 *
 * async function next() {
 *   await scramble.setText(phrases[counter]);
 *   counter = (counter + 1) % phrases.length;
 *   setTimeout(next, 2000);
 * }
 *
 * next();
 * ```
 */
export class TextScramble {
  private el: HTMLElement;
  private chars: string;
  private queue: Array<{
    from: string;
    to: string;
    start: number;
    end: number;
    char?: string;
  }>;
  private frame: number;
  private frameRequest: number;
  private resolve: (() => void) | null;

  /**
   * @param el - The HTML element whose text will be animated
   * @param chars - Character set to use for scramble effect (default: glitch characters)
   */
  constructor(el: HTMLElement, chars?: string) {
    this.el = el;
    this.chars = chars ?? '!<>-_/[]{}=+*^?#________';
    this.queue = [];
    this.frame = 0;
    this.frameRequest = 0;
    this.resolve = null;
    this.update = this.update.bind(this);
  }

  /**
   * Animate the text transition from current content to new text.
   * Returns a promise that resolves when the animation completes.
   */
  setText(newText: string): Promise<void> {
    const oldText = this.el.innerText;
    const length = Math.max(oldText.length, newText.length);
    const promise = new Promise<void>((res) => (this.resolve = res));

    this.queue = [];
    for (let i = 0; i < length; i++) {
      const from = oldText[i] || '';
      const to = newText[i] || '';
      const start = Math.floor(Math.random() * 80);
      const end = start + Math.floor(Math.random() * 80);
      this.queue.push({ from, to, start, end });
    }

    cancelAnimationFrame(this.frameRequest);
    this.frame = 0;
    this.update();
    return promise;
  }

  private update(): void {
    let output = '';
    let complete = 0;

    for (let i = 0; i < this.queue.length; i++) {
      const { from, to, start, end } = this.queue[i];
      let { char } = this.queue[i];

      if (this.frame >= end) {
        complete++;
        output += this.escapeHtml(to);
      } else if (this.frame >= start) {
        if (!char || Math.random() < 0.28) {
          char = this.randomChar();
          this.queue[i].char = char;
        }
        output += `<span class="dud">${this.escapeHtml(char)}</span>`;
      } else {
        output += this.escapeHtml(from);
      }
    }

    this.el.innerHTML = output;

    if (complete === this.queue.length) {
      this.resolve?.();
    } else {
      this.frameRequest = requestAnimationFrame(this.update);
      this.frame++;
    }
  }

  private randomChar(): string {
    return this.chars[Math.floor(Math.random() * this.chars.length)] ?? '';
  }

  private escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}

export default TextScramble;
