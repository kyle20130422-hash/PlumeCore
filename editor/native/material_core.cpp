#include <stdint.h>

#if defined(__clang__) || defined(__GNUC__)
  #define PC_MATERIAL_EXPORT __attribute__((visibility("default")))
#else
  #define PC_MATERIAL_EXPORT
#endif

// PlumeCore2D native material parameter core.
// The fixed float buffer is an intentionally small C ABI shared with JS/WASM.
// No heap, exceptions, RTTI, or platform-specific graphics APIs are required.

extern "C" {
  enum MaterialSlot : int {
    OPACITY = 0,
    EMISSION = 1,
    ROUGHNESS = 2,
    METALLIC = 3,
    REFLECTIVITY = 4,
    IOR = 5,
    REFRACTION = 6,
    TRANSMISSION = 7,
    FROST = 8,
    THICKNESS = 9,
    TINT_R = 10,
    TINT_G = 11,
    TINT_B = 12,
    EMISSION_R = 13,
    EMISSION_G = 14,
    EMISSION_B = 15,
    CLEARCOAT = 16,
    CLEARCOAT_ROUGHNESS = 17,
    MIRROR_BLUR = 18,
    GLOW_RADIUS = 19,
    DISTORTION_X = 20,
    DISTORTION_Y = 21,
    CASTS_SHADOW = 22,
    BLEND_MODE = 23,
    MODEL_ID = 24,
    SLOT_COUNT = 25
  };

  static float materialBuffer[SLOT_COUNT] = {
    1.0f, 0.0f, 0.55f, 0.0f, 0.0f, 1.45f, 0.0f, 0.0f, 0.0f, 0.15f,
    1.0f, 1.0f, 1.0f, 1.0f, 1.0f, 1.0f, 0.0f, 0.25f, 0.0f, 12.0f,
    0.0f, 0.0f, 1.0f, 0.0f, 0.0f
  };

  static float clampf(float v, float lo, float hi, float fallback) {
    if (!(v == v)) return fallback; // NaN
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
  }

  PC_MATERIAL_EXPORT float* pc_material_buffer() {
    return materialBuffer;
  }

  PC_MATERIAL_EXPORT int pc_material_version() {
    return 1;
  }

  // Normalizes every numeric parameter in-place and returns the supported model id.
  PC_MATERIAL_EXPORT int pc_material_normalize() {
    materialBuffer[OPACITY] = clampf(materialBuffer[OPACITY], 0.0f, 1.0f, 1.0f);
    materialBuffer[EMISSION] = clampf(materialBuffer[EMISSION], 0.0f, 8.0f, 0.0f);
    materialBuffer[ROUGHNESS] = clampf(materialBuffer[ROUGHNESS], 0.0f, 1.0f, 0.55f);
    materialBuffer[METALLIC] = clampf(materialBuffer[METALLIC], 0.0f, 1.0f, 0.0f);
    materialBuffer[REFLECTIVITY] = clampf(materialBuffer[REFLECTIVITY], 0.0f, 1.0f, 0.0f);
    materialBuffer[IOR] = clampf(materialBuffer[IOR], 1.0f, 2.5f, 1.45f);
    materialBuffer[REFRACTION] = clampf(materialBuffer[REFRACTION], 0.0f, 1.0f, 0.0f);
    materialBuffer[TRANSMISSION] = clampf(materialBuffer[TRANSMISSION], 0.0f, 1.0f, 0.0f);
    materialBuffer[FROST] = clampf(materialBuffer[FROST], 0.0f, 1.0f, 0.0f);
    materialBuffer[THICKNESS] = clampf(materialBuffer[THICKNESS], 0.0f, 5.0f, 0.15f);
    for (int i = TINT_R; i <= TINT_B; ++i) materialBuffer[i] = clampf(materialBuffer[i], 0.0f, 1.0f, 1.0f);
    for (int i = EMISSION_R; i <= EMISSION_B; ++i) materialBuffer[i] = clampf(materialBuffer[i], 0.0f, 1.0f, 1.0f);
    materialBuffer[CLEARCOAT] = clampf(materialBuffer[CLEARCOAT], 0.0f, 1.0f, 0.0f);
    materialBuffer[CLEARCOAT_ROUGHNESS] = clampf(materialBuffer[CLEARCOAT_ROUGHNESS], 0.0f, 1.0f, 0.25f);
    materialBuffer[MIRROR_BLUR] = clampf(materialBuffer[MIRROR_BLUR], 0.0f, 24.0f, 0.0f);
    materialBuffer[GLOW_RADIUS] = clampf(materialBuffer[GLOW_RADIUS], 0.0f, 160.0f, 12.0f);
    materialBuffer[DISTORTION_X] = clampf(materialBuffer[DISTORTION_X], -32.0f, 32.0f, 0.0f);
    materialBuffer[DISTORTION_Y] = clampf(materialBuffer[DISTORTION_Y], -32.0f, 32.0f, 0.0f);
    materialBuffer[CASTS_SHADOW] = materialBuffer[CASTS_SHADOW] >= 0.5f ? 1.0f : 0.0f;
    materialBuffer[BLEND_MODE] = clampf(materialBuffer[BLEND_MODE], 0.0f, 3.0f, 0.0f);
    materialBuffer[MODEL_ID] = clampf(materialBuffer[MODEL_ID], 0.0f, 6.0f, 0.0f);
    return static_cast<int>(materialBuffer[MODEL_ID]);
  }

  // Schlick Fresnel approximation used by reflective and dielectric material passes.
  PC_MATERIAL_EXPORT float pc_material_fresnel(float cosine) {
    cosine = clampf(cosine, 0.0f, 1.0f, 1.0f);
    const float ior = clampf(materialBuffer[IOR], 1.0f, 2.5f, 1.45f);
    const float ratio = (ior - 1.0f) / (ior + 1.0f);
    const float dielectricF0 = ratio * ratio;
    const float metallic = clampf(materialBuffer[METALLIC], 0.0f, 1.0f, 0.0f);
    const float reflectivity = clampf(materialBuffer[REFLECTIVITY], 0.0f, 1.0f, 0.0f);
    const float baseF0 = dielectricF0 * (1.0f - metallic) + reflectivity * metallic;
    const float oneMinus = 1.0f - cosine;
    const float oneMinus2 = oneMinus * oneMinus;
    const float oneMinus5 = oneMinus2 * oneMinus2 * oneMinus;
    return clampf(baseF0 + (1.0f - baseF0) * oneMinus5, 0.0f, 1.0f, dielectricF0);
  }

  PC_MATERIAL_EXPORT float pc_material_glow_radius() {
    return clampf(materialBuffer[GLOW_RADIUS] * materialBuffer[EMISSION] * 2.0f, 0.0f, 160.0f, 0.0f);
  }

  PC_MATERIAL_EXPORT float pc_material_refraction_offset(int axis) {
    const float distortion = axis == 0 ? materialBuffer[DISTORTION_X] : materialBuffer[DISTORTION_Y];
    const float ior = clampf(materialBuffer[IOR], 1.0f, 2.5f, 1.45f);
    const float depth = clampf(materialBuffer[THICKNESS], 0.0f, 5.0f, 0.15f);
    return clampf(distortion * materialBuffer[REFRACTION] * (0.5f + depth) / ior, -32.0f, 32.0f, 0.0f);
  }
}
