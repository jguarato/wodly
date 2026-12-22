// RASCUNHO EXPERIMENTAL para Apple Watch (watchOS 10+) — não compilado neste ambiente.

import SwiftUI

struct ContentView: View {
    @StateObject private var model = WorkoutModel()

    var body: some View {
        Group {
            if let result = model.result {
                SummaryView(result: result) {
                    model.discard()
                }
            } else if model.running {
                ActiveView(model: model)
            } else {
                SetupView(model: model)
            }
        }
        .preferredColorScheme(.dark)
    }
}

private let lime = Color(red: 0.847, green: 1.0, blue: 0.243)
private let bone = Color(red: 0.957, green: 0.949, blue: 0.918)

struct SetupView: View {
    @ObservedObject var model: WorkoutModel

    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                Text("FORJA")
                    .font(.system(size: 26, weight: .black, design: .rounded))
                    .foregroundStyle(lime)
                ForEach(WatchMode.allCases) { mode in
                    Button {
                        model.mode = mode
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(mode.title)
                                .font(.headline)
                            Text(mode.subtitle)
                                .font(.caption2)
                                .opacity(0.7)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(10)
                        .background(
                            RoundedRectangle(cornerRadius: 12)
                                .fill(model.mode == mode ? lime.opacity(0.25) : Color.white.opacity(0.08))
                        )
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(model.mode == mode ? lime : Color.clear, lineWidth: 2)
                        )
                    }
                    .buttonStyle(.plain)
                }
                Button {
                    model.start()
                } label: {
                    Text("Iniciar")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(lime)
                .foregroundStyle(.black)
            }
            .padding(.horizontal, 4)
        }
    }
}

struct ActiveView: View {
    @ObservedObject var model: WorkoutModel
    @State private var holdProgress: CGFloat = 0

    var body: some View {
        VStack(spacing: 4) {
            Text(model.mode.title.uppercased())
                .font(.caption2.weight(.bold))
                .foregroundStyle(lime)
            Text(WorkoutModel.format(model.displayMs))
                .font(.system(size: 42, weight: .black, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(model.paused ? Color.gray : bone)
                .minimumScaleFactor(0.6)
                .lineLimit(1)

            Button {
                model.addRound()
            } label: {
                Text("+1 ROUND")
                    .font(.headline.weight(.black))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
            }
            .buttonStyle(.plain)
            .background(RoundedRectangle(cornerRadius: 12).fill(lime))
            .foregroundStyle(.black)
            .disabled(model.paused)

            HStack(spacing: 8) {
                Button {
                    model.togglePause()
                } label: {
                    Image(systemName: model.paused ? "play.fill" : "pause.fill")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                Text("\(model.rounds) rounds")
                    .font(.footnote.weight(.semibold))
                    .frame(maxWidth: .infinity)
            }

            if model.paused {
                Text("PAUSADO")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(.orange)
            } else {
                // Segurar 2 s encerra o treino (ou use o procedimento de "segure para finalizar").
                ZStack {
                    Capsule()
                        .fill(Color.white.opacity(0.12))
                    Capsule()
                        .fill(Color.orange)
                        .scaleEffect(x: holdProgress, anchor: .leading)
                    Text("Segure para finalizar")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(bone)
                        .padding(.vertical, 8)
                }
                .frame(height: 30)
                .contentShape(Capsule())
                .gesture(
                    LongPressGesture(minimumDuration: 2.0, maximumDistance: 30)
                        .onChanged { _ in
                            withAnimation(.linear(duration: 2.0)) { holdProgress = 1 }
                        }
                        .onEnded { _ in
                            model.finish(completed: true)
                            holdProgress = 0
                        }
                )
                .simultaneousGesture(
                    DragGesture(minimumDistance: 0)
                        .onEnded { _ in
                            if model.result == nil {
                                withAnimation(.easeOut(duration: 0.15)) { holdProgress = 0 }
                            }
                        }
                )
            }
        }
        .padding(.horizontal, 2)
    }
}

struct SummaryView: View {
    let result: WatchResult
    let onDone: () -> Void

    var body: some View {
        ScrollView {
            VStack(spacing: 6) {
                Text("TREINO CONCLUÍDO")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(lime)
                if result.mode == .amrap {
                    Text("\(result.rounds)")
                        .font(.system(size: 44, weight: .black, design: .rounded))
                        .foregroundStyle(bone)
                    Text(result.rounds == 1 ? "round" : "rounds")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                } else {
                    Text(WorkoutModel.format(result.elapsedMs))
                        .font(.system(size: 38, weight: .black, design: .rounded))
                        .foregroundStyle(bone)
                }
                Text("Relógio ativo \(WorkoutModel.format(result.elapsedMs))")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                Text("Rascunho watchOS: salvar no diário depende de WatchConnectivity com o iPhone.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                Button("Concluir", action: onDone)
                    .buttonStyle(.borderedProminent)
                    .tint(lime)
                    .foregroundStyle(.black)
            }
            .padding(.horizontal, 4)
        }
    }
}
