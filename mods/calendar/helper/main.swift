// Herdr Calendar: reads the calendars on this Mac (every account added in System
// Settings > Internet Accounts, Google and Microsoft Exchange alike) through EventKit
// and writes them as JSON for the herdr calendar mod.
//
// It is an app bundle launched with `open`, not a command the mod runs directly:
// macOS asks for calendar access in the name of the app that launches a program,
// and Herdr carries no calendar entitlement, so a plain command run by Herdr would
// be refused without a prompt. As its own app it gets its own prompt and its own
// entry under Privacy & Security > Calendars.
//
//   herdr-calendar status    --out FILE              access state only, never prompts
//   herdr-calendar events    --out FILE [--from N] [--days N] [--refresh]
//                            N days from today + from (from may be negative)
//   herdr-calendar authorize --out FILE [--days N]   asks for access, then reads events
//   herdr-calendar event     --out FILE --id ITEM --start MS
//                            one occurrence in full: notes, organizer, guests
import AppKit
import EventKit

struct Options {
  var mode = "events"
  var out = ""
  var days = 7
  var from = 0
  var refresh = false
  var id = ""
  var start = 0.0
}

func parseOptions() -> Options {
  var o = Options()
  var args = Array(CommandLine.arguments.dropFirst())
  if let first = args.first, !first.hasPrefix("-") { o.mode = first; args.removeFirst() }
  var i = 0
  while i < args.count {
    switch args[i] {
    case "--out" where i + 1 < args.count: o.out = args[i + 1]; i += 1
    case "--days" where i + 1 < args.count: o.days = max(1, min(31, Int(args[i + 1]) ?? 7)); i += 1
    case "--from" where i + 1 < args.count: o.from = max(-3650, min(3650, Int(args[i + 1]) ?? 0)); i += 1
    case "--id" where i + 1 < args.count: o.id = args[i + 1]; i += 1
    case "--start" where i + 1 < args.count: o.start = Double(args[i + 1]) ?? 0; i += 1
    case "--refresh": o.refresh = true
    default: break
    }
    i += 1
  }
  return o
}

let store = EKEventStore()

func statusName() -> String {
  switch EKEventStore.authorizationStatus(for: .event) {
  case .fullAccess: return "authorized"
  case .writeOnly: return "writeOnly"
  case .denied: return "denied"
  case .restricted: return "restricted"
  case .notDetermined: return "notDetermined"
  @unknown default: return "unknown"
  }
}

func hex(_ color: CGColor?) -> String? {
  guard let color, let c = NSColor(cgColor: color)?.usingColorSpace(.sRGB) else { return nil }
  let v = [c.redComponent, c.greenComponent, c.blueComponent].map { Int(($0 * 255).rounded()) }
  return String(format: "#%02X%02X%02X", v[0], v[1], v[2])
}

// The video call to join: a known meeting service's link wherever the event carries
// one (Google puts Meet in the notes, Outlook puts Teams there too), else the
// event's own URL. Only the link leaves this program, never the notes.
let meetingPatterns = [
  #"https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}"#,
  // Teams: the long meetup-join link first, then the short one (/meet/<id>?p=<passcode>) that
  // invites have carried since 2024, alone in some; on its work, consumer (live.com) and
  // cloud.microsoft domains.
  #"https://teams\.(?:microsoft\.com|cloud\.microsoft)/l/meetup-join/[^\s<>"']+"#,
  #"https://teams\.(?:microsoft\.com|cloud\.microsoft|live\.com)/meet/[^\s<>"']+"#,
  #"https://[\w.-]*zoom\.us/(?:j|my|w|s)/[^\s<>"']+"#,
  #"https://[\w.-]*webex\.com/[^\s<>"']+"#,
].map { try! NSRegularExpression(pattern: $0, options: [.caseInsensitive]) }

