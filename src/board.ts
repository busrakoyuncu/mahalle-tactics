// A hex board of chunky tiles like the reference diorama: rounded corners, a soft bevel
// where the pale painted top rolls over into the mauve side, and a slightly uneven,
// hand-laid placement. Pointy-top hexes in offset rows; row 0 is the far (enemy) side.

import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

export const HEX_SIZE = 0.62; // centre to corner, before the gap
export const TILE_HEIGHT = 0.32;
const GAP = 0.05;
const BEVEL = 0.05; // how far the top edge rounds over
const CORNER = 0.08; // corner rounding

const SIDE = 0x96707d;
const ENEMY_SIDE = 0xa05f68; // the rival's half: a warmer, redder clay
const ENEMY_TOP = 0xf4cdc4; // and a rose wash over its asphalt
const HOVER = new THREE.Color(0x2a2730);
const NO_GLOW = new THREE.Color(0x000000);

// One tile shape for the whole board. The top is at y=0; the faces that look up (the top
// and the upper half of the bevel) form group 0, everything else group 1.
function tileGeometry(): THREE.BufferGeometry {
  const radius = HEX_SIZE - GAP - BEVEL; // the bevel adds its size back around the outline
  const corners = Array.from({ length: 6 }, (_, k) => {
    const a = Math.PI / 2 + (k * Math.PI) / 3; // corners toward ±z after the extrusion is stood up
    return new THREE.Vector2(Math.cos(a) * radius, Math.sin(a) * radius);
  });
  const shape = new THREE.Shape();
  corners.forEach((c, i) => {
    const before = c.clone().add(corners[(i + 5) % 6].clone().sub(c).setLength(CORNER));
    const after = c.clone().add(corners[(i + 1) % 6].clone().sub(c).setLength(CORNER));
    if (i === 0) shape.moveTo(before.x, before.y);
    else shape.lineTo(before.x, before.y);
    shape.quadraticCurveTo(c.x, c.y, after.x, after.y);
  });
  shape.closePath();

  let geometry: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: TILE_HEIGHT - 2 * BEVEL,
    bevelEnabled: true,
    bevelThickness: BEVEL,
    bevelSize: BEVEL,
    bevelSegments: 5,
    curveSegments: 4,
  });
  geometry.rotateX(-Math.PI / 2); // extrude upward
  geometry.computeBoundingBox();
  geometry.translate(0, -geometry.boundingBox!.max.y, 0);

  // Weld the seams so the bevel shades as one smooth curve.
  geometry.deleteAttribute("normal");
  geometry.deleteAttribute("uv");
  geometry = mergeVertices(geometry);
  geometry.computeVertexNormals();

  // Planar UVs from above, so the painted top sits on the hexagon.
  const position = geometry.getAttribute("position");
  const uv = new Float32Array(position.count * 2);
  const span = 2 * (HEX_SIZE - GAP);
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = position.getX(i) / span + 0.5;
    uv[i * 2 + 1] = 0.5 - position.getZ(i) / span;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));

  // Split the triangles: facing up → painted top, the rest → mauve side.
  const index = geometry.getIndex()!;
  const up: number[] = [];
  const rest: number[] = [];
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let t = 0; t < index.count; t += 3) {
    const tri = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    a.fromBufferAttribute(position, tri[0]);
    b.fromBufferAttribute(position, tri[1]);
    c.fromBufferAttribute(position, tri[2]);
    const normal = b.sub(a).cross(c.sub(a)).normalize();
    (normal.y > 0.55 ? up : rest).push(...tri);
  }
  geometry.setIndex([...up, ...rest]);
  geometry.clearGroups();
  geometry.addGroup(0, up.length, 0);
  geometry.addGroup(up.length, rest.length, 1);
  return geometry;
}

