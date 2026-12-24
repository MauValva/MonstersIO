import { Bounds, Container, Graphics, Text } from "pixi.js";
import { getLevelProgress, type ProgressRules } from "./level-progress";

const STYLE = {
  width: 72,
  height: 10,
  labelHeight: 21,
  gap: 6,
  returnGap: 18,
  returnSeconds: 0.2,
  slidePixelsPerSecond: 360,
  maxSlideSeconds: 1 / 60,
  actorHeadroom: 26,
  orbitPadding: 30,
  fillSeconds: 0.13,
  shineSeconds: 0.28,
} as const;

export function createLevelProgressAnimation(initialRules: ProgressRules) {
  let rules = initialRules;
  let previous = 0;
  let previousDelivered = 0;
  let gained = 0;
  let fraction = 0;
  let pending = 0;
  let count = 0;
  let elapsed = 0;
  let start = 0;
  const frame = { visible: false, fill: 0, shine: 0, bonus: 0 };

  function clearSequence() {
    pending = count = elapsed = start = 0;
    frame.shine = frame.bonus = 0;
  }

  function reset() {
    clearSequence();
    previous = previousDelivered = gained = fraction = frame.fill = 0;
    frame.visible = false;
  }

  function update(delivered: number, carried: number, dt: number) {
    if (carried <= 0) {
      reset();
      return frame;
    }
    if (carried !== previous || delivered !== previousDelivered) {
      const progress = getLevelProgress(rules, delivered, carried);
      if (carried < previous || (previous > 0 && delivered !== previousDelivered)) {
        clearSequence();
      } else if (progress.gained > gained) {
        if (!pending) start = frame.fill;
        pending += progress.gained - gained;
      }
      previous = carried;
      previousDelivered = delivered;
      gained = progress.gained;
      fraction = progress.fraction;
    }
    frame.visible = true;
    frame.shine = frame.bonus = 0;
    const cycle = STYLE.fillSeconds + STYLE.shineSeconds;
    if (pending) elapsed += dt;
    while (pending && elapsed >= cycle) {
      pending -= 1;
      count += 1;
      elapsed -= cycle;
      start = 0;
    }
    if (!pending) {
      clearSequence();
      frame.fill = fraction;
    } else {
      frame.fill = start + (1 - start) * Math.min(1, elapsed / STYLE.fillSeconds);
      if (elapsed >= STYLE.fillSeconds) {
        frame.bonus = count + 1;
        frame.shine = 1 - (elapsed - STYLE.fillSeconds) / STYLE.shineSeconds;
      }
    }
    return frame;
  }

  return {
    update,
    setWorld(nextRules: ProgressRules) {
      rules = nextRules;
      reset();
    },
  };
}

const halfWidth = STYLE.width / 2;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function createLevelProgressPlacement() {
  const position = { x: 0, y: 0 };
  const columns: number[] = [];
  const rows: number[] = [];
  let offsetX = 0;
  let offsetY = 0;
  let targetX = 0;
  let targetY = 0;
  let centerClearTime = 0;
  let placed = false;

  // Reserve space for the +N label even between flashes.
  function overlap(x: number, y: number, obstacles: readonly number[], gap: number) {
    let area = 0;
    for (let i = 0; i < obstacles.length; i += 4) {
      const width = Math.min(x + halfWidth + gap, obstacles[i + 2]) -
        Math.max(x - halfWidth - gap, obstacles[i]);
      const height = Math.min(y + STYLE.height + gap, obstacles[i + 3]) -
        Math.max(y - STYLE.labelHeight - gap, obstacles[i + 1]);
      if (width > 0 && height > 0) area += width * height;
    }
    return area;
  }

  function chooseTarget(
    x: number, y: number, minX: number, maxX: number, minY: number, maxY: number,
    obstacles: readonly number[], side: number,
  ) {
    columns.length = rows.length = 0;
    columns.push(x, minX, maxX);
    rows.push(y, minY, maxY);
    for (let i = 0; i < obstacles.length; i += 4) {
      columns.push(clamp(obstacles[i] - halfWidth - STYLE.gap, minX, maxX));
      columns.push(clamp(obstacles[i + 2] + halfWidth + STYLE.gap, minX, maxX));
      rows.push(clamp(obstacles[i + 1] - STYLE.height - STYLE.gap, minY, maxY));
      rows.push(clamp(obstacles[i + 3] + STYLE.labelHeight + STYLE.gap, minY, maxY));
    }
    let bestRank = Infinity;
    let bestCost = Infinity;
    for (let i = 0; i < columns.length; i += 1) {
      const column = columns[i];
      for (let j = 0; j < rows.length; j += 1) {
        const row = rows[j];
        const area = overlap(column, row, obstacles, STYLE.gap);
        const sameSide = side === 0 || Math.sign(column - x) === side;
        const cost = 2 * (column - x) ** 2 + (row - y) ** 2;
        // Keep the current side if possible, and try above the orbit before going lower.
        const rank = area > 0 ? 5 + area : column === x && row === y ? 4 :
          (sameSide ? 0 : 2) + (row > y ? 1 : 0);
        if (rank < bestRank || (rank === bestRank && cost < bestCost)) {
          bestRank = rank;
          bestCost = cost;
          targetX = column - x;
          targetY = row - y;
        }
      }
    }
  }

  function update(
    playerX: number, playerY: number, actorHeight: number, orbitHeight: number,
    width: number, height: number, dt: number, obstacles: readonly number[],
  ) {
    const minX = Math.min(halfWidth + STYLE.gap, width / 2);
    const maxX = width - minX;
    const minY = Math.min(STYLE.labelHeight + STYLE.gap, height / 2);
    const maxY = Math.max(minY, height - STYLE.height - STYLE.gap);
    const orbitTop = orbitHeight > 0 ? orbitHeight + STYLE.orbitPadding : 0;
    const normalY = playerY - Math.max(actorHeight + STYLE.actorHeadroom, orbitTop) -
      STYLE.gap - STYLE.height;
    const x = clamp(playerX, minX, maxX);
    const y = clamp(normalY, minY, maxY);
    const centered = targetX === 0 && targetY === 0;
    const clear = overlap(x, y, obstacles, centered ? STYLE.gap : STYLE.returnGap) === 0;
    centerClearTime = clear && !centered ? centerClearTime + dt : 0;
    if (clear && (centered || centerClearTime >= STYLE.returnSeconds)) {
      targetX = targetY = 0;
    } else {
      const heldX = clamp(x + targetX, minX, maxX) - x;
      const heldY = clamp(y + targetY, minY, maxY) - y;
      if ((heldX || heldY) && overlap(x + heldX, y + heldY, obstacles, STYLE.gap) === 0) {
        targetX = heldX;
        targetY = heldY;
      } else {
        chooseTarget(x, y, minX, maxX, minY, maxY, obstacles, Math.sign(targetX));
      }
    }

    const goalX = x + targetX - playerX;
    const goalY = y + targetY - playerY;
    const dx = goalX - offsetX;
    const dy = goalY - offsetY;
    const distance = Math.hypot(dx, dy);
    const step = STYLE.slidePixelsPerSecond * Math.min(dt, STYLE.maxSlideSeconds);
    if (!placed || distance <= step) {
      offsetX = goalX;
      offsetY = goalY;
    } else {
      offsetX += dx * step / distance;
      offsetY += dy * step / distance;
    }
    position.x = clamp(playerX + offsetX, minX, maxX);
    position.y = clamp(playerY + offsetY, minY, maxY);
    offsetX = position.x - playerX;
    offsetY = position.y - playerY;
    placed = true;
    return position;
  }

  return {
    update,
    reset() {
      placed = false;
      targetX = targetY = centerClearTime = 0;
    },
  };
}

