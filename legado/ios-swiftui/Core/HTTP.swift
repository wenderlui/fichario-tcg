import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Transporte HTTP. Em testes é trocado por uma versão falsa.
public protocol HTTPClient: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

public enum HTTPError: Error, Equatable {
    case notHTTP
    case status(Int, String)
}

public struct URLSessionHTTPClient: HTTPClient {
    public init() {}

    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        try await withCheckedThrowingContinuation { cont in
            let task = URLSession.shared.dataTask(with: request) { data, response, error in
                if let error { cont.resume(throwing: error); return }
                guard let http = response as? HTTPURLResponse else { cont.resume(throwing: HTTPError.notHTTP); return }
                cont.resume(returning: (data ?? Data(), http))
            }
            task.resume()
        }
    }
}

/// Repete a chamada em falhas passageiras (rede, 429 e 5xx). A API de cartas às vezes
/// responde 500/502, então isso é necessário de verdade.
public struct RetryingHTTPClient: HTTPClient {
    public var base: HTTPClient
    public var maxAttempts: Int
    public var baseDelay: Double
    public var sleep: @Sendable (Double) async -> Void

    public init(base: HTTPClient, maxAttempts: Int = 3, baseDelay: Double = 0.6,
                sleep: @escaping @Sendable (Double) async -> Void = { s in try? await Task.sleep(nanoseconds: UInt64(s * 1_000_000_000)) }) {
        self.base = base; self.maxAttempts = max(1, maxAttempts); self.baseDelay = baseDelay; self.sleep = sleep
    }

    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        var lastError: Error = HTTPError.notHTTP
        for attempt in 1...maxAttempts {
            do {
                let (data, resp) = try await base.send(request)
                let retryable = resp.statusCode == 429 || resp.statusCode >= 500
                if !retryable || attempt == maxAttempts { return (data, resp) }
                lastError = HTTPError.status(resp.statusCode, String(decoding: data.prefix(200), as: UTF8.self))
            } catch {
                if error is CancellationError || attempt == maxAttempts { throw error }
                lastError = error
            }
            await sleep(baseDelay * pow(2, Double(attempt - 1)))
        }
        throw lastError
    }
}
