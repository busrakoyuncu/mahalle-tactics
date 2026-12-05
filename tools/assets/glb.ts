// Just enough GLB handling to read and rename animation clips without a 3D library.
// A GLB is a 12-byte header, a JSON chunk, then a binary chunk we copy untouched.

const MAGIC = 0x46546c67; // "glTF"
const JSON_CHUNK = 0x4e4f534a; // "JSON"

interface GltfMaterial {
  pbrMetallicRoughness?: { baseColorTexture?: unknown; baseColorFactor?: number[]; [key: string]: unknown };
  emissiveTexture?: unknown;
  emissiveFactor?: number[];
  [key: string]: unknown;
}

interface GltfJson {
  animations?: { name?: string }[];
  materials?: GltfMaterial[];
  meshes?: { primitives: { attributes: Record<string, number> }[] }[];
  accessors?: {
    bufferView?: number;
    byteOffset?: number;
    count: number;
    componentType: number;
    type: string;
    min?: number[];
    max?: number[];
  }[];
  bufferViews?: { byteOffset?: number; byteStride?: number }[];
  [key: string]: unknown;
}

// ---- head weights ---------------------------------------------------------------------

const COMPONENT_SIZE: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };

// Riggers often blend the face between the neck and head bones, so the mouth and chin
// stretch whenever the head turns. Above the head joint, move every vertex with the head
// alone, blending in over a short band (ramp, as a share of the model's height) so the
// neck still bends smoothly. Only vertices already tied to the head or neck are touched.
export function stiffenHead(glb: Buffer, ramp = 0.03): { glb: Buffer; changed: number } {
  const json = readGlbJson(glb) as GltfJson & {
    skins?: { joints: number[]; inverseBindMatrices?: number }[];
    nodes?: { name?: string }[];
  };
  const skin = json.skins?.[0];
  const names = skin?.joints.map((n) => json.nodes?.[n]?.name);
  const head = names?.indexOf("Head") ?? -1;
  const neck = names?.indexOf("Neck") ?? -1;
  if (!skin || head < 0 || skin.inverseBindMatrices === undefined) return { glb, changed: 0 };

  const out = Buffer.from(glb);
  const binStart = 20 + glb.readUInt32LE(12) + 8;
  const at = (accessorIndex: number, i: number, c: number) => {
    const a = json.accessors![accessorIndex];
    const view = json.bufferViews![a.bufferView!];
    const size = COMPONENT_SIZE[a.componentType];
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type] ?? 1;
    return binStart + (view.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * (view.byteStride ?? size * width) + c * size;
  };
  const read = (accessorIndex: number, i: number, c: number) => {
    const type = json.accessors![accessorIndex].componentType;
    const offset = at(accessorIndex, i, c);
    return type === 5126
      ? out.readFloatLE(offset)
      : type === 5123
        ? out.readUInt16LE(offset)
        : type === 5125
          ? out.readUInt32LE(offset)
          : out.readUInt8(offset);
  };
  const write = (accessorIndex: number, i: number, c: number, value: number) => {
    const type = json.accessors![accessorIndex].componentType;
    const offset = at(accessorIndex, i, c);
    if (type === 5126) out.writeFloatLE(value, offset);
    else if (type === 5123) out.writeUInt16LE(value, offset);
    else if (type === 5125) out.writeUInt32LE(value, offset);
    else out.writeUInt8(value, offset);
  };

  // Head joint height in bind pose: the translation of its inverse bind matrix's inverse.
  const m = Array.from({ length: 16 }, (_, k) => read(skin.inverseBindMatrices!, head, k)); // column-major
  const [a, b, c, d, e, f, g, h, k] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
  const t = [m[12], m[13], m[14]];
  // y of -A⁻¹·t, using the second row of A⁻¹.
  const headY = -(-(d * k - f * g) * t[0] + (a * k - c * g) * t[1] - (a * f - c * d) * t[2]) / det;

  let changed = 0;
  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives) {
      const attrs = primitive.attributes;
      const sets = [
        [attrs.JOINTS_0, attrs.WEIGHTS_0],
        [attrs.JOINTS_1, attrs.WEIGHTS_1],
      ].filter((s): s is [number, number] => s[0] !== undefined && s[1] !== undefined);
      if (!sets.length || attrs.POSITION === undefined) continue;
      if (sets.some(([, w]) => json.accessors![w].componentType !== 5126)) {
        throw new Error("Can't adjust skin weights: expected float weights");
      }
      const position = json.accessors![attrs.POSITION];
      const band = ramp * ((position.max?.[1] ?? 1) - (position.min?.[1] ?? 0));

      for (let i = 0; i < position.count; i++) {
        const share = Math.min(1, Math.max(0, (read(attrs.POSITION, i, 1) - headY) / band));
        if (share === 0) continue;
        const weights = new Map<number, number>();
        for (const [joints, ws] of sets) {
          for (let s = 0; s < 4; s++) {
            const w = read(ws, i, s);
            if (w > 0) weights.set(read(joints, i, s), (weights.get(read(joints, i, s)) ?? 0) + w);
          }
        }
        if (!weights.has(head) && !weights.has(neck)) continue; // e.g. a hand raised above the head
        for (const [joint, w] of weights) weights.set(joint, w * (1 - share));
        weights.set(head, (weights.get(head) ?? 0) + share);
        const top = [...weights].sort((x, y) => y[1] - x[1]).slice(0, 4);
        const total = top.reduce((sum, [, w]) => sum + w, 0);
        sets.forEach(([joints, ws], setIndex) => {
          for (let s = 0; s < 4; s++) {
            const [joint, w] = setIndex === 0 ? (top[s] ?? [0, 0]) : [0, 0];
            write(joints, i, s, joint);
            write(ws, i, s, w / total);
          }
        });
        changed++;
      }
    }
  }
  return { glb: changed ? writeGlbJson(out, json) : glb, changed };
}

