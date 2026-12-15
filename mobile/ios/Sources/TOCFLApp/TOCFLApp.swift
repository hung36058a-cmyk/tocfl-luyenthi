import SwiftUI
import WebKit

/// Serves the bundled static site (app/out) from the app bundle via a local scheme,
/// mirroring the static host routing (`/exam` -> `exam.html`).
final class LocalSchemeHandler: NSObject, WKURLSchemeHandler {
    private let root: URL
    private let fileManager = FileManager.default

    init(root: URL) {
        self.root = root
        super.init()
    }

    private func mimeType(for path: String) -> String {
        switch (path as NSString).pathExtension.lowercased() {
        case "html": return "text/html"
        case "js", "mjs": return "text/javascript"
        case "css": return "text/css"
        case "json": return "application/json"
        case "webmanifest": return "application/manifest+json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "webp": return "image/webp"
        case "jpg", "jpeg": return "image/jpeg"
        case "mp3": return "audio/mpeg"
        case "woff2": return "font/woff2"
        case "txt": return "text/plain"
        default: return "application/octet-stream"
        }
    }

    private func resolve(_ path: String) -> URL? {
        var relative = path
        if let decoded = path.removingPercentEncoding { relative = decoded }
        if relative.isEmpty || relative == "/" { relative = "/index.html" }
        let parts = relative.split(separator: "/").filter { $0 != ".." && !$0.isEmpty }
        let clean = parts.joined(separator: "/")
        let candidates = [
            root.appendingPathComponent(clean),
            root.appendingPathComponent(clean + ".html"),
            root.appendingPathComponent(clean + "/index.html"),
        ]
        for candidate in candidates {
            var isDirectory: ObjCBool = false
            if fileManager.fileExists(atPath: candidate.path, isDirectory: &isDirectory), !isDirectory.boolValue {
                return candidate
            }
        }
        return nil
    }

    private func finish(_ task: WKURLSchemeTask, status: Int, headers: [String: String], body: Data) {
        guard let url = task.request.url else { return }
        let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!
        task.didReceive(response)
        task.didReceive(body)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        guard let file = resolve(url.path) else {
            finish(task, status: 404, headers: ["Content-Type": "text/plain"], body: Data("Not found".utf8))
            return
        }
        guard let data = try? Data(contentsOf: file) else {
            finish(task, status: 500, headers: ["Content-Type": "text/plain"], body: Data("Read error".utf8))
            return
        }
        let mime = mimeType(for: file.path)
        var headers: [String: String] = [
            "Content-Type": mime,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-cache",
        ]
        if let encoding = mime.contains("text") || mime == "application/json" ? "utf-8" : nil {
            headers["Content-Type"] = "\(mime); charset=\(encoding)"
        }
        // Support single byte-range requests so audio seeking works.
        if let range = task.request.value(forHTTPHeaderField: "Range"),
           range.hasPrefix("bytes=") {
            let spec = range.dropFirst("bytes=".count)
            let bounds = spec.split(separator: "-", omittingEmptySubsequences: false)
            if bounds.count == 2, let start = Int(bounds[0]), start >= 0, start < data.count {
                let requestedEnd = bounds[1].isEmpty ? data.count - 1 : (Int(bounds[1]) ?? data.count - 1)
                let end = min(max(requestedEnd, start), data.count - 1)
                let slice = data.subdata(in: start..<(end + 1))
                headers["Content-Range"] = "bytes \(start)-\(end)/\(data.count)"
                headers["Content-Length"] = String(slice.count)
                finish(task, status: 206, headers: headers, body: slice)
                return
            }
        }
        headers["Content-Length"] = String(data.count)
        finish(task, status: 200, headers: headers, body: data)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

struct WebView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        let root = Bundle.module.url(forResource: "web", withExtension: nil)
            ?? Bundle.main.url(forResource: "web", withExtension: nil)
            ?? Bundle.main.bundleURL.appendingPathComponent("TOCFLApp_TOCFLApp.bundle/web")
        configuration.setURLSchemeHandler(LocalSchemeHandler(root: root), forURLScheme: "tocfl")
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.scrollView.bounces = false
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.load(URLRequest(url: URL(string: "tocfl://app/index.html")!))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}
}

@main
struct TOCFLApp: App {
    var body: some Scene {
        WindowGroup {
            WebView()
                .ignoresSafeArea(.all)
        }
    }
}
