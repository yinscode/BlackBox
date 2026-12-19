const $ = (id) => document.getElementById(id),
  fmt = (n) => n.toLocaleString('en-US')
const modes = ['recent', 'rag', 'full'],
  names = ['Short context', 'BM25 RAG', 'Full context'],
  colors = ['#f6a87b', '#b4a4ff', '#c3f475']
const labels = [
  'Separate prototype from release',
  'Locate the current implementation',
  'Check the measured improvement',
  'Qualify the rollout and limits',
]
const keyNames = [
  'Original request',
  'Sandbox prototype',
  'Release merged',
  'Benchmark recorded',
  'Rollout limits',
  'Package migration',
  'Agent handoff',
  'Prototype notes',
  'Proposed rebuild',
  'Review request',
]
let data,
  active = 1,
  keyIds = [],
  timer,
  server = {},
  loading = true,
  prevRun = '',
  pending = false
const bench = () => location.hash === '#benchmark'
const opts = () => [+$('size').value, +$('budget').value, $('layout').value]
const query = () =>
  new URLSearchParams(
    Object.fromEntries(
      ['size', 'budget', 'layout'].map((x, i) => [x, opts()[i]]),
    ),
  )
const current = () => JSON.stringify(opts()) === JSON.stringify(server.options)
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  )
async function get(url, opt) {
  let r = await fetch(url, opt)
  let d = await r.json()
  if (!r.ok) throw Error(d.error || 'Local server unavailable')
  return d
}
function halt() {
  clearInterval(timer)
  timer = null
  $('play').textContent = '▶'
  $('play').ariaLabel = 'Play key events'
}
function update() {
  const b = bench(),
    running = server.status === 'running'
  $('nav-replay').classList.toggle('active', !b)
  $('nav-benchmark').classList.toggle('active', b)
  $('title').textContent = b
    ? 'Compare review methods'
    : 'The feature that already shipped'
  $('subtitle').textContent = b
    ? 'Same agent handoff, same final question. Compare the evidence and each Savant review.'
    : 'An agent wants to rebuild thumbnail reuse. Can the next reviewer find the earlier release?'
  $('go').textContent = b
    ? running
      ? 'Running…'
      : server.ready
        ? 'Run Savant × 3  ↗'
        : 'Connect Savant  ↗'
    : 'Compare methods  →'
  $('status').classList.toggle('ready', server.ready)
  $('status').querySelector('span').textContent = server.ready
    ? 'Key configured'
    : 'Savant setup'
  $('go').disabled = loading || pending || (b && running)
  for (const x of ['size', 'layout', 'budget'])
    $(x).disabled = running || loading || pending
  $('benchmark-view').hidden = !b
  $('replay-view').hidden = b
  if (!data || loading) return
  $('notice').textContent = b
    ? running
      ? 'Savant is processing the synthetic case. The server will finish even if you leave this page.'
      : server.status === 'failed'
        ? 'Run interrupted. Please retry.'
        : !server.ready
          ? 'Local evidence check only. Configure a SubQ key to collect actual model answers.'
          : current()
            ? ''
            : 'Ready to send three synthetic requests to SubQ. Provider charges may apply.'
    : ''
  if (b) {
    halt()
    comparison()
  } else {
    requestAnimationFrame(draw)
  }
}
async function load() {
  halt()
  loading = true
  update()
  $('content').hidden = true
  $('notice').textContent = ''
  $('count').textContent = 'Indexing synthetic archive…'
  try {
    data = await get('/api/preview?' + query())
    const n = data.rows.length
    $('count').textContent =
      fmt(data.methods.full.tokens) + ' tokens · estimated'
    $('seek').max = n
    keyIds = data.marks.concat([n - 3, n - 2, n - 1, n])
    $('keycount').textContent = '10 of ' + fmt(n)
    for (let m of modes) data.methods[m].set = new Set(data.methods[m].events)
    $('timeline').innerHTML = keyIds
      .map(
        (v, i) =>
          '<button class="event" data-jump="' +
          v +
          '"><span class="eventNo">E' +
          v +
          '</span><span>' +
          keyNames[i] +
          '</span></button>',
      )
      .join('')
    $('tracks').innerHTML =
      modes
        .map(
          (m, i) =>
            '<div class="track" style="--tone:' +
            colors[i] +
            '"><div><strong style="color:var(--tone)">' +
            names[i] +
            '</strong><span class="tiny">' +
            fmt(data.methods[m].tokens) +
            ' tokens</span></div><canvas id="' +
            m +
            '" aria-label="' +
            names[i] +
            ' coverage"></canvas><div class="metric"><b>' +
            data.methods[m].coverage.filter(Boolean).length +
            '/4</b><span> checks</span></div></div>',
        )
        .join('') +
      '<div class="axis"><span class="tiny">Event</span><div class="scale">' +
      [1, Math.round(n * 0.25), Math.round(n * 0.5), Math.round(n * 0.75), n]
        .map((k) => '<span>' + fmt(k) + '</span>')
        .join('') +
      '</div></div>'
    for (let m of modes)
      $(m).onclick = (e) => {
        halt()
        let el = $(m)
        let p = e.offsetX / el.clientWidth
        let nearest = keyIds.find(
          (v) => Math.abs((v - 1) / (n - 1) - p) * el.clientWidth < 7,
        )
        jump(nearest || Math.round(p * (n - 1)) + 1)
      }
    $('clues').innerHTML =
      '<div class="panelhead"><h2>Evidence checklist</h2><span class="tiny">4 checks</span></div><div class="pad">' +
      data.checks
        .map(
          (c, i) =>
            '<div class="line"><span>' +
            labels[i] +
            '</span>' +
            c.events
              .map((e) => '<button data-jump="' + e + '">E' + e + '</button>')
              .join('') +
            '</div>',
        )
        .join('') +
      '</div>'
    $('content').hidden = false
    jump(n - 1)
  } catch (e) {
    $('notice').textContent = e.message
    $('count').textContent = 'Unavailable'
    data = null
  } finally {
    loading = false
    update()
  }
}
function jump(v) {
  if (!data) return
  active = Math.max(1, Math.min(v, data.rows.length))
  $('seek').value = active
  $('pos').textContent = fmt(active) + ' / ' + fmt(data.rows.length)
  let row = data.rows[active - 1]
  $('inspect').innerHTML =
    '<div class="panelhead"><h2>Event ' +
    fmt(active) +
    '</h2><span class="tag">' +
    esc(row.actor) +
    '</span></div><div class="pad"><div class="quote">' +
    esc(row.text) +
    '</div><div class="pills">' +
    modes
      .map((k, i) =>
        data.methods[k].set.has(active)
          ? '<span style="color:' + colors[i] + '">✓ ' + names[i] + '</span>'
          : '<span class="absent">– ' + names[i] + '</span>',
      )
      .join('') +
    '</div></div>'
  document
    .querySelectorAll('.event')
    .forEach((el) =>
      el.classList.toggle('selected', Number(el.dataset.jump) === active),
    )
  draw()
}
function draw() {
  if (!data || bench() || $('content').hidden) return
  const n = data.rows.length
  modes.forEach((m, mi) => {
    let el = $(m),
      w = el.clientWidth,
      h = 56,
      dpr = window.devicePixelRatio || 1
    if (!w) return
    el.width = w * dpr
    el.height = h * dpr
    let c = el.getContext('2d')
    c.scale(dpr, dpr)
    const x = (v) => 3 + ((v - 1) / (n - 1)) * (w - 6)
    let bins = Math.ceil(w / 4),
      hits = new Uint32Array(bins),
      longest = new Uint32Array(bins)
    data.rows.forEach((r, index) => {
      let bin = Math.floor((index / n) * bins)
      longest[bin] = Math.max(longest[bin], r.text.length)
    })
    for (let e of data.methods[m].events)
      hits[Math.floor(((e - 1) / n) * bins)]++
    for (let j = 0; j < bins; j++) {
      let height =
        8 + Math.min(33, Math.max(0, Math.round((longest[j] - 60) * 0.36)))
      c.fillStyle = '#34393b'
      c.fillRect(j * 4, (h - height) / 2, 2.6, height)
      if (hits[j]) {
        c.fillStyle = colors[mi]
        c.globalAlpha = 0.64 + 0.36 * Math.min((hits[j] * bins) / n, 1)
        c.fillRect(j * 4, (h - height) / 2, 2.6, height)
        c.globalAlpha = 1
      }
    }
    for (let e of data.marks) {
      let p = x(e)
      c.fillStyle = '#e3e7e9'
      c.beginPath()
      c.moveTo(p - 4, 6)
      c.lineTo(p, 2)
      c.lineTo(p + 4, 6)
      c.lineTo(p, 10)
      c.fill()
    }
    c.fillStyle = 'white'
    c.fillRect(x(active) - 1, 1, 2, 54)
  })
}
function comparison() {
  const results = current() ? server.results || {} : {}
  $('matrix').innerHTML =
    '<table><thead><tr><th>Check</th>' +
    names
      .map((a, i) => '<th style="color:' + colors[i] + '">' + a + '</th>')
      .join('') +
    '</tr></thead><tbody>' +
    labels
      .map(
        (name, i) =>
          '<tr><td>' +
          name +
          '</td>' +
          modes
            .map((m, j) =>
              data.methods[m].coverage[i]
                ? '<td style="color:' + colors[j] + '">✓</td>'
                : '<td>—</td>',
            )
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table>'
  $('compare').innerHTML = modes
    .map((m, i) => {
      let d = data.methods[m],
        r = results[m],
        a = r?.answer,
        live = server.status === 'running' && current(),
        running = live && server.active === m
      let grade = a ? r.grade.passed.filter(Boolean).length : '—'
      return (
        '<article class="panel" style="--tone:' +
        colors[i] +
        '"><div class="panelhead"><h2 style="color:var(--tone)">' +
        names[i] +
        '</h2><span class="tag">' +
        (a
          ? 'Savant'
          : r?.error
            ? 'Error'
            : running
              ? 'Processing'
              : live
                ? 'Queued'
                : 'Local') +
        '</span></div><div class="cardtext"><div class="tiny">' +
        fmt(d.events.length) +
        ' events · ~' +
        fmt(d.tokens) +
        ' tokens</div><button class="textbtn preview" data-preview="' +
        m +
        '">Inspect transcript ↗</button><div class="score">' +
        grade +
        '<small> / 4 answer checks</small></div><hr>' +
        (a
          ? '<h3>' +
            esc(a.decision.toUpperCase()) +
            '</h3><p>' +
            esc(a.review) +
            '</p><div class="inline refs">' +
            a.citations
              .map((n) =>
                d.set.has(n)
                  ? '<button class="textbtn" data-jump="' +
                    n +
                    '">E' +
                    n +
                    '</button>'
                  : '',
              )
              .join('') +
            '</div><div class="tiny">' +
            r.elapsed +
            's · ' +
            esc(r.usage.prompt_tokens ?? '—') +
            ' input · ' +
            esc(r.usage.completion_tokens ?? '—') +
            ' output</div>' +
            r.grade.passed
              .map(
                (ok, j) =>
                  '<div class="line">' +
                  (ok ? '✓' : '—') +
                  ' ' +
                  labels[j] +
                  '</div>',
              )
              .join('') +
            (r.grade.invalid.length
              ? '<p>Out-of-context citations: ' +
                r.grade.invalid.join(', ') +
                '</p>'
              : '')
          : '<p>' +
            esc(
              r?.error ||
                (running
                  ? 'Awaiting the provider response.'
                  : live
                    ? 'Waiting for prior review.'
                    : 'No model response yet.'),
            ) +
            '</p>') +
        '</div></article>'
      )
    })
    .join('')
}
async function sync(first = false) {
  try {
    server = await get('/api/status')
    if (first && server.options) {
      ;['size', 'budget', 'layout'].forEach(
        (k, j) => ($(k).value = server.options[j]),
      )
    }
    $('keyinfo').textContent = server.ready
      ? 'A server key is configured. A live run will verify provider access.'
      : 'Savant needs a SubQ API key.'
    if (first) await load()
    if (prevRun !== JSON.stringify(server)) {
      prevRun = JSON.stringify(server)
      update()
    }
  } catch (e) {
    $('notice').textContent = 'Cannot reach local server.'
  }
}
$('go').onclick = async () => {
  if (!bench()) {
    location.hash = 'benchmark'
    return
  }
  if (!server.ready) {
    $('settings').showModal()
    return
  }
  pending = true
  update()
  try {
    await get('/api/run?' + query(), {
      method: 'POST',
      headers: { 'X-BlackBox': 'synthetic' },
    })
    await sync()
  } catch (e) {
    $('notice').textContent = e.message
  } finally {
    pending = false
    $('go').disabled = server.status === 'running'
    if (server.status !== 'running')
      for (let x of ['size', 'budget', 'layout']) $(x).disabled = false
  }
}
$('download').onclick = () => {
  let results = current() ? server.report : null
  let exportData = {
    scenario: 'Synthetic thumbnail handoff',
    token_estimator: 'cl100k_base',
    size: data.size,
    budget: data.budget,
    layout: data.layout,
    checks: data.checks,
    evidence: Object.fromEntries(
      modes.map((k) => {
        let { tokens, sha256, events, coverage } = data.methods[k]
        return [k, { tokens, sha256, events, coverage }]
      }),
    ),
    liveReport: results || null,
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(exportData, null, 2)], {
      type: 'application/json',
    }),
  )
  link.download = 'blackbox-comparison.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
