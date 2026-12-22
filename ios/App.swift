import UIKit
import WebKit
import UniformTypeIdentifiers

// Serve only the packaged viewer. WKWebView needs correct module and WASM MIME types.
final class Assets: NSObject, WKURLSchemeHandler {
    let root = Bundle.main.bundleURL.appendingPathComponent("www", isDirectory: true)
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "localhost" else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let ext = file.pathExtension
        let mime = ["js":"text/javascript", "wasm":"application/wasm", "css":"text/css", "html":"text/html"][ext]
            ?? UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
        task.didReceive(URLResponse(url: url, mimeType: mime, expectedContentLength: data.count, textEncodingName: nil))
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

@main
final class App: UIResponder, UIApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: UIWindow?
    private weak var viewer: WKWebView?
    private var pendingLink: String?
    private var ready = false

    func application(_ app: UIApplication, open url: URL,
                     options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        guard let scheme = Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String,
              url.scheme == scheme, url.host == "open" else { return false }
        pendingLink = url.absoluteString
        deliverLink()
        return true
    }

    private func deliverLink() {
        guard ready, let link = pendingLink, let browser = viewer, browser.url?.host == "localhost" else { return }
        pendingLink = nil
        browser.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('himotoku-link',{detail:link}))",
            arguments: ["link":link], in: nil, in: .page, completionHandler: nil)
    }
    let controller = UIViewController()
    var downloads: [ObjectIdentifier: URL] = [:]

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(Assets(), forURLScheme: "himotoku")
        config.applicationNameForUserAgent = "himotoku/" + (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "dev")
        let browser = WKWebView(frame: .zero, configuration: config)
        viewer = browser
        browser.navigationDelegate = self
        browser.uiDelegate = self
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.scrollView.bounces = false
        browser.translatesAutoresizingMaskIntoConstraints = false
        controller.view.addSubview(browser)
        let safe = controller.view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([browser.topAnchor.constraint(equalTo: safe.topAnchor),
            browser.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            browser.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: safe.trailingAnchor)])
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = controller
        window?.makeKeyAndVisible()
        browser.load(URLRequest(url: URL(string:"himotoku://localhost/index.html")!))
        return true
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.shouldPerformDownload && ["blob", "data"].contains(url.scheme ?? "") {
            decisionHandler(.download)
        } else if url.scheme == "himotoku" && url.path == "/index.html" {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            if url.scheme == "https" { UIApplication.shared.open(url) }
            if url.scheme == "himotoku" && url.path == "/help/" {
                UIApplication.shared.open(URL(string:"https://himotoku.chakkun1121.com/help/")!)
            }
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let name = (suggestedFilename as NSString).lastPathComponent
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "-" + name)
        downloads[ObjectIdentifier(download)] = file
        completionHandler(file)
    }
    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        controller.present(UIDocumentPickerViewController(forExporting: [file], asCopy: false), animated: true)
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
        let alert = UIAlertController(title:"保存できませんでした", message:error.localizedDescription, preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:"閉じる", style:.default))
        controller.present(alert, animated:true)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        ready = true
        deliverLink()
        #if targetEnvironment(simulator)
        guard ProcessInfo.processInfo.arguments.contains("--smoke") else { return }
        webView.evaluateJavaScript("""
            (()=>{const open=document.querySelector('main button.open')
              if(!open)return false
              open.click()
              return !document.querySelector('.open-panel').hidden && innerWidth>300
            })()
            """) { result, error in
            if result as? Bool == true {
                try? Data("ok".utf8).write(to: FileManager.default.temporaryDirectory.appendingPathComponent("ready"))
            } else { NSLog("Viewer failed: %@", String(describing:error)) }
        }
        #endif
    }
}