func meetingLink(_ e: EKEvent) -> String? {
  let texts = [e.url?.absoluteString, e.location, e.notes].compactMap { $0 }
  for pattern in meetingPatterns {
    for text in texts {
      let range = NSRange(text.startIndex..., in: text)
      if let m = pattern.firstMatch(in: text, range: range), let r = Range(m.range, in: text) {
        return String(text[r])
      }
    }
  }
  if let url = e.url, url.scheme == "https" || url.scheme == "http" { return url.absoluteString }
  return nil
}

func response(_ e: EKEvent) -> String? {
  guard let me = e.attendees?.first(where: { $0.isCurrentUser }) else { return nil }
  switch me.participantStatus {
  case .accepted: return "accepted"
  case .declined: return "declined"
  case .tentative: return "tentative"
  case .pending: return "pending"
  default: return nil
  }
}

let ms = { (d: Date) in Int((d.timeIntervalSince1970 * 1000).rounded()) }

// Day and time labels follow the Mac's own region settings (24-hour clock and all),
// so the mod never formats a date itself.
func snapshot(_ o: Options) -> [String: Any] {
  var result: [String: Any] = ["status": statusName(), "generated": ms(Date())]
  guard statusName() == "authorized" else { return result }
  if o.refresh { store.refreshSourcesIfNecessary() }

  let cal = Calendar.current
  let today = cal.startOfDay(for: Date())
  let start = cal.date(byAdding: .day, value: o.from, to: today)!
  let end = cal.date(byAdding: .day, value: o.days, to: start)!
  let dayName = DateFormatter()
  dayName.setLocalizedDateFormatFromTemplate(cal.isDate(start, equalTo: today, toGranularity: .year) ? "EEEEdMMM" : "EEEEdMMMy")
  result["from"] = o.from

  result["days"] = (0..<o.days).map { i -> [String: Any] in
    let day = cal.date(byAdding: .day, value: i, to: start)!
    let next = cal.date(byAdding: .day, value: 1, to: day)!
    let rel = o.from + i
    let name = rel == 0 ? "Today" : rel == 1 ? "Tomorrow" : rel == -1 ? "Yesterday" : dayName.string(from: day)
    return ["start": ms(day), "end": ms(next), "label": name, "date": dayName.string(from: day), "offset": rel]
  }

  let calendars = store.calendars(for: .event).filter { $0.type != .birthday }
  result["calendars"] = calendars.map { c -> [String: Any] in
    ["id": c.calendarIdentifier, "title": c.title, "account": c.source?.title ?? "", "color": hex(c.cgColor) ?? ""]
  }

  let events = store.events(matching: store.predicateForEvents(withStart: start, end: end, calendars: calendars))
    .sorted { ($0.startDate, $0.endDate) < ($1.startDate, $1.endDate) }
  result["events"] = events.map(summary)
  return result
}

let timeFormat: DateFormatter = { let f = DateFormatter(); f.dateStyle = .none; f.timeStyle = .short; return f }()

