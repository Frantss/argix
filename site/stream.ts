function chunks(block: Element) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const ranges: Range[] = [];
  const code = block.matches("pre,.cm-line");
  let words = 0;
  let range = new Range();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const match of (node.nodeValue ?? "").matchAll(/\S+/g)) {
      if (!words) range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      words++;
      if (
        code ||
        words >= [2, 4, 3][ranges.length % 3] ||
        /[.,:;!?]$/.test(match[0])
      ) {
        ranges.push(range);
        range = new Range();
        words = 0;
      }
    }
  }
  if (words) ranges.push(range);
  return ranges;
}

export function stream(screen: HTMLElement, duration = 400) {
  if (!CSS.highlights || matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;
  const { top, bottom } = screen.getBoundingClientRect();
  const steps: (Range | HTMLElement)[] = [];
  const hidden = new Highlight();
  for (const block of screen.querySelectorAll<HTMLElement>(
    "p, pre, .cm-line, #menu > *, #presets > button",
  )) {
    const rect = block.getBoundingClientRect();
    if (!rect.height || rect.top >= bottom || rect.bottom <= top) continue;
    if (block.matches("button,a")) {
      block.classList.add("stream-pending");
      steps.push(block);
    } else {
      for (const range of chunks(block)) {
        hidden.add(range);
        steps.push(range);
      }
    }
  }
  if (!steps.length) return;
  CSS.highlights.set("stream-pending", hidden);
  const cursor = document.createElement("span");
  cursor.className = "stream-cursor";
  cursor.setAttribute("aria-hidden", "true");
  document.body.append(cursor);
  const controller = new AbortController();
  let frame = 0;
  let index = 0;
  const deadline = window.setTimeout(finish, duration);
  function finish() {
    if (controller.signal.aborted) return;
    clearTimeout(deadline);
    cancelAnimationFrame(frame);
    controller.abort();
    cursor.remove();
    if (CSS.highlights.get("stream-pending") === hidden)
      CSS.highlights.delete("stream-pending");
    for (const step of steps)
      if (step instanceof HTMLElement) step.classList.remove("stream-pending");
  }
  for (const event of ["keydown", "pointerdown", "wheel", "input", "resize"]) {
    window.addEventListener(event, finish, {
      capture: true,
      passive: true,
      signal: controller.signal,
    });
  }
  const start = performance.now();
  function advance() {
    const elapsed = performance.now() - start;
    if (elapsed >= duration || !screen.isConnected) return finish();
    const count = Math.floor((elapsed / duration) * steps.length) + 1;
    if (count > index) {
      while (index < count) {
        const step = steps[index++];
        if (step instanceof Range) hidden.delete(step);
        else step.classList.remove("stream-pending");
      }
      const last = steps[index - 1];
      const edge =
        last instanceof Range ? last : (last.lastElementChild ?? last);
      const rects = edge.getClientRects();
      const rect = rects[rects.length - 1];
      cursor.hidden =
        !rect ||
        rect.top < top ||
        rect.bottom > bottom ||
        rect.right > innerWidth - 12;
      if (!cursor.hidden)
        cursor.style.transform = `translate(${rect.right + 1}px, ${rect.top + rect.height / 2}px) translateY(-50%)`;
    }
    frame = requestAnimationFrame(advance);
  }
  advance();
  return finish;
}
