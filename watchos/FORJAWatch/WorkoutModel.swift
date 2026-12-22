// RASCUNHO EXPERIMENTAL para Apple Watch (watchOS 10+).
// Não faz parte do build iOS atual e NÃO FOI COMPILADO neste ambiente (sem Xcode/watchOS SDK).
// Ponto de partida standalone: For Time (12 min) e AMRAP (10 min), +1 round com háptico,
// pausa e segurar 2 s para finalizar. Sem sincronização com o iPhone.

import Foundation
import Combine
import WatchKit

enum WatchMode: String, CaseIterable, Identifiable {
    case fortime
    case amrap

    var id: String { rawValue }
    var title: String { self == .fortime ? "For Time" : "AMRAP" }
    var subtitle: String { self == .fortime ? "12:00 cap" : "10:00" }
    var duration: TimeInterval { self == .fortime ? 12 * 60 : 10 * 60 }
}

struct WatchResult {
    let mode: WatchMode
    let elapsedMs: Int
    let rounds: Int
    let completed: Bool
}

final class WorkoutModel: ObservableObject {
    @Published var mode: WatchMode = .fortime
    @Published private(set) var running = false
    @Published private(set) var paused = false
    @Published private(set) var elapsedMs: Int = 0
    @Published private(set) var rounds: Int = 0
    @Published private(set) var result: WatchResult?

    private var startedAt: Date?
    private var pausedAt: Date?
    private var pausedTotal: TimeInterval = 0
    private var ticker: AnyCancellable?

    var limitMs: Int { Int(mode.duration * 1000) }

    var remainingMs: Int { max(0, limitMs - elapsedMs) }

    var displayMs: Int {
        if result != nil { return elapsedMs }
        if mode == .amrap { return remainingMs / 1000 * 1000 }
        return elapsedMs / 1000 * 1000
    }

    var isCountingDown: Bool { mode == .amrap && result == nil }

    func start() {
        startedAt = Date()
        pausedAt = nil
        pausedTotal = 0
        elapsedMs = 0
        rounds = 0
        result = nil
        running = true
        paused = false
        startTicker()
    }

    private func startTicker() {
        ticker?.cancel()
        ticker = Timer.publish(every: 0.05, on: .main, in: .common)
            .autoconnect()
            .sink { [weak self] _ in self?.tick() }
    }

    private func tick() {
        guard running, result == nil, let startedAt else { return }
        let now = pausedAt ?? Date()
        let active = max(0, now.timeIntervalSince(startedAt) - pausedTotal)
        elapsedMs = Int(min(active, mode.duration) * 1000)
        if active >= mode.duration {
            finish(completed: mode == .amrap || mode == .fortime)
        }
    }

    func addRound() {
        guard running, result == nil, !paused else { return }
        rounds += 1
        WKInterfaceDevice.current().play(.click)
    }

    func togglePause() {
        guard running, result == nil else { return }
        if let pausedAt {
            pausedTotal += Date().timeIntervalSince(pausedAt)
            self.pausedAt = nil
            paused = false
        } else {
            pausedAt = Date()
            paused = true
        }
    }

    func finish(completed: Bool) {
        guard result == nil else { return }
        if let startedAt {
            let end = pausedAt ?? Date()
            let active = max(0, end.timeIntervalSince(startedAt) - pausedTotal)
            elapsedMs = Int(min(active, mode.duration) * 1000)
        }
        result = WatchResult(mode: mode, elapsedMs: elapsedMs, rounds: rounds, completed: completed)
        running = false
        paused = false
        pausedAt = nil
        ticker?.cancel()
        ticker = nil
        WKInterfaceDevice.current().play(.success)
    }

    func discard() {
        ticker?.cancel()
        ticker = nil
        running = false
        paused = false
        result = nil
        elapsedMs = 0
        rounds = 0
    }

    static func format(_ ms: Int) -> String {
        let total = max(0, ms) / 1000
        let m = total / 60
        let s = total % 60
        return String(format: "%02d:%02d", m, s)
    }
}
