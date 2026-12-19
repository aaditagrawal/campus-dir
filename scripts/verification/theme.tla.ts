import { parseTheme } from "../../src/lib/theme";

let preference: "dark" | "light" | "system" | "other" | null = null;

export function select(value: "dark" | "light" | "system" | "other" | null) {
  preference = value;
}

export function supportedOrSystem() {
  const expected = preference === "other" || preference === null ? "system" : preference;
  return parseTheme(preference) === expected;
}
