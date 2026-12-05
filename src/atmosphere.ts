// Time of day and the season. The day turns as the rounds go by (day, dusk, night, dawn) and
// at night the lamps, windows, shops and headlights come on. Each match has its own season:
// spring as painted, a brighter summer, a golden autumn with more leaves falling, and a cold
// winter with snow.

import * as THREE from "three";
import type { Season, Street } from "./street.ts";

interface Look {
  sky: number;
  sun: number;
  sunColor: number;
  hemi: number;
  hemiSky: number;
  hemiGround: number;
}

const DAY: Record<Season, Look> = {
  spring: { sky: 0xb6c8bb, sun: 2.4, sunColor: 0xfff0dc, hemi: 1.6, hemiSky: 0xf8f6ff, hemiGround: 0x8f8088 },
  summer: { sky: 0xb9d3d8, sun: 2.7, sunColor: 0xfff3d6, hemi: 1.7, hemiSky: 0xfafcff, hemiGround: 0x958a86 },
  autumn: { sky: 0xd3c4a6, sun: 2.3, sunColor: 0xffd6a0, hemi: 1.5, hemiSky: 0xfff1e0, hemiGround: 0x8a7468 },
  winter: { sky: 0xcbd4de, sun: 1.9, sunColor: 0xe9efff, hemi: 1.7, hemiSky: 0xf2f6ff, hemiGround: 0x8a8a98 },
};
const NIGHT: Look = {
  sky: 0x1f2539,
  sun: 0.55,
  sunColor: 0xa9bcff,
  hemi: 0.6,
  hemiSky: 0x7f8ec4,
  hemiGround: 0x352e3e,
};

// How dark each round is, as the day goes round: day, day, dusk, night, night, dawn.
const ROUND_NIGHT = [0, 0, 0.55, 1, 1, 0.3];
export const nightForRound = (roundsPlayed: number) => ROUND_NIGHT[roundsPlayed % ROUND_NIGHT.length];
export const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];

