import type { ArenaEntry, FreeModel, FreeModelsResponse, MediaArenaKind } from "./schemas.js";

interface DemoSeed {
  slug: string;
  name: string;
  creator: string;
  release: string;
  outputPrice: number;
  inputPrice: number;
  intelligence: number;
  engineering: number;
  speed: number;
  /** USD per Intelligence Index task. */
  taskCost: number;
  /** USD for the whole Intelligence Index run. */
  totalCost: number;
}

const SEEDS: DemoSeed[] = [
  { slug: "kestrel-1", name: "Kestrel 1", creator: "Kestrel Labs", release: "2026-03-02", outputPrice: 0.6, inputPrice: 0.3, intelligence: 61.2, engineering: 52.4, speed: 240, taskCost: 0.28, totalCost: 407 },
  { slug: "nimbus-mini-3", name: "Nimbus Mini 3", creator: "Nimbus AI", release: "2026-02-14", outputPrice: 0.9, inputPrice: 0.2, intelligence: 63.8, engineering: 50.2, speed: 310, taskCost: 0.39, totalCost: 545 },
  { slug: "quarry-8b", name: "Quarry 8B", creator: "Quarry Systems", release: "2025-11-20", outputPrice: 0.35, inputPrice: 0.18, intelligence: 57.4, engineering: 47.0, speed: 285, taskCost: 0.21, totalCost: 315 },
  { slug: "halcyon-t", name: "Halcyon Turbo", creator: "Halcyon", release: "2026-04-01", outputPrice: 1.2, inputPrice: 0.6, intelligence: 65.1, engineering: 58.9, speed: 260, taskCost: 0.55, totalCost: 739 },
  { slug: "bramble-3b", name: "Bramble 3B", creator: "Bramble", release: "2025-09-12", outputPrice: 0.15, inputPrice: 0.1, intelligence: 52.6, engineering: 40.1, speed: 350, taskCost: 0.12, totalCost: 191 },
  { slug: "lumen-lite", name: "Lumen Lite", creator: "Lumen Forge", release: "2026-01-27", outputPrice: 0.5, inputPrice: 0.25, intelligence: 60.0, engineering: 49.5, speed: 205, taskCost: 0.3, totalCost: 432 },
  { slug: "kestrel-1-max", name: "Kestrel 1 Max", creator: "Kestrel Labs", release: "2026-05-19", outputPrice: 15.0, inputPrice: 5.0, intelligence: 71.8, engineering: 66.3, speed: 180, taskCost: 4.8, totalCost: 4740 },
  { slug: "nimbus-omni", name: "Nimbus Omni", creator: "Nimbus AI", release: "2026-03-30", outputPrice: 25.0, inputPrice: 8.0, intelligence: 74.2, engineering: 69.0, speed: 150, taskCost: 6.3, totalCost: 5950 },
  { slug: "quarry-frontier", name: "Quarry Frontier", creator: "Quarry Systems", release: "2025-12-08", outputPrice: 40.0, inputPrice: 15.0, intelligence: 76.5, engineering: 72.4, speed: 120, taskCost: 9.3, totalCost: 8170 },
  { slug: "halcyon-pro", name: "Halcyon Pro", creator: "Halcyon", release: "2026-02-02", outputPrice: 12.5, inputPrice: 4.0, intelligence: 70.6, engineering: 68.8, speed: 165, taskCost: 4.5, totalCost: 4490 },
  { slug: "lumen-forge-x2", name: "Lumen Forge X2", creator: "Lumen Forge", release: "2026-06-11", outputPrice: 60.0, inputPrice: 20.0, intelligence: 77.9, engineering: 74.1, speed: 95, taskCost: 11, totalCost: 9350 },
  { slug: "bramble-72b", name: "Bramble 72B", creator: "Bramble", release: "2025-10-05", outputPrice: 8.5, inputPrice: 3.0, intelligence: 69.4, engineering: 64.9, speed: 190, taskCost: 3.8, totalCost: 3890 },
  { slug: "kestrel-flash", name: "Kestrel Flash", creator: "Kestrel Labs", release: "2025-08-30", outputPrice: 0.08, inputPrice: 0.05, intelligence: 31.4, engineering: 24.0, speed: 420, taskCost: 0.072, totalCost: 121 },
  { slug: "nimbus-nano", name: "Nimbus Nano", creator: "Nimbus AI", release: "2025-07-22", outputPrice: 0.12, inputPrice: 0.06, intelligence: 34.9, engineering: 26.8, speed: 380, taskCost: 0.092, totalCost: 151 },
  { slug: "quarry-mini", name: "Quarry Mini", creator: "Quarry Systems", release: "2025-12-01", outputPrice: 0.2, inputPrice: 0.1, intelligence: 40.2, engineering: 33.5, speed: 300, taskCost: 0.13, totalCost: 206 },
  { slug: "halcyon-s", name: "Halcyon S", creator: "Halcyon", release: "2025-05-14", outputPrice: 0.07, inputPrice: 0.04, intelligence: 27.6, engineering: 19.4, speed: 460, taskCost: 0.062, totalCost: 105 },
  { slug: "bramble-basic", name: "Bramble Basic", creator: "Bramble", release: "2026-01-05", outputPrice: 0.25, inputPrice: 0.12, intelligence: 44.0, engineering: 38.2, speed: 275, taskCost: 0.16, totalCost: 247 },
  { slug: "lumen-sprint", name: "Lumen Sprint", creator: "Lumen Forge", release: "2025-10-19", outputPrice: 0.18, inputPrice: 0.09, intelligence: 38.5, engineering: 30.1, speed: 330, taskCost: 0.11, totalCost: 177 },
  { slug: "kestrel-legacy-xl", name: "Kestrel Legacy XL", creator: "Kestrel Labs", release: "2024-11-11", outputPrice: 22.0, inputPrice: 9.0, intelligence: 48.3, engineering: 40.5, speed: 110, taskCost: 6.7, totalCost: 6260 },
  { slug: "nimbus-echo", name: "Nimbus Echo", creator: "Nimbus AI", release: "2025-03-08", outputPrice: 18.0, inputPrice: 7.0, intelligence: 51.2, engineering: 44.6, speed: 125, taskCost: 5.9, totalCost: 5640 },
  { slug: "quarry-titan", name: "Quarry Titan", creator: "Quarry Systems", release: "2025-06-25", outputPrice: 35.0, inputPrice: 14.0, intelligence: 55.0, engineering: 47.8, speed: 105, taskCost: 8.6, totalCost: 7680 },
  { slug: "halcyon-max", name: "Halcyon Max", creator: "Halcyon", release: "2025-09-30", outputPrice: 28.0, inputPrice: 11.0, intelligence: 58.6, engineering: 52.0, speed: 130, taskCost: 7.6, totalCost: 6930 },
  { slug: "bramble-xl", name: "Bramble XL", creator: "Bramble", release: "2024-12-17", outputPrice: 9.5, inputPrice: 3.5, intelligence: 46.7, engineering: 39.9, speed: 160, taskCost: 4.2, totalCost: 4240 },
  { slug: "lumen-titan-2", name: "Lumen Titan 2", creator: "Lumen Forge", release: "2026-04-28", outputPrice: 50.0, inputPrice: 18.0, intelligence: 60.4, engineering: 55.3, speed: 90, taskCost: 10, totalCost: 8670 },
  { slug: "kestrel-1-mid", name: "Kestrel 1 Mid", creator: "Kestrel Labs", release: "2026-05-02", outputPrice: 2.4, inputPrice: 1.0, intelligence: 62.9, engineering: 56.0, speed: 230, taskCost: 0.99, totalCost: 1230 },
  { slug: "nimbus-flow", name: "Nimbus Flow", creator: "Nimbus AI", release: "2026-02-25", outputPrice: 3.8, inputPrice: 1.4, intelligence: 64.7, engineering: 60.1, speed: 210, taskCost: 1.3, totalCost: 1560 },
  { slug: "quarry-blend", name: "Quarry Blend", creator: "Quarry Systems", release: "2026-01-15", outputPrice: 6.0, inputPrice: 2.2, intelligence: 67.3, engineering: 63.5, speed: 175, taskCost: 2.1, totalCost: 2370 },
  { slug: "halcyon-studio", name: "Halcyon Studio", creator: "Halcyon", release: "2025-12-20", outputPrice: 4.5, inputPrice: 1.8, intelligence: 66.0, engineering: 62.2, speed: 195, taskCost: 1.6, totalCost: 1860 },
  { slug: "bramble-path", name: "Bramble Path", creator: "Bramble", release: "2026-03-18", outputPrice: 2.9, inputPrice: 1.2, intelligence: 63.5, engineering: 57.8, speed: 220, taskCost: 1.1, totalCost: 1350 },
  { slug: "lumen-axis", name: "Lumen Axis", creator: "Lumen Forge", release: "2026-04-09", outputPrice: 5.5, inputPrice: 2.0, intelligence: 66.8, engineering: 61.4, speed: 185, taskCost: 1.9, totalCost: 2170 },
  { slug: "kestrel-orbit", name: "Kestrel Orbit", creator: "Kestrel Labs", release: "2026-02-11", outputPrice: 7.5, inputPrice: 2.8, intelligence: 68.1, engineering: 64.0, speed: 170, taskCost: 2.5, totalCost: 2740 },
  { slug: "nimbus-quant", name: "Nimbus Quant", creator: "Nimbus AI", release: "2026-05-27", outputPrice: 11.0, inputPrice: 4.2, intelligence: 70.0, engineering: 65.8, speed: 155, taskCost: 3.2, totalCost: 3370 },
  { slug: "quarry-pulse", name: "Quarry Pulse", creator: "Quarry Systems", release: "2026-03-07", outputPrice: 1.6, inputPrice: 0.7, intelligence: 59.8, engineering: 51.7, speed: 250, taskCost: 0.68, totalCost: 889 },
  { slug: "halcyon-drift", name: "Halcyon Drift", creator: "Halcyon", release: "2025-11-02", outputPrice: 0.95, inputPrice: 0.45, intelligence: 56.3, engineering: 45.9, speed: 295, taskCost: 0.43, totalCost: 594 },
  // A free model, as the live data has: $0 token prices, and an index cost of
  // exactly $0.00 because that cost is worked out from the prices.
  { slug: "bramble-open", name: "Bramble Open", creator: "Bramble", release: "2025-04-03", outputPrice: 0, inputPrice: 0, intelligence: 24.8, engineering: 17.5, speed: 140, taskCost: 0, totalCost: 0 },
];

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * The other five Capability Indexes sit a fixed step from the intelligence
 * score, plus a small per-model wobble so the rows are not parallel. Every
 * seventh model has no healthcare score, as some live models do.
 */
