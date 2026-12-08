// Runs before the page is drawn, so nobody sees a flash of the wrong theme.
// It is a separate file because the security rules in _headers allow no inline scripts.
{
  const page = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    // Without this, cards and buttons fade slowly while the rest of the page changes at once.
    page.dataset.switching = "";
    page.dataset.theme = localStorage.getItem("theme") ?? (system.matches ? "dark" : "light");
    void getComputedStyle(page).color;
    delete page.dataset.switching;
  };
  apply();
  system.addEventListener("change", apply);
  addEventListener("storage", apply);
}
