import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/index.css", "utf8");
const colors = (block: string) => Object.fromEntries([...block.matchAll(/--color-([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
const light = colors(css.match(/@theme \{[^}]+\}/)![0]);
const dark = colors(css.match(/:root\[data-theme="dark"\] \{[^}]+\}/)![0]);

const brightness = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [brightness(a), brightness(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};

// Text needs 4.5, borders of fields and colored marks need 3 (WCAG AA).
const TEXT = [
  ...["ink", "muted"].flatMap((text) => ["page", "surface", "sunken"].map((back) => [text, back])),
  ["ink", "accent-soft"], ["ink", "avatar"], ["accent", "surface"], ["accent-dark", "accent-soft"], ["accent", "page"], ["alert", "surface"], ["alert", "alert-soft"],
  ["on-fill", "accent"], ["on-fill", "accent-dark"], ["on-fill", "alert"], ["surface", "ink"],
];
const MARKS = ["control", "label-green", "label-blue", "label-amber", "label-rose", "label-violet", "label-slate"].map((mark) => [mark, "surface"]);

test("the dark theme sets every color of the light theme", () => {
  expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
});

test.each([["light", light], ["dark", dark]])("%s theme: text and marks are easy to see", (_name, theme) => {
  const weak = [...TEXT.map((p) => [...p, 4.5] as const), ...MARKS.map((p) => [...p, 3] as const)]
    .map(([a, b, min]) => ({ pair: `${a} on ${b}`, value: contrast(theme[a as string]!, theme[b as string]!), min: min as number }))
    .filter((c) => c.value < c.min);
  expect(weak).toEqual([]);
});