type Placement = {
  guidance: Container;
  arrow: Container;
  nestLabel: Container;
  hud: readonly Container[];
};

function createPlacement({ guidance, arrow, nestLabel, hud }: Placement) {
  const placement = createLevelProgressPlacement();
  const bounds = new Bounds();
  const obstacles: number[] = [];

  function addObstacle(node: Container) {
    if (!node.visible) return;
    node.getBounds(false, bounds);
    if (bounds.minX < bounds.maxX && bounds.minY < bounds.maxY) {
      obstacles.push(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
    }
  }

  return {
    reset: placement.reset,
    update(
      container: Container, x: number, y: number, actorHeight: number, orbitHeight: number,
      width: number, height: number, dt: number,
    ) {
      obstacles.length = 0;
      if (guidance.visible) {
        addObstacle(arrow);
        addObstacle(nestLabel);
      }
      for (let i = 0; i < hud.length; i += 1) addObstacle(hud[i]);
      const position = placement.update(x, y, actorHeight, orbitHeight, width, height, dt, obstacles);
      container.position.set(position.x, position.y);
    },
  };
}

export function createLevelProgressIndicator(rules: ProgressRules, placement: Placement) {
  const animation = createLevelProgressAnimation(rules);
  const place = createPlacement(placement);
  const container = new Container();
  container.label = "level-progress-indicator";
  container.visible = false;
  container.eventMode = "none";
  const { width, height } = STYLE;
  const track = new Graphics().roundRect(-width / 2, 0, width, height, height / 2)
    .fill(0x152436).stroke({ color: 0xfff1b1, width: 1 });
  const fill = new Graphics().roundRect(0, 0, width - 4, height - 4, (height - 4) / 2)
    .fill(0xffce51);
  fill.position.set(2 - width / 2, 2);
  const shine = new Graphics().roundRect(-width / 2, 0, width, height, height / 2)
    .fill(0xfff4ba);
  const bonus = new Text({
    text: "",
    style: {
      fontFamily: "Arial", fontSize: 16, fontWeight: "700", fill: 0xfff4ba,
      stroke: { color: 0x152436, width: 3 },
    },
  });
  bonus.anchor.set(0.5, 1);
  bonus.y = -2;
  container.addChild(track, fill, shine, bonus);
  let displayedBonus = 0;

  return {
    container,
    setWorld(nextRules: ProgressRules) {
      animation.setWorld(nextRules);
      place.reset();
      container.visible = false;
    },
    update(
      delivered: number, carried: number, dt: number, x: number, y: number,
      actorHeight: number, orbitHeight: number, width: number, height: number,
    ) {
      const frame = animation.update(delivered, carried, dt);
      if (!frame.visible) {
        if (container.visible) place.reset();
        container.visible = false;
        return;
      }
      place.update(container, x, y, actorHeight, orbitHeight, width, height, dt);
      container.visible = true;
      fill.visible = frame.fill > 0;
      fill.scale.x = frame.fill;
      shine.visible = frame.shine > 0;
      shine.alpha = frame.shine;
      bonus.visible = frame.bonus > 0;
      bonus.alpha = Math.min(1, frame.shine * 2.5);
      if (frame.bonus && frame.bonus !== displayedBonus) {
        displayedBonus = frame.bonus;
        bonus.text = `+${frame.bonus}`;
      }
    },
  };
}