function capabilityScores(seed: DemoSeed, index: number) {
  const score = (offset: number, step: number) =>
    round(seed.intelligence + offset + ((index * step) % 5) - 2, 1);
  return {
    artificial_analysis_engineering_index: seed.engineering,
    artificial_analysis_finance_and_accounting_index: score(-1.5, 3),
    artificial_analysis_strategy_and_ops_index: score(2, 4),
    artificial_analysis_legal_index: score(-3, 7),
    artificial_analysis_healthcare_and_medical_index: index % 7 === 6 ? null : score(-2.5, 6),
    artificial_analysis_economics_index: score(1, 8),
  };
}

export function demoModels(): FreeModel[] {
  return SEEDS.map((seed, index) => ({
    id: `demo-model-${index + 1}`,
    name: seed.name,
    slug: seed.slug,
    release_date: seed.release,
    model_creator: { id: `demo-creator-${seed.creator}`, name: seed.creator },
    evaluations: {
      artificial_analysis_intelligence_index: seed.intelligence,
      ...capabilityScores(seed, index),
    },
    artificial_analysis_intelligence_index_cost: {
      total_cost: seed.totalCost,
      cost_per_task: { total_cost: seed.taskCost },
    },
    pricing: {
      price_1m_input_tokens: seed.inputPrice,
      price_1m_output_tokens: seed.outputPrice,
      price_1m_cache_hit_tokens: seed.inputPrice > 0 ? round(seed.inputPrice * 0.25) : null,
      price_1m_cache_write_tokens: seed.inputPrice > 0 ? round(seed.inputPrice * 1.25) : null,
    },
    performance_v3: {
      mean_output_tokens_per_second: seed.speed,
      mean_time_to_first_token_seconds: 0.5,
      mean_time_to_first_answer_token_seconds: 2.4,
    },
  }));
}

