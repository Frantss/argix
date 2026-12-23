import { describe, expect, test } from "vite-plus/test";
import {
  bold,
  box,
  divider,
  indent,
  list,
  red,
  render,
  table,
  text,
  truncate,
  underline,
  width,
  wrap,
} from "../src/text.js";

const colored = (value: Parameters<typeof render>[0]) =>
  render(value, { colors: true });

describe("text", () => {
  test("variadic and tagged forms accept numbers and styled values", () => {
    expect(render(text("a", 1, bold("b")))).toBe("a1b");
    expect(render(text`n=${2} ${red("x")}`)).toBe("n=2 x");
  });

  test("render is plain by default and styled on request", () => {
    expect(render(bold("hi"))).toBe("hi");
    expect(colored(bold("hi"))).toBe("\x1b[1mhi\x1b[0m");
  });

  test("nested styles are restored after an inner style closes", () => {
    expect(colored(bold(text("a", red("b"), "c")))).toBe(
      "\x1b[1ma\x1b[31mb\x1b[0m\x1b[1mc\x1b[0m",
    );
  });
});

describe("width", () => {
  test("counts wide, combining and emoji graphemes", () => {
    expect(width("abc")).toBe(3);
    expect(width("日本")).toBe(4);
    expect(width("e\u0301")).toBe(1);
    expect(width("👍🏽")).toBe(2);
    expect(width("👨‍👩‍👧")).toBe(2);
    expect(width("🇫🇷")).toBe(2);
    expect(width(bold("ab\nabcd"))).toBe(4);
  });
});

describe("truncate", () => {
  test("keeps short text and cuts long text with a marker", () => {
    expect(render(truncate("abc", 3))).toBe("abc");
    expect(render(truncate("abcdef", 4))).toBe("abc…");
    expect(render(truncate("日本語", 4))).toBe("日…");
  });

  test("preserves styles", () => {
    expect(colored(truncate(bold("abcdef"), 3))).toBe("\x1b[1mab\x1b[0m…");
  });

  test("does not split graphemes", () => {
    expect(render(truncate("e\u0301e\u0301e\u0301", 2, ""))).toBe(
      "e\u0301e\u0301",
    );
  });
});

describe("wrap", () => {
  test("wraps at word boundaries and breaks long words", () => {
    expect(render(wrap("aa bb cc", 5))).toBe("aa bb\ncc");
    expect(render(wrap("abcdefg", 3))).toBe("abc\ndef\ng");
    expect(render(wrap("日本 語", 4))).toBe("日本\n語");
  });

  test("keeps styles on every line", () => {
    expect(colored(wrap(bold("aa bb"), 2))).toBe(
      "\x1b[1maa\x1b[0m\n\x1b[1mbb\x1b[0m",
    );
  });
});

describe("layout", () => {
  test("indent skips empty lines", () => {
    expect(render(indent("a\n\nb"))).toBe("  a\n\n  b");
    expect(render(indent("a", 4))).toBe("    a");
  });

  test("list bullets items and aligns continuation lines", () => {
    expect(render(list(["a", "b\nc"]))).toBe("• a\n• b\n  c");
  });

  test("table aligns by display width", () => {
    expect(
      render(
        table([
          ["name", "id"],
          ["日本", "1"],
        ]),
      ),
    ).toBe("name  id\n日本  1");
  });

  test("box and divider", () => {
    expect(render(box(underline("ab\nc")))).toBe(
      "┌────┐\n│ ab │\n│ c  │\n└────┘",
    );
    expect(render(divider(3))).toBe("───");
  });
});
