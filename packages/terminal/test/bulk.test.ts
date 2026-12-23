import { expect, test } from "vite-plus/test";
import { terminal } from "../src/memory.js";

const options = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry", disabled: true },
  { value: "avocado", label: "Avocado" },
  { value: "date", label: "Date" },
];

const many = Array.from({ length: 40 }, (_, i) => ({
  value: i,
  label: `Item ${i}`,
  disabled: i % 10 === 5,
}));

async function run<T>(
  keys: string[],
  config: {
    options: readonly { value: T; label: string; disabled?: boolean }[];
    initial?: readonly T[];
    searchable?: boolean;
  },
) {
  const term = terminal({ keys, colors: false });
  const result = await term.multiselect("Pick", config);
  if (!result.success) throw Error(result.reason);
  return result.data;
}
test("a selects every enabled option, n clears, i inverts", async () => {
  expect(await run(["a", "\r"], { options, searchable: false })).toEqual([
    "apple",
    "banana",
    "avocado",
    "date",
  ]);
  expect(await run(["a", "n", "\r"], { options, searchable: false })).toEqual(
    [],
  );
  expect(await run([" ", "i", "\r"], { options, searchable: false })).toEqual([
    "banana",
    "avocado",
    "date",
  ]);
});

test("shortcuts cover offscreen items and skip disabled ones", async () => {
  const enabled = many.filter((o) => !o.disabled).map((o) => o.value);
  const all = await run(["a", "\r"], {
    options: many,
    searchable: false,
  });
  expect([...all].sort((a, b) => a - b)).toEqual(enabled);
  const inverted = await run([" ", "i", "\r"], {
    options: many,
    searchable: false,
  });
  expect(inverted).not.toContain(0);
  expect(inverted).toContain(39);
  expect(inverted.every((v) => v % 10 !== 5)).toBe(true);
  expect(inverted).toHaveLength(enabled.length - 1);
});

test("ordinary letters search when the prompt is searchable", async () => {
  expect(
    await run(["b", "a", "n", " ", "\r"], { options, searchable: true }),
  ).toEqual(["banana"]);
  expect(
    await run(["a", "v", " ", "\r"], { options, searchable: true }),
  ).toEqual(["avocado"]);
});

test("ctrl shortcuts affect only current matches and preserve the rest", async () => {
  expect(
    await run(["a", "v", "\x01", "\r"], {
      options,
      searchable: true,
      initial: ["date"],
    }),
  ).toEqual(["date", "avocado"]);
  expect(
    await run(["d", "a", "\x01", "\r"], {
      options,
      searchable: true,
      initial: ["apple"],
    }),
  ).toEqual(["apple", "date"]);
  expect(
    await run(["d", "a", "\x0e", "\r"], {
      options,
      searchable: true,
      initial: ["apple", "date"],
    }),
  ).toEqual(["apple"]);
  expect(
    await run(["a", "v", "\x12", "\r"], {
      options,
      searchable: true,
      initial: ["avocado", "banana"],
    }),
  ).toEqual(["banana"]);
  expect(
    await run(["a", "p", "\x12", "\r"], {
      options,
      searchable: true,
      initial: ["banana"],
    }),
  ).toEqual(["banana", "apple"]);
});

test("ctrl shortcuts skip disabled matches", async () => {
  expect(
    await run(["c", "h", "\x01", "\r"], { options, searchable: true }),
  ).toEqual([]);
  expect(await run(["\x01", "\r"], { options, searchable: true })).toEqual([
    "apple",
    "banana",
    "avocado",
    "date",
  ]);
});
test("a bulk action waits for the latest provider results", async () => {
  const term = terminal({ keys: ["a", "v", "\x01", "\r"], colors: false });
  const result = await term.multiselect("Pick", {
    options: async (query) => options.filter((o) => o.value.startsWith(query)),
  });
  expect(result).toEqual({ success: true, data: ["avocado"] });
});
