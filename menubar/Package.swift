// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "InkwellMenubar",
    platforms: [.macOS(.v14)],
    products: [
        .executable(name: "Inkwell", targets: ["Inkwell"]),
    ],
    targets: [
        // Pure model and file parsing, so tests run without a host app.
        .target(name: "InkwellCore"),
        .executableTarget(name: "Inkwell", dependencies: ["InkwellCore"]),
        .testTarget(name: "InkwellCoreTests", dependencies: ["InkwellCore"]),
    ]
)
