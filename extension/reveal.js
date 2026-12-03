const translationReveal = (() => {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const pending = CSS.highlights && typeof Highlight === "function" ? new Highlight() : null;
  const animations = new Map();
  const segmenter = pending ? new Intl.Segmenter("zh-Hans", { granularity: "grapheme" }) : null;
  let frame = 0;

  function finish(output) {
    const animation = animations.get(output);
    if (!animation) return;
    pending.delete(animation.range);
    animations.delete(output);
    if (frame && !animations.size) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  function finishAll() {
    pending?.clear();
    animations.clear();
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function tick(now) {
    frame = 0;
    for (const [output, { node, range, offsets, start, duration }] of animations) {
      const index = Math.floor((now - start) * (offsets.length - 1) / duration);
      if (!output.isConnected || index >= offsets.length - 1) {
        finish(output);
      } else if (index > 0 && offsets[index] > range.startOffset) {
        range.setStart(node, offsets[index]);
      }
    }
    if (animations.size) frame = requestAnimationFrame(tick);
  }

  function write(output, text, animate) {
    const shown = animations.get(output)?.range.startOffset ?? output.textContent.length;
    finish(output);
    output.textContent = text;
    if (!pending || !animate || motion.matches || shown >= text.length) return;

    const offsets = Array.from(segmenter.segment(text.slice(shown)), ({ index, segment }) =>
      shown + index + segment.length
    );
    if (offsets.length < 2) return;

    const node = output.firstChild;
    const range = new Range();
    range.setStart(node, offsets[0]);
    range.setEnd(node, text.length);
    const duration = Math.min(700, (offsets.length - 1) * 15);
    animations.set(output, { node, range, offsets, duration, start: performance.now() });
    CSS.highlights.set("qingyi-unrevealed", pending);
    pending.add(range);
    if (!frame) frame = requestAnimationFrame(tick);
  }

  motion.addEventListener("change", (event) => {
    if (event.matches) finishAll();
  });

  return { write, finish, finishAll };
})();
