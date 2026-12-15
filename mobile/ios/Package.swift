// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "TOCFLApp",
    platforms: [
        .iOS(.v17),
    ],
    products: [
        .library(
            name: "TOCFLApp",
            targets: ["TOCFLApp"]
        ),
    ],
    targets: [
        .target(
            name: "TOCFLApp",
            resources: [
                .copy("web"),
            ]
        ),
    ]
)
