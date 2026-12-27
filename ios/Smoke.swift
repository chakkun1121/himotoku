#if targetEnvironment(simulator)
import WebKit

extension App {
    func checkOpenMenu(_ browser: WKWebView) {
        let arguments = ProcessInfo.processInfo.arguments
        guard let flag = arguments.firstIndex(of: "--smoke"), flag + 1 < arguments.count else { return }
        let name = arguments[flag + 1]
        guard name.hasPrefix("smoke-"), !name.contains("/") else { return }
        let marker = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        // didFinish can precede the first layout and the viewer's event handlers.
        browser.callAsyncJavaScript("""
            const visible = el => el && !el.hidden && el.getClientRects().length > 0
              && getComputedStyle(el).visibility === 'visible'
            let clicked = false
            let state = 'waiting for layout'
            for (let i=0; i<120; ++i) {
              const open = [...document.querySelectorAll('main button.open')].find(visible)
              const panel = document.querySelector('.open-panel')
              if (innerWidth > 300 && innerHeight > 0) {
                if (clicked && visible(panel)) return 'ok'
                if (open && panel?.hidden) {
                  open.click()
                  clicked = true
                }
                state = !open ? 'no open button' : !panel ? 'no open panel' : 'panel not visible'
              }
              await new Promise(resolve => setTimeout(resolve, 250))
            }
            return state
            """, arguments: [:], in: nil, in: .page) { result in
            let status: String
            switch result {
            case .success(let value): status = value as? String ?? "unexpected response"
            case .failure(let error): status = error.localizedDescription
            }
            do { try Data(status.utf8).write(to: marker, options: .atomic) }
            catch { NSLog("Could not report smoke result: %@", error.localizedDescription) }
        }
    }
}
#endif
