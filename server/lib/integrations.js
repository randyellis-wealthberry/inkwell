// The integration library: Composio's catalogue, cut to the popular end and
// marked with what the reader has actually connected.
//
// The catalogue is popularity-ordered by the API, so "the 25 most popular" is
// simply the first 25 after dropping Composio's own meta toolkits and any
// local ones. Nothing is hardcoded, so the page follows the catalogue.

"use strict"

const MAX = 25
const META = /^composio/i

function normalize(raw) {
  const arr = Array.isArray(raw) ? raw : (raw && raw.items) || []
  return arr
    .filter(t => t && typeof t.slug === "string" && t.slug && !t.isLocalToolkit && !META.test(t.slug))
    .map(t => {
      const meta = t.meta || {}
      const cat = (meta.categories && meta.categories[0]) || {}
      return {
        slug: t.slug,
        name: String(t.name || t.slug),
        category: String(cat.name || cat.slug || ""),
        description: String(meta.description || ""),
        logo: String(meta.logo || "")
      }
    })
}

// `pin` is the toolkits the paper has desks for. They go on the page even
// when they fall outside the popular cut, because the page is where a reader
// connects every app the paper can print.
function withState(items, connected, limit, pin) {
  const on = connected instanceof Set ? connected : new Set(connected || [])
  const kept = items.slice(0, limit || MAX)
  for (const slug of pin || []) {
    const hit = items.find(i => i.slug === slug)
    if (hit && !kept.includes(hit)) kept.push(hit)
  }
  return kept.map(i => Object.assign({}, i, { connected: on.has(i.slug) }))
}

export { normalize, withState, MAX }
