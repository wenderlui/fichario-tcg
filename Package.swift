// swift-tools-version:5.9
// Pacote só com a lógica do app que não depende do iPhone: modelos, preços, catálogo
// (API pokemontcg.io), personalização, cliente do Claude e a coleção em si.
// O app iOS compila a pasta Core junto com as telas; este pacote existe para rodar os
// testes com `swift test`, inclusive em Linux e no GitHub Actions.
import PackageDescription

let package = Package(
    name: "FicharioCore",
    platforms: [.macOS(.v13), .iOS(.v17)],
    products: [.library(name: "FicharioCore", targets: ["FicharioCore"])],
    targets: [
        .target(name: "FicharioCore", path: "Core"),
        .testTarget(
            name: "FicharioCoreTests",
            dependencies: ["FicharioCore"],
            path: "Tests/FicharioCoreTests",
            resources: [.copy("Fixtures")]
        ),
    ]
)
