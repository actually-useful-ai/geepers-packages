/**
 * TextScramble — Glitchy text animation effect
 *
 * Scrambles characters during text transitions with randomized timing.
 * Each character independently transitions from old to new through random
 * intermediate characters.
 *
 * @example
 * ```ts
 * import { TextScramble } from '@lukeslp/text-scramble';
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
export declare class TextScramble {
    private el;
    private chars;
    private queue;
    private frame;
    private frameRequest;
    private resolve;
    /**
     * @param el - The HTML element whose text will be animated
     * @param chars - Character set to use for scramble effect (default: glitch characters)
     */
    constructor(el: HTMLElement, chars?: string);
    /**
     * Animate the text transition from current content to new text.
     * Returns a promise that resolves when the animation completes.
     */
    setText(newText: string): Promise<void>;
    private update;
    private randomChar;
}
export default TextScramble;
