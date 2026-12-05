import Foundation

/// The five Pro desks, as the Pro window lists them. `id` is what the desks
/// service's /status and /connect take, and what a paper link's DeskRequest
/// carries.
public struct ProDesk: Identifiable, Equatable, Sendable {
    public let id: String
    public let product: String
    public let persona: String
    public let line: String

    public static let all: [ProDesk] = [
        .init(id: "gmail", product: "Gmail", persona: "The Mail Bag", line: "Who is waiting on you, and what can wait."),
        .init(id: "slack", product: "Slack", persona: "The City Desk", line: "The channels you choose, set as the day's threads."),
        .init(id: "notion", product: "Notion", persona: "The Notebook", line: "The pages that changed."),
        .init(id: "calendar", product: "Google Calendar", persona: "The Day Book", line: "The day ahead, beside the weather."),
        .init(id: "basecamp", product: "Basecamp", persona: "The Project Desk", line: "What moved, and what is due."),
    ]
}
