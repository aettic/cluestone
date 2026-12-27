import SwiftUI

let winColor = Color(red: 0x5c / 255, green: 0xc9 / 255, blue: 0x6b / 255)
let lossColor = Color(red: 0xe5 / 255, green: 0x53 / 255, blue: 0x4b / 255)

/// The app's win ring (src/components/games/win-ring.tsx): wins in green clockwise from the top,
/// then losses in red, a small gap between them, and the win rate in the middle. Draws don't count.
struct WinRing: View {
  let wins: Int
  let losses: Int
  let size: CGFloat

  /// The gap between the arcs, in degrees, as in the app.
  private let gapDegrees = 3.0

  var body: some View {
    let decided = wins + losses
    let stroke = size * 0.15
    let gap = wins > 0 && losses > 0 ? gapDegrees / 360 : 0
    let winShare = decided > 0 ? Double(wins) / Double(decided) : 0

    ZStack {
      if decided == 0 {
        Circle().stroke(Color.white.opacity(0.35), lineWidth: stroke)
      }
      if wins > 0 {
        arc(from: gap / 2, to: max(winShare - gap / 2, gap / 2), color: winColor, stroke: stroke)
      }
      if losses > 0 {
        arc(from: winShare + gap / 2, to: max(1 - gap / 2, winShare + gap / 2), color: lossColor, stroke: stroke)
      }
      Text(decided > 0 ? "\(Int((winShare * 100).rounded()))%" : "–")
        .font(.system(size: size * 0.2, weight: .medium))
        .foregroundStyle(.white)
    }
    .padding(stroke / 2)
    .frame(width: size, height: size)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(
      decided > 0
        ? "\(Int((winShare * 100).rounded())) percent win rate: \(wins) wins, \(losses) losses"
        : "No wins or losses yet")
  }

  private func arc(from: Double, to: Double, color: Color, stroke: CGFloat) -> some View {
    Circle()
      .trim(from: from, to: to)
      .stroke(color, style: StrokeStyle(lineWidth: stroke, lineCap: .butt))
      .rotationEffect(.degrees(-90))
  }
}
