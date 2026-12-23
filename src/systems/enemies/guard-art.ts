import type { Graphics } from "pixi.js";

export type GuardArtState = "walk" | "warn" | "chase" | "close" | "idle";

// Provisional crab drawn with Graphics; the animated artwork replaces this function.
export function drawGuardCrab(
  graphics: Graphics,
  state: GuardArtState,
  direction: number,
  time: number,
) {
  graphics.clear();
  graphics.rotation = direction;
  const moving = state === "walk" || state === "chase";
  const strideRate = state === "chase" ? 16 : 9;
  const raised = state === "warn";
  const snapping = state === "chase";

  for (const side of [-1, 1]) {
    for (let leg = 0; leg < 3; leg += 1) {
      const swing = moving
        ? Math.sin(time * strideRate + leg * 1.4 + (side < 0 ? Math.PI : 0)) * 9
        : 0;
      const baseX = -24 + leg * 20;
      graphics
        .moveTo(baseX, side * 32)
        .lineTo(baseX + swing, side * 58)
        .stroke({ color: 0x8a2b20, width: 7 });
    }
  }

  for (const side of [-1, 1]) {
    const clawX = raised ? 44 : 50;
    const clawY = side * (raised ? 56 : 44);
    const clawPhase = time * (snapping ? 22 : 3) + (side < 0 ? Math.PI : 0);
    const open =
      state === "close" ? 0 :
      raised ? 16 :
      snapping ? 6 + Math.sin(clawPhase) * 6 :
      8 + Math.sin(clawPhase) * 2;
    graphics
      .moveTo(30, side * 26)
      .lineTo(clawX - 6, clawY - side * 4)
      .stroke({ color: 0x8a2b20, width: 11 });
    graphics
      .circle(clawX, clawY, 17)
      .fill(0xd8543c)
      .stroke({ color: 0x7a2318, width: 4 });
    graphics
      .circle(clawX + 16, clawY + side * open * 0.6, 9)
      .fill(0xe86a4f)
      .stroke({ color: 0x7a2318, width: 3 });
    graphics
      .circle(clawX + 16, clawY - side * open * 0.6, 9)
      .fill(0xe86a4f)
      .stroke({ color: 0x7a2318, width: 3 });
  }

  graphics
    .ellipse(0, 0, 50, 38)
    .fill(0xd8543c)
    .stroke({ color: 0x7a2318, width: 5 });
  graphics.ellipse(-10, -8, 26, 16).fill({ color: 0xffb199, alpha: 0.35 });

  const eyeLift = raised ? 4 : 0;
  for (const side of [-1, 1]) {
    graphics
      .moveTo(34, side * 14)
      .lineTo(40, side * (20 + eyeLift))
      .stroke({ color: 0x7a2318, width: 6 });
    graphics
      .circle(42, side * (22 + eyeLift), 10)
      .fill(0xffffff)
      .stroke({ color: 0x7a2318, width: 3 });
    graphics.circle(46, side * (22 + eyeLift), 5).fill(0x18263b);
  }
}
