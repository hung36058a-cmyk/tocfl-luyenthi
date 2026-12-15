export const THEME_KEY = "tocfl:theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

export const themeScript = `(() => {
  let preference;
  try { preference = localStorage.getItem(${JSON.stringify(THEME_KEY)}); } catch {}
  const dark = preference === "dark" || (preference !== "light" && matchMedia(${JSON.stringify(DARK_QUERY)}).matches);
  document.documentElement.classList.toggle("dark", dark);
})();`;