function dot(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.5, "rgba(255,255,255,0.8)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

// Snow settles and rain wets everything that faces up (roofs, ledges, the paving) by mixing
// into the painted colour in the shader; how much grows as the match goes on.
const COVER = { snow: { value: 0 }, wet: { value: 0 } };
const COVER_GLSL = `
{
  vec3 upNormal = inverseTransformDirection( normal, viewMatrix );
  float up = smoothstep( 0.5, 0.85, upNormal.y );
  float snow = clamp( uSnow * uCoverScale, 0.0, 1.0 ) * up;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.93, 0.95, 1.0 ), snow );
  float wet = clamp( uWet * uCoverScale, 0.0, 1.0 ) * up;
  diffuseColor.rgb *= 1.0 - 0.3 * wet;
  roughnessFactor = mix( roughnessFactor, 0.3, wet );
}
`;

// Where rain collects: long, thin pools in the gutters along both kerbs, and two shallow dips
// in the road, all on the asphalt and clear of the board, the benches, the coins, the cart,
// the car and the hopscotch. [x, z, length along the street, width across it]
const PUDDLES: [number, number, number, number][] = [
  [-4.72, -5.2, 2.2, 0.38],
  [-4.72, 5.9, 1.6, 0.34],
  [4.72, 1.9, 2.0, 0.36],
  [4.72, -4.4, 1.4, 0.32],
  [-1.6, -4.85, 0.9, 0.55],
  [2.0, 5.5, 1.0, 0.6],
];

// A soft, uneven pool shape: overlapping blobs, so no two puddles are perfect ovals.
function puddleTexture(seed: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  let r = seed * 97 + 13;
  const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 7; i++) {
    const [x, y] = [34 + rand() * 60, 34 + rand() * 60];
    const radius = 22 + rand() * 22;
    const g = ctx.createRadialGradient(x, y, radius * 0.4, x, y, radius);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(c);
}

export class Atmosphere {
  night = 0;
  private snowCover = 0;
  private wetness = 0;
  private target = 0;
  season: Season = "spring";
  private readonly scene: THREE.Scene;
  private readonly sun: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private street?: Street;
  private readonly snow: THREE.Points;
  private readonly snowSpeed: Float32Array;
  private readonly stars: THREE.Points;
  private readonly boardLight: THREE.SpotLight; // a warm light on the board at night: the game stays readable, the street stays dark
  private readonly rain: THREE.LineSegments;
  private readonly puddles: THREE.Mesh[] = [];
  private readonly a = new THREE.Color();
  private readonly b = new THREE.Color();

  constructor(scene: THREE.Scene, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight) {
    this.scene = scene;
    this.sun = sun;
    this.hemi = hemi;

    this.boardLight = new THREE.SpotLight(0xffecd0, 0, 22, 0.6, 0.75, 1);
    this.boardLight.position.set(0, 9, 1.4);
    this.boardLight.target.position.set(0, 0, 0.9); // the board and both benches
    // always on (at no brightness by day): switching a light on or off changes how many lights
    // every material's shader is built for, and rebuilding them all froze the game for half a
    // second at dusk and dawn
    scene.add(this.boardLight, this.boardLight.target);

    // Snow: flakes drifting down over the whole street, wrapped back to the top.
    const count = 2200;
    const positions = new Float32Array(count * 3);
    this.snowSpeed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions.set([(Math.random() - 0.5) * 30, Math.random() * 10, -18 + Math.random() * 28], i * 3);
      this.snowSpeed[i] = 0.5 + Math.random() * 0.6;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.snow = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ map: dot(), size: 0.09, transparent: true, depthWrite: false, opacity: 0.95 }),
    );
    this.snow.visible = false;
    this.snow.frustumCulled = false;
    scene.add(this.snow);

    // Rain: thin streaks falling fast, for spring showers.
    const drops = 1600;
    const rainPositions = new Float32Array(drops * 6);
    for (let i = 0; i < drops; i++) {
      const [x, y, z] = [(Math.random() - 0.5) * 30, Math.random() * 10, -18 + Math.random() * 28];
      rainPositions.set([x, y, z, x + 0.03, y - 0.32, z], i * 6);
    }
    const rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
    this.rain = new THREE.LineSegments(
      rainGeometry,
      new THREE.LineBasicMaterial({ color: 0xc9d6e6, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    this.rain.visible = false;
    this.rain.frustumCulled = false;
    scene.add(this.rain);
    PUDDLES.forEach(([x, z, length, width], i) => {
      const puddle = new THREE.Mesh(
        new THREE.PlaneGeometry(width, length),
        new THREE.MeshStandardMaterial({
          color: 0x4c5874,
          roughness: 0.06,
          metalness: 0.15,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
          alphaMap: puddleTexture(i + 1),
        }),
      );
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(x, -0.296, z); // just on the asphalt
      puddle.visible = false;
      scene.add(puddle);
      this.puddles.push(puddle);
    });

    // Stars, far up, only at night.
    const starPositions = new Float32Array(500 * 3);
    for (let i = 0; i < 500; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 0.25 + Math.random() * 0.75;
      starPositions.set([Math.cos(a) * 60 * (1 - up * 0.5), 18 + up * 30, -30 + Math.sin(a) * 40], i * 3);
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    this.stars = new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({
        map: dot(),
        size: 0.5,
        color: 0xfff6dc,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
      }),
    );
    scene.add(this.stars);
  }

  attach(street: Street): void {
    this.street = street;
    this.cover(street.group, 1);
    street.setSeason(this.season);
    street.setNight(this.night);
  }

  // Lets snow settle and rain wet this object's upward faces; `scale` < 1 for a lighter touch.
  cover(object: THREE.Object3D, scale: number): void {
    object.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const m = material as THREE.MeshStandardMaterial;
        if (!m.isMeshStandardMaterial || m.userData.covered || m.userData.noCover) continue; // things that move keep clean
        m.userData.covered = true;
        m.onBeforeCompile = (shader) => {
          shader.uniforms.uSnow = COVER.snow;
          shader.uniforms.uWet = COVER.wet;
          shader.uniforms.uCoverScale = { value: scale };
          shader.fragmentShader = shader.fragmentShader
            .replace(
              "void main() {",
              "uniform float uSnow;\nuniform float uWet;\nuniform float uCoverScale;\nvoid main() {",
            )
            .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${COVER_GLSL}`);
        };
        // one shader for every covered material: how thick the cover lies is a uniform, so the
        // board, the crates and the street don't need a shader each
        m.customProgramCacheKey = () => "cover";
        m.needsUpdate = true;
      }
    });
  }

  setSeason(season: Season): void {
    this.season = season;
    this.snow.visible = season === "winter";
    this.rain.visible = season === "spring";
    this.street?.setSeason(season);
    this.apply();
  }

  // A new match: the ground starts with a light dusting (or damp), and leaves are swept away.
  resetWeather(): void {
    this.snowCover = this.season === "winter" ? 0.3 : 0;
    this.wetness = this.season === "spring" ? 0.25 : 0;
    this.street?.reset();
  }

  // The darkness to move toward (0 day … 1 night); `now` jumps there at once.
  setNight(target: number, now = false): void {
    this.target = target;
    if (now) {
      this.night = target;
      this.apply();
    }
  }

  private apply(): void {
    const day = DAY[this.season];
    const n = this.night;
    const mix = (d: number, k: number) => this.a.setHex(d).lerp(this.b.setHex(k), n);
    const sky = mix(day.sky, NIGHT.sky).clone();
    (this.scene.background as THREE.Color).copy(sky);
    (this.scene.fog as THREE.Fog).color.copy(sky);
    this.sun.intensity = THREE.MathUtils.lerp(day.sun, NIGHT.sun, n);
    this.sun.color.copy(mix(day.sunColor, NIGHT.sunColor));
    this.hemi.intensity = THREE.MathUtils.lerp(day.hemi, NIGHT.hemi, n);
    this.hemi.color.copy(mix(day.hemiSky, NIGHT.hemiSky));
    this.hemi.groundColor.copy(mix(day.hemiGround, NIGHT.hemiGround));
    (this.stars.material as THREE.PointsMaterial).opacity = Math.max(0, n - 0.4) / 0.6;
    this.boardLight.intensity = n * 30;
    this.street?.setNight(n);
  }

  update(dt: number, time: number): void {
    // what falls, piles up: snow over about two and a half minutes, rain soaks in faster
    if (this.season === "winter") this.snowCover = Math.min(0.92, this.snowCover + dt / 150);
    else this.snowCover = Math.max(0, this.snowCover - dt / 20);
    if (this.season === "spring") this.wetness = Math.min(1, this.wetness + dt / 60);
    else this.wetness = Math.max(0, this.wetness - dt / 20);
    COVER.snow.value = this.snowCover;
    COVER.wet.value = this.wetness;
    for (const p of this.puddles) {
      p.visible = this.wetness > 0.05;
      const grow = 0.35 + this.wetness * 0.65; // they fill up as it keeps raining
      p.scale.set(grow, 0.5 + grow * 0.5, 1);
    }
    if (this.rain.visible) {
      const position = this.rain.geometry.getAttribute("position") as THREE.BufferAttribute;
      const p = position.array as Float32Array;
      for (let i = 0; i < p.length; i += 6) {
        const fall = 9 * dt;
        p[i + 1] -= fall;
        p[i + 4] -= fall;
        if (p[i + 4] < -0.3) {
          p[i + 1] += 10;
          p[i + 4] += 10;
        }
      }
      position.needsUpdate = true;
    }
    if (Math.abs(this.night - this.target) > 0.001) {
      this.night += Math.sign(this.target - this.night) * Math.min(Math.abs(this.target - this.night), dt / 3); // ~3 s to turn
      this.apply();
    }
    if (this.snow.visible) {
      const position = this.snow.geometry.getAttribute("position") as THREE.BufferAttribute;
      const p = position.array as Float32Array;
      for (let i = 0; i < this.snowSpeed.length; i++) {
        p[i * 3 + 1] -= this.snowSpeed[i] * dt;
        p[i * 3] += Math.sin(time * 0.8 + i) * 0.15 * dt;
        if (p[i * 3 + 1] < -0.3) p[i * 3 + 1] = 10;
      }
      position.needsUpdate = true;
    }
  }
}
