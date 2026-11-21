// A hex board of chunky tiles: pale mustard tops on dusty mauve sides, like the reference.
// Pointy-top hexes in offset rows; row 0 is the far (enemy) side.

import * as THREE from "three";

export const HEX_SIZE = 0.62; // centre to corner
export const TILE_HEIGHT = 0.32;
const GAP = 0.05;

const TOP_SHADES = [0xe3da98, 0xddd38e, 0xe7dfa3];
const SIDE = 0x96707d;
const HOVER = 0xf2ebbb;

export interface Tile {
  col: number;
  row: number;
  center: THREE.Vector3; // middle of the top face
  mesh: THREE.Mesh;
  top: THREE.MeshStandardMaterial;
  shade: number;
}

export class Board {
  readonly group = new THREE.Group();
  readonly tiles: Tile[] = [];
  private hovered?: Tile;

  constructor(cols: number, rows: number) {
    const geometry = new THREE.CylinderGeometry(HEX_SIZE - GAP, HEX_SIZE - GAP * 1.6, TILE_HEIGHT, 6);
    const side = new THREE.MeshStandardMaterial({ color: SIDE, roughness: 1 });
    const width = Math.sqrt(3) * HEX_SIZE;
    const offset = new THREE.Vector3((width * (cols - 0.5)) / 2, 0, (1.5 * HEX_SIZE * (rows - 1)) / 2);

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const shade = TOP_SHADES[(col * 7 + row * 5) % TOP_SHADES.length];
        const top = new THREE.MeshStandardMaterial({ color: shade, roughness: 1 });
        // CylinderGeometry groups: side, top cap, bottom cap.
        const mesh = new THREE.Mesh(geometry, [side, top, side]);
        const x = width * (col + 0.5 * (row & 1)) - offset.x;
        const z = 1.5 * HEX_SIZE * row - offset.z;
        mesh.position.set(x, -TILE_HEIGHT / 2, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const tile: Tile = { col, row, center: new THREE.Vector3(x, 0, z), mesh, top, shade };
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
    if (this.hovered) this.hovered.top.color.setHex(this.hovered.shade);
    this.hovered = tile;
    if (tile) tile.top.color.setHex(HOVER);
  }
}
