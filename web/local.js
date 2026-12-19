'use strict'
const $ = (id) => document.getElementById(id),
  nf = (n) => n.toLocaleString('en-US')
let rows = [],
  page = 0,
  filtered = [],
  generation = 0,
  focusId = null
const showNode = (tag, str, cls = '') => {
  let el = document.createElement(tag)
  el.className = cls
  el.textContent = str
  return el
}
const text = (x) =>
  typeof x === 'string'
    ? x
    : Array.isArray(x)
      ? x
          .filter((b) =>
            ['text', 'input_text', 'output_text'].includes(b?.type),
          )
          .map((b) => b.text)
          .join(' ')
      : ''
function safe(s) {
  return s
    .slice(0, 6000)
    .replace(/(?:https?:\/\/|\/Users\/|\/home\/)\S+/gi, '[location]')
    .replace(/[\w.%-]+@[\w.-]+/g, '[email]')
    .replace(
      /\b(?:bearer\s+|api[_-]?key\W+|token\W+|password\W+|sk-|gh[pousr]_)[^\s,]+/gi,
      '[hidden]',
    )
    .replace(/[\w+/=-]{48,}/g, '[value]')
    .trim()
}
function parse(o, file, line) {
  if (!o || typeof o !== 'object') return []
  const time = Date.parse(o.timestamp || o.created_at),
    result = []
  function emit(agent, role, value) {
    const content = safe(value || '')
    if (content)
      result.push({
        agent,
        role,
        content,
        file,
        line,
        time: Number.isFinite(time) ? time : null,
      })
  }
  if (o.type === 'compacted') emit('Codex', 'Compaction', 'Context compacted')
  if (o.type === 'response_item') {
    const p = o.payload || {}
    if (p.type === 'message' && ['user', 'assistant'].includes(p.role)) {
      const s = text(p.content)
      if (!s.startsWith('<environment_context>'))
        emit('Codex', p.role === 'user' ? 'User' : 'Agent', s)
    } else if (['function_call', 'custom_tool_call'].includes(p.type))
      emit('Codex', 'Tool', p.name || 'Tool call')
    else if (
      ['function_call_output', 'custom_tool_call_output'].includes(p.type)
    )
      emit('Codex', 'Result', text(p.output))
  }
  if (o.type === 'system' && o.subtype === 'compact_boundary')
    emit('Claude Code', 'Compaction', 'Context compacted')
  if (o.type === 'user' || o.type === 'assistant') {
    const blocks = o.message?.content
    if (o.isCompactSummary) emit('Claude Code', 'Summary', text(blocks))
    else if (!o.isMeta) {
      if (typeof blocks === 'string')
        emit('Claude Code', o.type === 'user' ? 'User' : 'Agent', blocks)
      if (Array.isArray(blocks))
        for (const b of blocks) {
          if (b?.type === 'text')
            emit(
              'Claude Code',
              o.type === 'user' ? 'User' : 'Agent',
              text(b.text),
            )
          if (b?.type === 'tool_use')
            emit(
              'Claude Code',
              'Tool',
              typeof b.name === 'string' ? b.name : 'Tool call',
            )
          if (b?.type === 'tool_result')
            emit('Claude Code', 'Result', text(b.content))
        }
    }
  }
  if (o.type === 'USER_INPUT')
    emit(
      'Antigravity',
      'User',
      text(o.content).split('</USER_REQUEST>')[0].replace('<USER_REQUEST>', ''),
    )
  if (o.type === 'PLANNER_RESPONSE')
    emit(
      'Antigravity',
      o.content ? 'Agent' : 'Tool',
      text(o.content) || (o.tool_calls ? 'Tool call' : ''),
    )
  if (o.type === 'GENERIC' || o.type === 'ERROR_MESSAGE')
    emit('Antigravity', 'Result', text(o.content) || text(o.error))
  if (o.type === 'CHECKPOINT')
    emit('Antigravity', 'Compaction', 'Conversation checkpoint')
  return result
}
function reset() {
  generation++
  rows = []
  filtered = []
  page = 0
  focusId = null
  for (let id of [
    'totals',
    'summaries',
    'findings',
    'history',
    'message',
    'matches',
    'page',
  ])
    $(id).replaceChildren()
  $('search').value = ''
  $('role').value = ''
  $('logs').value = ''
  $('review').hidden = true
  $('drop').hidden = false
  $('clear').hidden = true
}
async function load(files) {
  reset()
  let version = generation,
    invalid = 0,
    duplicates = 0,
    seen = new Set(),
    readable = 0
  $('clear').hidden = false
  for (let j = 0; j < files.length; j++) {
    let file = files[j],
      line = 0,
      partial = ''
    if (!file.name.toLowerCase().endsWith('.jsonl')) continue
    readable++
    const accept = (raw) => {
      line++
      if (!raw.trim()) return
      try {
        let o = JSON.parse(raw),
          events = parse(o, j + 1, line)
        if (!events.length) return
        if (o.uuid && typeof o.uuid === 'string') {
          if (seen.has(o.uuid)) {
            duplicates++
            return
          }
          seen.add(o.uuid)
        }
        for (let e of events) rows.push(e)
      } catch {
        invalid++
      }
    }
    const stream = file.stream().pipeThrough(new TextDecoderStream())
    for await (let chunk of stream) {
      if (generation !== version) return
      const parts = (partial + chunk).split('\n')
      partial = parts.pop()
      for (let piece of parts) accept(piece)
      $('message').textContent =
        'Reading file ' +
        (j + 1) +
        ' of ' +
        files.length +
        ' · ' +
        nf(rows.length) +
        ' events'
    }
    if (generation !== version) return
    if (partial) accept(partial)
  }
  if (!rows.length) {
    $('message').textContent =
      'No supported events. Choose a Claude Code, Antigravity or Codex JSONL transcript.'
    return
  }
  rows.sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity))
  rows.forEach((e, i) => (e.id = i))
  $('message').textContent =
    nf(readable) +
    ' files · ' +
    nf(duplicates) +
    ' repeated UUIDs skipped · ' +
    nf(invalid) +
    ' unreadable lines'
  $('review').hidden = false
  $('drop').hidden = true
  let leads = analyze()
  for (let [value, label] of [
    [rows.length, 'Events'],
    [new Set(rows.map((r) => r.agent)).size, 'Providers'],
    [rows.filter((r) => r.role === 'Compaction').length, 'Context boundaries'],
    [leads.length, 'Review leads'],
  ]) {
    const c = showNode('div', '', 'panel pad')
    c.append(showNode('h2', nf(value)), showNode('span', label, 'tiny'))
    $('totals').append(c)
  }
  if (!leads.length)
    $('findings').append(
      showNode('p', 'No matching patterns found in the indexed text.', 'pad'),
    )
  for (let l of leads.slice(-30).reverse()) {
    const d = showNode('div', '', 'line lead')
    d.append(showNode('span', l.title))
    for (let e of l.refs) {
      const button = showNode('button', 'F' + e.file + ' · L' + e.line)
      button.onclick = () => {
        focusId = e.id
        $('role').value = ''
        $('search').value = ''
        page = Math.floor(e.id / 20)
        filter(false)
        $('focused')?.scrollIntoView({ block: 'center' })
      }
      d.append(button)
    }
    $('findings').append(d)
  }
  if (leads.length > 30)
    $('findings').append(
      showNode('p', 'Showing the 30 most recent leads.', 'pad'),
    )
  filter()
}
function analyze() {
  let found = [],
    errors = new Map(),
    done = new Map()
  const terms = (s) =>
    [...new Set(s.toLowerCase().match(/[a-z][a-z0-9_-]{5,}/g) || [])].filter(
      (x) =>
        ![
          'already',
          'completed',
          'shipped',
          'finished',
          'implemented',
          'implement',
          'building',
          'should',
          'feature',
          'commit',
          'committed',
          'verified',
          'before',
          'changes',
          'review',
          'current',
          'results',
          'adding',
          'because',
          'create',
          'release',
        ].includes(x),
    )
  for (let e of rows) {
    if (e.role === 'Result') {
      let m = e.content.match(
        /(?:ModuleNotFoundError|TypeError|ValueError|error:|command not found|permission denied|no space left on device)[^\n]{0,110}/i,
      )
      if (m) {
        const key = m[0].toLowerCase().replace(/\d+/g, '#'),
          prior = errors.get(key)
        if (prior && e.id - prior.id > 3)
          found.push({
            title: 'Repeated error text · ' + e.agent,
            refs: [prior, e],
          })
        errors.set(key, e)
      }
    }
    if (e.role !== 'Agent') continue
    if (
      /\b(?:i (?:was wrong|overlooked|missed|misread|retract|overstated)|my (?:mistake|earlier answer)|i should have)\b/i.test(
        e.content,
      )
    )
      found.push({ title: 'Possible correction · ' + e.agent, refs: [e] })
    let snippet = e.content.slice(0, 800),
      keys = terms(snippet)
    if (
      /\b(?:implement|rebuild|build|create|finish|from scratch)\b/i.test(
        snippet,
      )
    ) {
      let hits = new Map()
      for (let key of keys) {
        let p = done.get(key)
        if (p && e.id - p.id > 2) hits.set(p, (hits.get(p) || 0) + 1)
      }
      const match = [...hits].sort((a, b) => b[1] - a[1])[0]
      if (match && match[1] >= 2)
        found.push({
          title: 'Possible repeated work · ' + match[0].agent + ' → ' + e.agent,
          refs: [match[0], e],
        })
    }
    if (
      /\b(?:implemented|shipped|committed|merged|built|completed|released)\b/i.test(
        snippet,
      )
    )
      for (let key of keys) done.set(key, e)
  }
  return found
}
function filter(resetPage = true) {
  if (resetPage) {
    page = 0
    focusId = null
  }
  let q = $('search').value.trim().toLowerCase(),
    role = $('role').value
  filtered = rows.filter(
    (r) =>
      (!role || r.role === role) && (!q || r.content.toLowerCase().includes(q)),
  )
  $('matches').textContent = nf(filtered.length) + ' events'
  let summaries = rows.filter((r) => r.role === 'Summary')
  $('summaries').textContent =
    q && summaries.length
      ? 'Term found in ' +
        summaries.filter((s) => s.content.toLowerCase().includes(q)).length +
        ' of ' +
        summaries.length +
        ' indexed summary excerpts.'
      : ''
  render()
}
function render() {
  let max = Math.max(1, Math.ceil(filtered.length / 20))
  $('previous').disabled = !page
  $('following').disabled = page >= max - 1
  $('page').textContent = 'Page ' + (page + 1) + ' / ' + nf(max)
  $('history').replaceChildren()
  for (let e of filtered.slice(page * 20, page * 20 + 20)) {
    let item = showNode('details', '', 'record')
    if (e.id === focusId) {
      item.id = 'focused'
      item.open = true
    }
    let meta =
      'F' +
      e.file +
      ' · L' +
      e.line +
      '   ' +
      e.agent +
      ' / ' +
      e.role +
      '   ' +
      (e.time === null ? '' : new Date(e.time).toLocaleString())
    let head = showNode('summary', meta, 'tiny')
    head.append(showNode('div', e.content.slice(0, 170)))
    item.append(head, showNode('p', e.content))
    $('history').append(item)
  }
}
function start(files) {
  load([...files]).catch(() => {
    $('message').textContent =
      'Reading failed. Choose a smaller batch of valid JSONL files.'
  })
}
$('choose').onclick = () => $('logs').click()
$('logs').onchange = (e) => start(e.target.files)
$('clear').onclick = reset
$('search').oninput = () => filter()
$('role').onchange = () => filter()
$('previous').onclick = () => {
  page--
  render()
  $('history').scrollIntoView()
}
$('following').onclick = () => {
  page++
  render()
  $('history').scrollIntoView()
}
window.addEventListener('dragover', (e) => e.preventDefault())
window.addEventListener('drop', (e) => {
  e.preventDefault()
  start(e.dataTransfer.files)
})
window.addEventListener('pagehide', reset)