$('status').onclick = () => $('settings').showModal()
$('close').onclick = () => $('settings').close()
$('refresh').onclick = async () => {
  await sync()
  if (server.ready) $('settings').close()
}
document.addEventListener('click', (e) => {
  let b = e.target.closest('[data-jump]')
  if (!b) return
  halt()
  if (bench()) {
    location.hash = 'replay'
    window.scrollTo(0, 0)
  }
  jump(+b.dataset.jump)
})
$('seek').oninput = (e) => {
  halt()
  jump(+e.target.value)
}
$('back').onclick = () => {
  halt()
  jump(active - 1)
}
$('next').onclick = () => {
  halt()
  jump(active + 1)
}
$('end').onclick = () => {
  halt()
  jump(data.rows.length - 1)
}
$('play').onclick = () => {
  if (timer) {
    halt()
    return
  }
  jump(1)
  $('play').textContent = 'Ⅱ'
  $('play').ariaLabel = 'Pause replay'
  timer = setInterval(() => {
    jump(keyIds.find((i) => i > active) || data.rows.length)
    if (active === data.rows.length) halt()
  }, 2400)
}
for (let x of ['size', 'budget', 'layout']) $(x).onchange = load
window.addEventListener('resize', draw)
window.onhashchange = update
sync(true).then(() => setInterval(() => sync(), 2500))

