// Demo accounts: made-up desks for testing, with no real accounts behind them.
//
// A key listed in INKWELL_DEMO_LICENSES is a working license whose five desks
// are always connected and always full. Its requests never reach Composio:
// `route` sends every call for a demo user to the client below, which answers
// each desk's one tool with raw output shaped like the real toolkit's. The
// real shaping in lib/desks.js then runs on it, so a demo edition tests the
// same path a real one takes.
//
// Times are made from the edition's own dates (or from now, for the two
// tools whose arguments carry no date), so every desk has something to say
// whichever day is printed.

"use strict"

import { userId } from "./licenses.js"
import { TOOLS } from "./composio.js"

const HOUR = 60 * 60 * 1000

// "a, b" -> ["a", "b"]
function keysFrom(text) {
  return String(text || "").split(",").map(s => s.trim()).filter(Boolean)
}

// `key` (YYYY-MM-DD) moved by `dayOffset` days, at a UTC hour, in epoch ms.
function at(key, dayOffset, hourUtc, minute) {
  const d = new Date(key + "T00:00:00Z")
  if (isNaN(d)) return Date.now()
  d.setUTCDate(d.getUTCDate() + dayOffset)
  d.setUTCHours(hourUtc, minute || 0, 0, 0)
  return d.getTime()
}

function iso(t) { return new Date(t).toISOString() }
function ymd(t) { return iso(t).slice(0, 10) }

// The dates to print on, read back out of each tool's arguments: mail and
// Slack on the day before the edition (their window ends the day after it),
// the calendar on the edition's own day.
function gmailDay(args) {
  const m = String(args && args.query || "").match(/before:(\d{4})\/(\d{2})\/(\d{2})/)
  return m ? ymd(at(m[1] + "-" + m[2] + "-" + m[3], -2, 0)) : ymd(Date.now())
}
function slackDay(args) {
  const m = String(args && args.query || "").match(/before:(\d{4}-\d{2}-\d{2})/)
  return m ? ymd(at(m[1], -2, 0)) : ymd(Date.now())
}
function calendarDay(args) {
  const m = String(args && args.timeMin || "").match(/^(\d{4}-\d{2}-\d{2})/)
  return m ? m[1] : ymd(Date.now())
}

const MAIL = [
  { from: "Priya Natarajan <priya@northwind.example>", subject: "Contract redlines — can you look before Friday?", h: 22, m: 41, unread: true },
  { from: "Lemon Squeezy <noreply@lemonsqueezy.example>", subject: "New order: Inkwell Pro (Yearly)", h: 21, m: 5, unread: true },
  { from: "Marcus Bell <marcus@bellandco.example>", subject: "Re: Q1 planning deck", h: 19, m: 30, unread: false },
  { from: "GitHub <notifications@github.example>", subject: "[inkwell-daily] PR #11 review requested", h: 18, m: 12, unread: true },
  { from: "Dana Ortiz <dana@studio.example>", subject: "Photos from the offsite", h: 16, m: 47, unread: false },
  { from: "Stripe <receipts@stripe.example>", subject: "Your receipt from Fly.io", h: 15, m: 3, unread: false }
]

const SLACK = [
  { who: "priya", channel: "launch", text: "Landing page copy is final. Can someone sanity-check the pricing table?", h: 22, m: 10 },
  { who: "marcus", channel: "launch", text: "Shipping the yearly plan at 20% off. Agreed?", h: 21, m: 44 },
  { who: "dana", channel: "design", text: "New masthead options are in Figma, three of them.", h: 20, m: 2 },
  { who: "sam", channel: "launch", text: "Webhook test passed in Lemon Squeezy test mode.", h: 18, m: 55 },
  { who: "ops-bot", channel: "alerts", text: "Desks service p95 latency back under 400 ms.", h: 17, m: 20 }
]

const EVENTS = [
  { title: "Standup", h: 16, m: 0, len: 15, where: "Zoom", people: 5 },
  { title: "Design review: the new masthead", h: 18, m: 0, len: 45, where: "Studio, 3rd floor", people: 3 },
  { title: "Lunch with Marcus", h: 19, m: 30, len: 60, where: "", people: 2 },
  { title: "Pricing call with Priya", h: 22, m: 0, len: 30, where: "Google Meet", people: 2 }
]

const PAGES = [
  { title: "Launch checklist", hoursAgo: 3 },
  { title: "Inkwell Pro — pricing notes", hoursAgo: 7 },
  { title: "Reader interviews, round 2", hoursAgo: 15 },
  { title: "Weekly review", hoursAgo: 20 }
]

const TODOS = [
  { title: "Send the press kit to the newsletter list", project: "Inkwell Launch", dueDays: -2 },
  { title: "Review Dana's masthead options", project: "Inkwell Launch", dueDays: 0 },
  { title: "Renew the domain", project: "Operations", dueDays: 3 },
  { title: "Draft the 2.0 roadmap", project: "Product", dueDays: 9 },
  { title: "Reply to the accountant", project: "Operations", dueDays: null }
]