export function demoModelsResponse(): FreeModelsResponse {
  return {
    tier: "free",
    intelligence_index_version: 5,
    pagination: { page: 1, page_size: 200, total_pages: 1, has_more: false },
    data: demoModels(),
  };
}

const ARENA_SEEDS: Record<MediaArenaKind, Array<{ slug: string; name: string; creator: string; elo: number; ci: number | null }>> = {
  tts: [
    { slug: "voiceforge-tts-2", name: "VoiceForge TTS 2", creator: "VoiceForge", elo: 1240, ci: 22 },
    { slug: "chime-studio", name: "Chime Studio", creator: "Chime", elo: 1187, ci: 19 },
    { slug: "echovox-mini", name: "EchoVox Mini", creator: "EchoVox", elo: 1102, ci: null },
  ],
  image: [
    { slug: "pixel-forge-xl", name: "PixelForge XL", creator: "PixelForge", elo: 1312, ci: 18 },
    { slug: "canvas-prime", name: "Canvas Prime", creator: "Canvas AI", elo: 1264, ci: 21 },
    { slug: "sketch-lite", name: "Sketch Lite", creator: "Sketch Labs", elo: 1198, ci: 16 },
  ],
  video: [
    { slug: "reel-maker-pro", name: "ReelMaker Pro", creator: "ReelMaker", elo: 1288, ci: 24 },
    { slug: "motion-mini", name: "Motion Mini", creator: "Motion AI", elo: 1210, ci: 20 },
    { slug: "clip-forge", name: "ClipForge", creator: "ClipForge", elo: 1156, ci: null },
  ],
  img2vid: [
    { slug: "frameflow-1", name: "FrameFlow 1", creator: "FrameFlow", elo: 1225, ci: 17 },
    { slug: "animatrix-s", name: "Animatrix S", creator: "Animatrix", elo: 1174, ci: 19 },
    { slug: "vid-bridge", name: "VidBridge", creator: "Bridge Media", elo: 1099, ci: 15 },
  ],
  "music-instrumental": [
    { slug: "symphonia-i", name: "Symphonia I", creator: "Symphonia", elo: 1201, ci: 14 },
    { slug: "beat-lab", name: "Beat Lab", creator: "Beat Lab", elo: 1144, ci: 18 },
    { slug: "tone-craft", name: "ToneCraft", creator: "ToneCraft", elo: 1088, ci: null },
  ],
  "music-vocals": [
    { slug: "aria-vox", name: "Aria Vox", creator: "Aria", elo: 1233, ci: 20 },
    { slug: "chorus-mini", name: "Chorus Mini", creator: "Chorus", elo: 1167, ci: 17 },
    { slug: "verse-forge", name: "VerseForge", creator: "VerseForge", elo: 1115, ci: 16 },
  ],
};

export function demoArena(kind: MediaArenaKind): ArenaEntry[] {
  return ARENA_SEEDS[kind].map((seed, index) => ({
    id: `demo-arena-${kind}-${index + 1}`,
    name: seed.name,
    slug: seed.slug,
    model_creator: { id: `demo-arena-creator-${seed.creator}`, name: seed.creator },
    elo: seed.elo,
    ci_95: seed.ci,
  }));
}

export function demoArenas(): Record<MediaArenaKind, ArenaEntry[]> {
  return {
    tts: demoArena("tts"),
    image: demoArena("image"),
    video: demoArena("video"),
    img2vid: demoArena("img2vid"),
    "music-instrumental": demoArena("music-instrumental"),
    "music-vocals": demoArena("music-vocals"),
  };
}
