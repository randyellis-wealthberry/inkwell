import Foundation

/// Where Inkwell puts its editions, and where its command may live.
public enum InkwellPaths {
    public static func dataDirectory(
        home: URL = FileManager.default.homeDirectoryForCurrentUser
    ) -> URL {
        // A test or a screenshot run can point the app at a profile of its
        // own, so it never reads or writes the reader's editions.
        if let override = ProcessInfo.processInfo.environment["INKWELL_DATA_DIR"], !override.isEmpty {
            return URL(fileURLWithPath: override, isDirectory: true)
        }
        return home.appendingPathComponent("Library/Application Support/Inkwell", isDirectory: true)
    }

    /// Until 2.0 the folder was InkwellDaily. Move it once, so editions, the
    /// read ledger and pro.json survive the rename. Safe on every launch: it
    /// does nothing once the new folder exists, or when a profile overrides it.
    public static func migrateDataIfNeeded(
        home: URL = FileManager.default.homeDirectoryForCurrentUser,
        fileManager: FileManager = .default
    ) {
        guard ProcessInfo.processInfo.environment["INKWELL_DATA_DIR"]?.isEmpty ?? true else { return }
        let new = dataDirectory(home: home)
        guard !fileManager.fileExists(atPath: new.path) else { return }
        let old = home.appendingPathComponent("Library/Application Support/InkwellDaily", isDirectory: true)
        guard fileManager.fileExists(atPath: old.path) else { return }
        try? fileManager.moveItem(at: old, to: new)
    }

    public static func indexFile(home: URL = FileManager.default.homeDirectoryForCurrentUser) -> URL {
        dataDirectory(home: home).appendingPathComponent("editions.json")
    }

    public static func readFile(home: URL = FileManager.default.homeDirectoryForCurrentUser) -> URL {
        dataDirectory(home: home).appendingPathComponent("read")
    }

    public static func configFile(home: URL = FileManager.default.homeDirectoryForCurrentUser) -> URL {
        dataDirectory(home: home).appendingPathComponent("config.json")
    }

    /// The Pro license, kept apart from config.json because `inkwell
    /// config` prints that file and people paste the output into bug reports.
    /// `inkwell pro activate` writes the same file.
    public static func proFile(home: URL = FileManager.default.homeDirectoryForCurrentUser) -> URL {
        dataDirectory(home: home).appendingPathComponent("pro.json")
    }

    /// The headshots Make headlines draws from, and the ratings beside them.
    public static func portraitsDirectory(home: URL = FileManager.default.homeDirectoryForCurrentUser) -> URL {
        dataDirectory(home: home).appendingPathComponent("portraits", isDirectory: true)
    }

    public static func headshotCount(home: URL = FileManager.default.homeDirectoryForCurrentUser) -> Int {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: portraitsDirectory(home: home).path)) ?? []
        return names.filter { !$0.hasPrefix(".") && ["jpg", "jpeg", "png", "webp"].contains(($0 as NSString).pathExtension.lowercased()) }.count
    }

    /// Absolute paths a GUI app can use without a login shell's PATH.
    public static let standardCLIPaths = [
        "/opt/homebrew/bin/inkwell",
        "/usr/local/bin/inkwell",
    ]

    public static func cliCandidates(
        home: URL = FileManager.default.homeDirectoryForCurrentUser,
        environment: [String: String] = ProcessInfo.processInfo.environment,
        fixedPaths: [String] = standardCLIPaths
    ) -> [URL] {
        var paths: [String] = []

        if let override = environment["INKWELL_CLI"], !override.isEmpty {
            paths.append(override)
        }

        paths.append(contentsOf: fixedPaths)
        paths.append(contentsOf: [
            home.appendingPathComponent(".local/bin/inkwell").path,
            home.appendingPathComponent("Developer/inkwell/bin/inkwell").path,
        ])

        // A brew shell may have another prefix on PATH.
        for directory in (environment["PATH"] ?? "").split(separator: ":") {
            paths.append(URL(fileURLWithPath: String(directory)).appendingPathComponent("inkwell").path)
        }

        var seen = Set<String>()
        return paths.compactMap { path in
            guard seen.insert(path).inserted else { return nil }
            return URL(fileURLWithPath: path)
        }
    }

    public static func locateCLI(
        home: URL = FileManager.default.homeDirectoryForCurrentUser,
        environment: [String: String] = ProcessInfo.processInfo.environment,
        fileManager: FileManager = .default,
        fixedPaths: [String] = standardCLIPaths
    ) -> URL? {
        cliCandidates(home: home, environment: environment, fixedPaths: fixedPaths)
            .first { fileManager.isExecutableFile(atPath: $0.path) }
    }
}
