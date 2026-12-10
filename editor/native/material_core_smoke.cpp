#include <cassert>
#include <cmath>
extern "C" float* pc_material_buffer();
extern "C" int pc_material_normalize();
extern "C" int pc_material_version();
extern "C" float pc_material_fresnel(float);
extern "C" float pc_material_glow_radius();
extern "C" float pc_material_refraction_offset(int);
int main() {
  assert(pc_material_version() == 1);
  float* p = pc_material_buffer();
  p[0] = 1.7f;
  p[1] = 20.0f;
  p[2] = -2.0f;
  p[5] = 0.2f;
  p[20] = 100.0f;
  p[24] = 5.0f;
  assert(pc_material_normalize() == 5);
  assert(std::fabs(p[0] - 1.0f) < 0.0001f);
  assert(std::fabs(p[1] - 8.0f) < 0.0001f);
  assert(std::fabs(p[2] - 0.0f) < 0.0001f);
  assert(std::fabs(p[5] - 1.0f) < 0.0001f);
  assert(std::fabs(p[20] - 32.0f) < 0.0001f);
  p[1] = 4.0f; p[19] = 10.0f; p[5] = 1.5f; p[4] = 0.5f; p[3] = 0.0f;
  p[6] = 0.8f; p[20] = 8.0f; p[21] = -8.0f; p[9] = 0.5f;
  pc_material_normalize();
  assert(pc_material_fresnel(0.0f) > pc_material_fresnel(1.0f));
  assert(std::fabs(pc_material_glow_radius() - 80.0f) < 0.0001f);
  assert(pc_material_refraction_offset(0) > 0.0f);
  assert(pc_material_refraction_offset(1) < 0.0f);
  return 0;
}
