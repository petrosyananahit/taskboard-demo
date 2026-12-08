// Runs before the page is drawn, so nobody sees a flash of the wrong theme.
// It is a separate file because the security rules in _headers allow no inline scripts.
{
  const system = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    document.documentElement.dataset.theme = localStorage.getItem("theme") ?? (system.matches ? "dark" : "light");
  };
  apply();
  system.addEventListener("change", apply);
  addEventListener("storage", apply);
}
