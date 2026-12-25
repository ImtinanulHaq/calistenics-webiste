const scheme = matchMedia('(prefers-color-scheme: dark)')
function applyTheme() {
  const saved = localStorage.getItem('theme') || 'System'
  document.documentElement.dataset.theme =
    saved === 'System' ? (scheme.matches ? 'Dark' : 'Light') : saved
}
scheme.addEventListener('change', applyTheme)
window.addEventListener('theme', applyTheme)
applyTheme()