export type Facing = "+x" | "-x" | "-z";

// Turns from the given facing to +Z, as a quarter or half turn about the up axis.
const TURNS: Record<Facing, (x: number, z: number) => [number, number]> = {
  "+x": (x, z) => [-z, x],
  "-x": (x, z) => [z, -x],
  "-z": (x, z) => [-x, -z],
};

// Riggers expect a character to face +Z. Some meshers return it facing another way, so
// turn the vertex data itself (positions, normals, tangents) rather than adding a node
// rotation that a rigger might ignore.
export function faceForward(glb: Buffer, from: Facing): Buffer {
  const json = readGlbJson(glb);
  const out = Buffer.from(glb);
  const binStart = 20 + glb.readUInt32LE(12) + 8;
  const turn = TURNS[from];
  const done = new Set<number>();

  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives) {
      for (const attribute of ["POSITION", "NORMAL", "TANGENT"]) {
        const index = primitive.attributes[attribute];
        if (index === undefined || done.has(index)) continue;
        done.add(index);
        const accessor = json.accessors![index];
        if (accessor.componentType !== 5126 || accessor.bufferView === undefined) {
          throw new Error(`Can't turn ${attribute}: expected plain float data`);
        }
        const view = json.bufferViews![accessor.bufferView];
        const stride = view.byteStride ?? (accessor.type === "VEC4" ? 16 : 12);
        const start = binStart + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
        for (let i = 0; i < accessor.count; i++) {
          const at = start + i * stride;
          const [x, z] = turn(out.readFloatLE(at), out.readFloatLE(at + 8));
          out.writeFloatLE(x, at);
          out.writeFloatLE(z, at + 8);
        }
        if (attribute === "POSITION" && accessor.min && accessor.max) {
          const corners = [turn(accessor.min[0], accessor.min[2]), turn(accessor.max[0], accessor.max[2])];
          accessor.min = [
            Math.min(corners[0][0], corners[1][0]),
            accessor.min[1],
            Math.min(corners[0][1], corners[1][1]),
          ];
          accessor.max = [
            Math.max(corners[0][0], corners[1][0]),
            accessor.max[1],
            Math.max(corners[0][1], corners[1][1]),
          ];
        }
      }
    }
  }
  return writeGlbJson(out, json);
}

export function readGlbJson(glb: Buffer): GltfJson {
  if (glb.length < 20 || glb.readUInt32LE(0) !== MAGIC || glb.readUInt32LE(16) !== JSON_CHUNK) {
    throw new Error("Not a GLB file");
  }
  const length = glb.readUInt32LE(12);
  return JSON.parse(glb.subarray(20, 20 + length).toString("utf8"));
}

export function writeGlbJson(glb: Buffer, json: GltfJson): Buffer {
  const rest = glb.subarray(20 + glb.readUInt32LE(12));
  const text = Buffer.from(JSON.stringify(json), "utf8");
  const padded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + padded.length + rest.length, 8);
  header.writeUInt32LE(padded.length, 12);
  header.writeUInt32LE(JSON_CHUNK, 16);
  return Buffer.concat([header, padded, rest]);
}

export function animationNames(glb: Buffer): string[] {
  return (readGlbJson(glb).animations ?? []).map((a, i) => a.name ?? `animation_${i}`);
}

// Some meshers put the painted texture in the emissive slot on a black base colour, so the
// model glows evenly and ignores the scene's light. Move it to base colour instead.
export function emissiveToBaseColour(glb: Buffer): { glb: Buffer; changed: number } {
  const json = readGlbJson(glb);
  let changed = 0;
  for (const material of json.materials ?? []) {
    const pbr = (material.pbrMetallicRoughness ??= {});
    if (!material.emissiveTexture || pbr.baseColorTexture) continue;
    pbr.baseColorTexture = material.emissiveTexture;
    pbr.baseColorFactor = [1, 1, 1, 1];
    delete material.emissiveTexture;
    delete material.emissiveFactor;
    changed++;
  }
  return { glb: changed ? writeGlbJson(glb, json) : glb, changed };
}

export function renameAnimations(glb: Buffer, names: Map<string, string>): Buffer {
  const json = readGlbJson(glb);
  for (const animation of json.animations ?? []) {
    const name = animation.name && names.get(animation.name);
    if (name) animation.name = name;
  }
  return writeGlbJson(glb, json);
}