// What the day list shows of an event.
func summary(_ e: EKEvent) -> [String: Any] {
  var item: [String: Any] = [
    "id": "\(e.calendarItemIdentifier)@\(ms(e.startDate))",
    "itemId": e.calendarItemIdentifier,
    "eventId": e.eventIdentifier ?? "",
    "title": (e.title?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap { $0.isEmpty ? nil : $0 } ?? "(No title)",
    "start": ms(e.startDate),
    "end": ms(e.endDate),
    "allDay": e.isAllDay,
    "startLabel": timeFormat.string(from: e.startDate),
    "endLabel": timeFormat.string(from: e.endDate),
    "calendar": e.calendar?.calendarIdentifier ?? "",
    "canceled": e.status == .canceled,
  ]
  if let r = response(e) { item["response"] = r }
  if let link = meetingLink(e) { item["link"] = link }
  if let place = e.location?.trimmingCharacters(in: .whitespacesAndNewlines), !place.isEmpty {
    item["location"] = String(place.prefix(200))
  }
  return item
}

// ---- One event in full ----

func email(_ url: URL?) -> String? {
  guard let url, url.scheme?.lowercased() == "mailto" else { return nil }
  let text = url.absoluteString.dropFirst("mailto:".count)
  return text.removingPercentEncoding ?? String(text)
}

func participant(_ p: EKParticipant, organizer: String?) -> [String: Any] {
  let status: String
  switch p.participantStatus {
  case .accepted: status = "accepted"
  case .declined: status = "declined"
  case .tentative: status = "tentative"
  case .pending, .unknown: status = "pending"
  case .delegated: status = "delegated"
  default: status = "pending"
  }
  let role: String
  switch p.participantRole {
  case .optional: role = "optional"
  case .chair: role = "chair"
  case .nonParticipant: role = "info"
  default: role = "required"
  }
  let kind: String
  switch p.participantType {
  case .room: kind = "room"
  case .resource: kind = "resource"
  case .group: kind = "group"
  default: kind = "person"
  }
  let address = email(p.url)
  var item: [String: Any] = ["status": status, "role": role, "kind": kind, "me": p.isCurrentUser]
  if let name = p.name, !name.isEmpty { item["name"] = name }
  if let address { item["email"] = address }
  if let organizer, let address, address.caseInsensitiveCompare(organizer) == .orderedSame { item["organizer"] = true }
  return item
}

func repeats(_ e: EKEvent) -> String? {
  guard let rule = e.recurrenceRules?.first else { return nil }
  let n = rule.interval
  let unit: (String, String)
  switch rule.frequency {
  case .daily: unit = ("Daily", "days")
  case .weekly: unit = ("Weekly", "weeks")
  case .monthly: unit = ("Monthly", "months")
  case .yearly: unit = ("Yearly", "years")
  @unknown default: return "Repeats"
  }
  return n <= 1 ? "Repeats: \(unit.0.lowercased())" : "Repeats every \(n) \(unit.1)"
}

// Notes as plain text. Google sends HTML descriptions; Outlook sends text with links
// in angle brackets and long rules around its Teams block.
let knownTags = #"</?(?:a|p|br|div|span|b|i|u|strong|em|ul|ol|li|h[1-6]|table|tbody|thead|tr|td|th|font|html|body|head|meta|style|img|hr|blockquote|pre|code)\b[^>]*>"#

func plainNotes(_ raw: String?) -> String? {
  guard var t = raw?.replacingOccurrences(of: "\r\n", with: "\n"), !t.isEmpty else { return nil }
  if t.range(of: knownTags, options: [.regularExpression, .caseInsensitive]) != nil {
    let anchor = try! NSRegularExpression(pattern: #"<a\s[^>]*href\s*=\s*["']([^"']+)["'][^>]*>(.*?)</a>"#, options: [.caseInsensitive, .dotMatchesLineSeparators])
    for m in anchor.matches(in: t, range: NSRange(t.startIndex..., in: t)).reversed() {
      guard let whole = Range(m.range, in: t), let href = Range(m.range(at: 1), in: t), let label = Range(m.range(at: 2), in: t) else { continue }
      let url = String(t[href])
      let text = String(t[label]).replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces)
      t.replaceSubrange(whole, with: text.isEmpty || text == url ? url : "\(text) (\(url))")
    }
    t = t.replacingOccurrences(of: #"(?i)<br\s*/?>"#, with: "\n", options: .regularExpression)
    t = t.replacingOccurrences(of: #"(?i)</(?:p|div|li|h[1-6]|tr|blockquote|pre)>"#, with: "\n", options: .regularExpression)
    t = t.replacingOccurrences(of: #"(?i)<li\b[^>]*>"#, with: "• ", options: .regularExpression)
    t = t.replacingOccurrences(of: knownTags, with: "", options: [.regularExpression, .caseInsensitive])
    for (entity, char) in [("&nbsp;", " "), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", "\""), ("&#39;", "'"), ("&#x27;", "'"), ("&amp;", "&")] {
      t = t.replacingOccurrences(of: entity, with: char)
    }
  }
  t = t.replacingOccurrences(of: #"<(https?://[^>\s]+)>"#, with: " $1", options: .regularExpression)
  t = t.replacingOccurrences(of: #"[_\-=─]{8,}"#, with: "────────", options: .regularExpression)
  t = t.replacingOccurrences(of: #"[ \t]+\n"#, with: "\n", options: .regularExpression)
  t = t.replacingOccurrences(of: #"\n{3,}"#, with: "\n\n", options: .regularExpression)
  t = t.trimmingCharacters(in: .whitespacesAndNewlines)
  return t.isEmpty ? nil : String(t.prefix(20000))
}

func detail(_ o: Options) -> [String: Any] {
  var result: [String: Any] = ["status": statusName(), "generated": ms(Date()), "request": "\(o.id)@\(Int(o.start))"]
  guard statusName() == "authorized" else { return result }
  let at = Date(timeIntervalSince1970: o.start / 1000)
  let calendars = store.calendars(for: .event)
  let near = store.events(matching: store.predicateForEvents(withStart: at.addingTimeInterval(-86400), end: at.addingTimeInterval(86400), calendars: calendars))
  guard let e = near.first(where: { $0.calendarItemIdentifier == o.id && ms($0.startDate) == Int(o.start) })
    ?? near.first(where: { $0.calendarItemIdentifier == o.id }) else {
    result["found"] = false
    return result
  }
  var item = summary(e)
  let cal = Calendar.current
  let full = DateFormatter()
  full.setLocalizedDateFormatFromTemplate(cal.isDate(e.startDate, equalTo: Date(), toGranularity: .year) ? "EEEEdMMMM" : "EEEEdMMMMy")
  let end: Date = e.endDate
  let lastDay = e.isAllDay ? end.addingTimeInterval(-1) : end
  item["dateLabel"] = cal.isDate(e.startDate, inSameDayAs: lastDay)
    ? full.string(from: e.startDate) : "\(full.string(from: e.startDate)) to \(full.string(from: lastDay))"
  item["calendarTitle"] = e.calendar?.title ?? ""
  item["account"] = e.calendar?.source?.title ?? ""
  item["color"] = hex(e.calendar?.cgColor) ?? ""
  if let notes = plainNotes(e.notes) { item["notes"] = notes }
  if let r = repeats(e) { item["repeats"] = r }
  let organizer = email(e.organizer?.url)
  if let o = e.organizer {
    var who: [String: Any] = ["me": o.isCurrentUser]
    if let name = o.name, !name.isEmpty { who["name"] = name }
    if let organizer { who["email"] = organizer }
    item["organizer"] = who
  }
  item["attendees"] = (e.attendees ?? []).map { participant($0, organizer: organizer) }
  result["found"] = true
  result["event"] = item
  return result
}

func write(_ object: [String: Any], to path: String) {
  let url = URL(fileURLWithPath: path)
  try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
  if let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]) {
    try? data.write(to: url, options: .atomic)
  }
}

func run() {
  let o = parseOptions()
  guard !o.out.isEmpty else { FileHandle.standardError.write("--out FILE is required\n".data(using: .utf8)!); exit(2) }
  switch o.mode {
  case "status":
    write(["status": statusName(), "generated": ms(Date())], to: o.out)
    exit(0)
  case "event":
    write(detail(o), to: o.out)
    exit(0)
  case "authorize":
    NSApp.activate(ignoringOtherApps: true)
    // Answered or not, the panel gets an answer: two minutes is enough to read the prompt.
    DispatchQueue.main.asyncAfter(deadline: .now() + 120) { write(snapshot(o), to: o.out); exit(0) }
    store.requestFullAccessToEvents { _, _ in
      DispatchQueue.main.async { store.reset(); write(snapshot(o), to: o.out); exit(0) }
    }
  default:
    write(snapshot(o), to: o.out)
    exit(0)
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
DispatchQueue.main.async(execute: run)
app.run()