// The painted top: warm gray mahalle asphalt with fine grit, the odd darker repaired patch
// and thin tar-sealed cracks. Each seed paints a different tile.
function paintedTop(seed: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  let random = seed * 9301 + 49297;
  const rand = () => (random = (random * 9301 + 49297) % 233280) / 233280;
  const at = (margin = 0.2) => size * (margin + rand() * (1 - 2 * margin));

  // Base: a slightly lighter, dustier middle where feet wear it.
  const base = ctx.createRadialGradient(size * 0.47, size * 0.44, size * 0.05, size / 2, size / 2, size * 0.55);
  base.addColorStop(0, "#9a959e");
  base.addColorStop(0.7, "#8a8590");
  base.addColorStop(1, "#7d7884");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Broad, faint tone changes, as if painted with a wide brush.
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(170, 164, 174, 0.18)" : "rgba(98, 92, 104, 0.14)";
    ctx.beginPath();
    ctx.ellipse(
      at(),
      at(),
      size * (0.1 + rand() * 0.14),
      size * (0.05 + rand() * 0.07),
      rand() * Math.PI,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Now and then a repaired patch: a slightly darker, crooked rectangle.
  if (seed % 5 === 2 || seed % 5 === 4) {
    const [cx, cy, w, h, turn] = [
      at(0.3),
      at(0.3),
      size * (0.12 + rand() * 0.1),
      size * (0.09 + rand() * 0.08),
      (rand() - 0.5) * 0.6,
    ];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(turn);
    ctx.fillStyle = "rgba(104, 98, 110, 0.4)";
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = "rgba(150, 144, 156, 0.3)";
    ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // Grit: lots of tiny light and dark stones.
  for (let i = 0; i < 2600; i++) {
    const light = rand() > 0.55;
    ctx.fillStyle = light ? `rgba(196, 190, 198, ${0.25 + rand() * 0.35})` : `rgba(78, 72, 84, ${0.2 + rand() * 0.3})`;
    const r = 0.8 + rand() * (light ? 1.6 : 1.2);
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Thin cracks sealed with tar: wandering dark lines with a short branch.
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const crack = (x: number, y: number, angle: number, steps: number, width: number) => {
    ctx.strokeStyle = "rgba(58, 52, 62, 0.75)";
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < steps; s++) {
      angle += (rand() - 0.5) * 0.9;
      x += Math.cos(angle) * size * 0.035;
      y += Math.sin(angle) * size * 0.035;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    return [x, y, angle] as const;
  };
  for (let c = 0; c < 1 + (seed % 2); c++) {
    const [x, y, angle] = crack(at(0.25), at(0.25), rand() * Math.PI * 2, 6 + Math.floor(rand() * 5), 3);
    crack(x, y, angle + (rand() > 0.5 ? 1 : -1) * 0.9, 3, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export interface Tile {
  col: number;
  row: number;
  center: THREE.Vector3; // middle of the top face
  mesh: THREE.Mesh;
  top: THREE.MeshStandardMaterial;
}

export class Board {
  readonly group = new THREE.Group();
  readonly tiles: Tile[] = [];
  private hovered?: Tile;

  constructor(cols: number, rows: number) {
    const geometry = tileGeometry();
    const side = new THREE.MeshStandardMaterial({ color: SIDE, roughness: 1 });
    const enemySide = new THREE.MeshStandardMaterial({ color: ENEMY_SIDE, roughness: 1 });
    const tops = [1, 2, 3, 4, 5].map((seed) => paintedTop(seed)); // five paintings, so neighbours differ
    const width = Math.sqrt(3) * HEX_SIZE;
    const offset = new THREE.Vector3((width * (cols - 0.5)) / 2, 0, (1.5 * HEX_SIZE * (rows - 1)) / 2);
    let random = 1234;
    const jitter = (amount: number) => ((random = (random * 9301 + 49297) % 233280) / 233280 - 0.5) * amount;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        // Each tile turns its painting a different way (a clone shares the canvas).
        const map = tops[(col * 3 + row * 2) % tops.length].clone();
        map.center.set(0.5, 0.5);
        map.rotation = ((col * 5 + row * 3) % 6) * (Math.PI / 3);
        const theirs = row < rows / 2;
        const top = new THREE.MeshStandardMaterial({ map, roughness: 1, color: theirs ? ENEMY_TOP : 0xffffff });
        const mesh = new THREE.Mesh(geometry, [top, theirs ? enemySide : side]);
        const x = width * (col + 0.5 * (row & 1)) - offset.x;
        const z = 1.5 * HEX_SIZE * row - offset.z;
        // Laid by hand: each tile a touch higher or lower, turned and tipped a little.
        const y = jitter(0.025);
        mesh.position.set(x, y, z);
        mesh.rotation.set(jitter(0.02), jitter(0.06), jitter(0.02));
        mesh.scale.setScalar(0.985 + jitter(0.03));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const tile: Tile = { col, row, center: new THREE.Vector3(x, y, z), mesh, top };
        mesh.userData.tile = tile;
        this.tiles.push(tile);
        this.group.add(mesh);
      }
    }
  }

  tile(col: number, row: number): Tile {
    const tile = this.tiles.find((t) => t.col === col && t.row === row);
    if (!tile) throw new Error(`No tile at ${col},${row}`);
    return tile;
  }

  hover(tile?: Tile): void {
    if (this.hovered) this.hovered.top.emissive.copy(NO_GLOW);
    this.hovered = tile;
    if (tile) tile.top.emissive.copy(HOVER);
  }
}
