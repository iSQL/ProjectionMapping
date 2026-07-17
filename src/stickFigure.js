// Procedural stick-figure pose generator shared by the 2D canvas renderer
// and the 3D line renderer.
//
// Local space: x = forward (direction of travel), y = up, origin at the hip.
// computePose returns { segments: [[x1,y1,x2,y2], ...], head: { x, y, r } }
// with all coordinates scaled so total figure height ~= `height`.

export function computePose({ phase, airborne, height, mode }) {
  if (mode === 'climb') return computeClimbPose(phase, height);
  const h = height;
  const legLen = 0.30 * h;
  const thigh = 0.16 * h;
  const shin = 0.16 * h;
  const torso = 0.34 * h;
  const upperArm = 0.13 * h;
  const foreArm = 0.12 * h;
  const headR = 0.10 * h;

  const segments = [];
  const hip = { x: 0, y: legLen };

  let lean, shoulder;

  if (airborne) {
    // Tucked jump pose: knees pulled up, arms swept back/up.
    lean = 0.25;
    shoulder = {
      x: hip.x + Math.sin(lean) * torso,
      y: hip.y + Math.cos(lean) * torso,
    };
    segments.push([hip.x, hip.y, shoulder.x, shoulder.y]);

    for (const side of [-1, 1]) {
      const kneeA = -1.4 + side * 0.25; // thigh raised forward
      const knee = {
        x: hip.x + Math.cos(kneeA + Math.PI / 2) * thigh,
        y: hip.y - Math.sin(kneeA + Math.PI / 2) * thigh * -1,
      };
      knee.x = hip.x + Math.sin(1.2 + side * 0.2) * thigh;
      knee.y = hip.y - Math.cos(1.2 + side * 0.2) * thigh * 0.4;
      const foot = { x: knee.x - 0.5 * shin, y: knee.y - 0.6 * shin };
      segments.push([hip.x, hip.y, knee.x, knee.y]);
      segments.push([knee.x, knee.y, foot.x, foot.y]);

      const elbow = {
        x: shoulder.x + side * 0.3 * upperArm - 0.5 * upperArm,
        y: shoulder.y - 0.3 * upperArm + side * 0.2 * upperArm,
      };
      const hand = { x: elbow.x - 0.4 * foreArm, y: elbow.y + 0.7 * foreArm };
      segments.push([shoulder.x, shoulder.y, elbow.x, elbow.y]);
      segments.push([elbow.x, elbow.y, hand.x, hand.y]);
    }
  } else {
    // Run cycle: legs and arms swing on opposite sine phases, slight
    // vertical bob, forward lean.
    const bob = Math.abs(Math.sin(phase)) * 0.03 * h;
    hip.y += bob;
    lean = 0.18;
    shoulder = {
      x: hip.x + Math.sin(lean) * torso,
      y: hip.y + Math.cos(lean) * torso,
    };
    segments.push([hip.x, hip.y, shoulder.x, shoulder.y]);

    for (const side of [-1, 1]) {
      const p = phase + (side === 1 ? 0 : Math.PI);

      // Leg: thigh swings around vertical, knee bends most on back-swing.
      const thighA = Math.sin(p) * 0.75; // + = forward
      const kneeBend = 0.5 + Math.max(0, -Math.sin(p)) * 1.1 + Math.max(0, Math.cos(p)) * 0.4;
      const knee = {
        x: hip.x + Math.sin(thighA) * thigh,
        y: hip.y - Math.cos(thighA) * thigh,
      };
      const shinA = thighA - kneeBend;
      const foot = {
        x: knee.x + Math.sin(shinA) * shin,
        y: knee.y - Math.cos(shinA) * shin,
      };
      segments.push([hip.x, hip.y, knee.x, knee.y]);
      segments.push([knee.x, knee.y, foot.x, foot.y]);

      // Arm: swings opposite the same-side leg, elbow always bent.
      const armA = Math.sin(p + Math.PI) * 0.7;
      const elbow = {
        x: shoulder.x + Math.sin(armA) * upperArm,
        y: shoulder.y - Math.cos(armA) * upperArm,
      };
      const foreA = armA + 0.9;
      const hand = {
        x: elbow.x + Math.sin(foreA) * foreArm,
        y: elbow.y - Math.cos(foreA) * foreArm,
      };
      segments.push([shoulder.x, shoulder.y, elbow.x, elbow.y]);
      segments.push([elbow.x, elbow.y, hand.x, hand.y]);
    }
  }

  const neckA = airborne ? 0.25 : 0.18;
  const head = {
    x: shoulder.x + Math.sin(neckA) * headR * 1.6,
    y: shoulder.y + Math.cos(neckA) * headR * 1.6,
    r: headR,
  };

  return { segments, head };
}

// Front-view ladder-climbing pose: torso vertical, arms overhead and legs
// alternating with phase, symmetric around x = 0.
function computeClimbPose(phase, height) {
  const h = height;
  const legLen = 0.3 * h;
  const torso = 0.34 * h;
  const headR = 0.1 * h;
  const segments = [];

  const hip = { x: 0, y: legLen };
  const shoulder = { x: 0, y: hip.y + torso };
  segments.push([hip.x, hip.y, shoulder.x, shoulder.y]);

  for (const side of [-1, 1]) {
    const lift = Math.sin(phase + (side === 1 ? 0 : Math.PI)) * 0.06 * h;

    // Leg: knee out to the side, foot on a rung; alternating lift.
    const knee = { x: side * 0.08 * h, y: hip.y - 0.13 * h + lift };
    const foot = { x: side * 0.05 * h, y: knee.y - 0.15 * h + lift * 0.5 };
    segments.push([hip.x, hip.y, knee.x, knee.y]);
    segments.push([knee.x, knee.y, foot.x, foot.y]);

    // Arm: reaching overhead, alternating with the opposite leg.
    const elbow = { x: side * 0.1 * h, y: shoulder.y + 0.06 * h - lift * 0.6 };
    const hand = { x: side * 0.06 * h, y: elbow.y + 0.13 * h - lift };
    segments.push([shoulder.x, shoulder.y, elbow.x, elbow.y]);
    segments.push([elbow.x, elbow.y, hand.x, hand.y]);
  }

  const head = { x: 0, y: shoulder.y + headR * 1.6, r: headR };
  return { segments, head };
}

// Draw a pose onto a 2D canvas context. (cx, cy) is the figure's ground
// point in canvas coords; canvas y grows downward so local y is flipped.
// dir = +1 facing right, -1 facing left.
export function drawPose2D(ctx, pose, cx, cy, dir, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;

  ctx.beginPath();
  for (const [x1, y1, x2, y2] of pose.segments) {
    ctx.moveTo(cx + dir * x1, cy - y1);
    ctx.lineTo(cx + dir * x2, cy - y2);
  }
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx + dir * pose.head.x, cy - pose.head.y, pose.head.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