// Raw tool output, as Composio hands it back: { successful, data }.
function answer(tool, args) {
  if (tool === "GMAIL_FETCH_EMAILS") {
    const day = gmailDay(args)
    return {
      successful: true,
      data: {
        messages: MAIL.map((x, i) => ({
          messageId: "demo-mail-" + i,
          sender: x.from,
          subject: x.subject,
          messageTimestamp: iso(at(day, 0, x.h, x.m)),
          labelIds: x.unread ? ["INBOX", "UNREAD"] : ["INBOX"]
        }))
      }
    }
  }
  if (tool === "SLACK_SEARCH_MESSAGES") {
    const day = slackDay(args)
    return {
      successful: true,
      data: {
        messages: SLACK.map(x => ({
          username: x.who,
          text: x.text,
          channel: { name: x.channel },
          ts: String(Math.floor(at(day, 0, x.h, x.m) / 1000)) + ".000100"
        }))
      }
    }
  }
  if (tool === "GOOGLECALENDAR_EVENTS_LIST") {
    const day = calendarDay(args)
    const items = [{ summary: "Inkwell Pro launch week", start: { date: day }, end: { date: day } }]
    for (const x of EVENTS) {
      const start = at(day, 0, x.h, x.m)
      items.push({
        summary: x.title,
        location: x.where,
        start: { dateTime: iso(start) },
        end: { dateTime: iso(start + x.len * 60 * 1000) },
        attendees: Array.from({ length: x.people }, (_, i) => ({ email: "guest" + i + "@example.com" }))
      })
    }
    return { successful: true, data: { items } }
  }
  if (tool === "NOTION_SEARCH_NOTION_PAGE") {
    const now = Date.now()
    return {
      successful: true,
      data: {
        results: PAGES.map((x, i) => ({
          object: "page",
          id: "demo-page-" + i,
          last_edited_time: iso(now - x.hoursAgo * HOUR),
          properties: { Name: { type: "title", title: [{ plain_text: x.title }] } }
        }))
      }
    }
  }
  if (tool === "BASECAMP_GET_MY_ASSIGNMENTS") {
    const now = Date.now()
    return {
      successful: true,
      data: {
        todos: TODOS.map(x => ({
          title: x.title,
          bucket: { name: x.project },
          due_on: x.dueDays === null ? null : ymd(now + x.dueDays * 24 * HOUR),
          updated_at: iso(now - 6 * HOUR)
        }))
      }
    }
  }
  return { successful: false, error: "The demo has no answer for " + tool + "." }
}

const DESK_TOOLKITS = Object.keys(TOOLS)
const DESK_TOOLS = new Set(Object.values(TOOLS).flatMap(t => t.enable))

// A Composio client for demo users. Every method the router calls is here, so
// a demo request has no path to the real one.
function createDemoClient() {
  return {
    async connected() { return new Set(DESK_TOOLKITS) },
    // Nothing to connect: every desk already is.
    async connectLink() { return "" },
    async execute(_userId, tool, args) {
      if (!DESK_TOOLS.has(tool)) return { successful: false, error: "not a desk tool" }
      return answer(tool, args)
    },
    async integrations() {
      return [
        { slug: "gmail", name: "Gmail", category: "email", description: "Demo mail.", connected: true },
        { slug: "slack", name: "Slack", category: "chat", description: "Demo messages.", connected: true },
        { slug: "notion", name: "Notion", category: "docs", description: "Demo pages.", connected: true },
        { slug: "googlecalendar", name: "Google Calendar", category: "calendar", description: "Demo events.", connected: true },
        { slug: "basecamp", name: "Basecamp", category: "projects", description: "Demo to-dos.", connected: true }
      ]
    },
    async sections() { return [] },
    forget() {}
  }
}

// One client in front of two: demo users get the demo, everyone else the real
// Composio client.
function route(real, demo, demoUsers) {
  if (!demoUsers.size) return real
  const pick = (id) => demoUsers.has(id) ? demo : real
  return {
    connected: (id, ...rest) => pick(id).connected(id, ...rest),
    connectLink: (id, ...rest) => pick(id).connectLink(id, ...rest),
    execute: (id, ...rest) => pick(id).execute(id, ...rest),
    integrations: (id, ...rest) => pick(id).integrations(id, ...rest),
    sections: (id, ...rest) => pick(id).sections(id, ...rest),
    forget: (id, ...rest) => pick(id).forget(id, ...rest)
  }
}

// The demo keys' Composio user ids, the same ones licenses.check returns.
function demoUsers(env) {
  return new Set(keysFrom(env.INKWELL_DEMO_LICENSES).map(userId))
}

// INKWELL_LICENSES with the demo keys added, so they are licenses too and go
// through the same placeholder rules (a "demo…" key is refused in production).
function withDemoLicenses(env) {
  const demo = keysFrom(env.INKWELL_DEMO_LICENSES)
  if (!demo.length) return env
  return Object.assign({}, env, {
    INKWELL_LICENSES: keysFrom(env.INKWELL_LICENSES).concat(demo).join(",")
  })
}

export { createDemoClient, route, demoUsers, withDemoLicenses, answer, keysFrom }
