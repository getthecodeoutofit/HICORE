const classic = document.getElementById('classic')
const useClassic =
  new URLSearchParams(location.search).has('classic') ||
  /^#(home|sites|customers|lab|costs|savings|data|units|mechs|cal$|m-[a-z]{3}-\d{4}$)/i.test(location.hash)
try {
  if (useClassic) {
    classic.replaceWith(classic.content)
    for (const name of ['globe-data', 'globe', 'rig', 'api', 'app', 'archive']) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script')
        script.src = 'js/' + name + '.js'
        script.onload = resolve
        script.onerror = reject
        document.body.append(script)
      })
    }
  } else {
    classic.remove()
    const css = document.createElement('link')
    css.rel = 'stylesheet'
    css.href = 'js/workspace.css'
    document.head.append(css)
    await import('./workspace.js')
  }
} catch (err) {
  document.body.innerHTML =
    '<main><h1>HICORE</h1><p>Workspace unavailable. Check the connection, then reload.</p><a href="./?classic=1#today">Open classic dashboard</a></main>'
  console.error(err)
}
