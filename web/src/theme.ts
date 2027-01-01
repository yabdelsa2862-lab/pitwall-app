export type Theme = "auto" | "light" | "dark";
const dark = matchMedia("(prefers-color-scheme: dark)");
export const getTheme = () => (localStorage.getItem("theme") as Theme | null) ?? "auto";
export function applyTheme(t: Theme = getTheme()) {
  document.documentElement.dataset.theme = t === "auto" ? (dark.matches ? "dark" : "light") : t;
}
export function setTheme(t: Theme) { localStorage.setItem("theme", t); applyTheme(t); }
dark.addEventListener("change", () => applyTheme());
