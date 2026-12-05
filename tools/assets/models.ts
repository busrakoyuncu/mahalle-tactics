// fal.ai endpoints the asset pipeline uses, with list prices in USD (checked 2026-11-21).
// fal outputs differ per model, so each entry also knows where its file URL is.

// fal outputs are loosely typed JSON; each model reads only the fields it needs.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type FalOutput = any;

export type Texture = "none" | "standard" | "hd";

// character: rigged unit · prop: belongs to a character · scenery: street building or object
// · texture: a flat painted image, no 3D model
export type AssetKind = "character" | "prop" | "scenery" | "texture";

export interface MeshSettings {
  kind: AssetKind;
  texture: Texture;
  faces: number;
}

export interface ImageModel {
  label: string;
  endpoint: string;
  price(resolution: string): number;
}

export const IMAGE_MODELS: Record<string, ImageModel> = {
  "nano-banana-pro": {
    label: "Nano Banana Pro",
    endpoint: "fal-ai/nano-banana-pro",
    price: (resolution) => (resolution === "4K" ? 0.3 : 0.15),
  },
  "nano-banana-2": {
    label: "Nano Banana 2",
    endpoint: "fal-ai/nano-banana-2",
    price: (resolution) => ({ "0.5K": 0.06, "1K": 0.08, "2K": 0.12, "4K": 0.16 })[resolution] ?? 0.08,
  },
};

export interface Mesher {
  label: string;
  endpoint: string;
  facing?: "+x" | "-x" | "-z"; // which way its models face, when that isn't +Z
  input(imageUrl: string, settings: MeshSettings): Record<string, unknown>;
  price(settings: MeshSettings): number;
  glbUrl(output: FalOutput): string | undefined;
}

export const MESHERS: Record<string, Mesher> = {
  // $0.30 with standard texture. Follows the image closely, including its pose.
  "tripo-h3.1": {
    label: "Tripo H3.1",
    endpoint: "tripo3d/h3.1/image-to-3d",
    facing: "+x", // seen on Mom's model-001 (2026-11-21)
    input: (image_url, s) => ({
      image_url,
      texture: s.texture !== "none",
      pbr: false, // the toon shader only needs base colour
      texture_quality: s.texture === "hd" ? "detailed" : "standard",
      geometry_quality: "standard",
      face_limit: s.faces,
    }),
    price: (s) => ({ none: 0.2, standard: 0.3, hd: 0.4 })[s.texture],
    glbUrl: (out) => out?.model_mesh?.url ?? out?.model_urls?.glb?.url,
  },
  // $1.20 textured. Can force an A-pose and remeshes to a clean polycount.
  "meshy-7.1": {
    label: "Meshy 7.1",
    endpoint: "meshy/v7.1/image-to-3d",
    input: (image_url, s) => ({
      image_url,
      should_texture: s.texture !== "none",
      enable_pbr: false,
      target_polycount: s.faces,
      should_remesh: true,
      topology: "triangle",
      ...(s.kind === "character" ? { pose_mode: "a-pose" } : {}),
    }),
    price: (s) => (s.texture === "none" ? 0.8 : 1.2),
    glbUrl: (out) => out?.model_glb?.url,
  },
  // Builds a real low-poly mesh (clean quads, few faces) instead of simplifying a dense one.
  // fal's page says $0.20, its price list $0.40; we plan with the higher figure.
  "hyper3d-lowpoly": {
    label: "Hyper3D Low Poly",
    endpoint: "hyper3d/lowpoly/image-to-3d",
    input: (image_url, s) => ({
      image_urls: [image_url],
      image_labels: ["F"],
      face_count: s.faces,
      mesh_mode: "Quad",
      material: s.texture === "none" ? "None" : "Shaded",
      texture_mode: s.texture === "hd" ? "high" : "medium",
      geometry_file_format: "glb",
    }),
    price: () => 0.4,
    glbUrl: (out) => out?.model_mesh?.url,
  },
};

// Rigs a GLB and bakes up to 10 stock animations into one GLB, for $0.20 a request.
// Animation ids: POST https://fal.run/hyper3d/rigging/animations (free).
export const RIGGER = {
  label: "Hyper3D Rigging",
  endpoint: "hyper3d/rigging",
  price: 0.2,
  maxAnimations: 10,
};