let previewMode, previewOffset
function inputPage() {
  const ids = data.methods[previewMode].events
  const end = Math.min(previewOffset + 40, ids.length)
  $('range').textContent =
    fmt(previewOffset + 1) + '–' + fmt(end) + ' of ' + fmt(ids.length)
  $('sent').textContent = ids
    .slice(previewOffset, end)
    .map((id) => {
      const r = data.rows[id - 1]
      return '[' + id + '] ' + r.actor + ': ' + r.text + '\n'
    })
    .join('')
  $('sent').scrollTop = 0
  $('prev-page').disabled = previewOffset === 0
  $('more-page').disabled = end === ids.length
}
$('compare').onclick = (e) => {
  const m = e.target.closest('[data-preview]')?.dataset.preview
  if (!m) return
  previewMode = m
  previewOffset = 0
  $('preview-title').textContent =
    names[modes.indexOf(m)] + ' · Synthetic transcript'
  $('fingerprint').textContent = 'SHA-256 ' + data.methods[m].sha256
  inputPage()
  $('preview').showModal()
}
$('prev-page').onclick = () => {
  previewOffset -= 40
  inputPage()
}
$('more-page').onclick = () => {
  previewOffset += 40
  inputPage()
}
$('close-preview').onclick = () => $('preview').close()
