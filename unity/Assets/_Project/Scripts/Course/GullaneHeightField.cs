using System;
using UnityEngine;

namespace GullaneLinks.Course
{
    /// <summary>
    /// Catmull-Rom bicubic DEM sampler ported verbatim from source/src/world/terrain-base.js.
    /// Loads Assets/_Project/Data/Courses/gullane-height-blurred.f32.bytes (701 x 551, 4 m spacing)
    /// so Unity terrain queries match Gullane's real East Lothian elevations to sub-millimetre precision.
    /// </summary>
    public sealed class GullaneHeightField
    {
        public const float StepM = 4f;
        public const float East0 = -2400f;
        public const float North0 = -1600f;
        public const int Nx = 701;
        public const int Ny = 551;

        private readonly float[] _heights;

        public GullaneHeightField(TextAsset blurredFloat32Bytes)
        {
            if (blurredFloat32Bytes == null)
                throw new ArgumentNullException(nameof(blurredFloat32Bytes));

            var raw = blurredFloat32Bytes.bytes;
            int expectedBytes = Nx * Ny * sizeof(float);
            if (raw.Length != expectedBytes)
                throw new InvalidOperationException($"Expected {expectedBytes} bytes, got {raw.Length}.");

            _heights = new float[Nx * Ny];
            Buffer.BlockCopy(raw, 0, _heights, 0, expectedBytes);
        }

        private float At(int i, int j)
        {
            i = Mathf.Clamp(i, 0, Nx - 1);
            j = Mathf.Clamp(j, 0, Ny - 1);
            return _heights[j * Nx + i];
        }

        private static float CatmullRom(float p0, float p1, float p2, float p3, float t)
        {
            return p1 + 0.5f * t * (
                p2 - p0 + t * (
                    2f * p0 - 5f * p1 + 4f * p2 - p3 + t * (3f * (p1 - p2) + p3 - p0)
                )
            );
        }

        /// <summary>
        /// Sample DEM elevation in metres above sea level at local East Lothian coordinates (eastM, northM).
        /// Note: In Unity left-handed space, pass (x = east, z = north) directly.
        /// </summary>
        public float Sample(float eastM, float northM)
        {
            const float inv = 1f / StepM;
            float fx = (eastM - East0) * inv;
            float fy = (northM - North0) * inv;
            int i = Mathf.FloorToInt(fx);
            int j = Mathf.FloorToInt(fy);
            float tx = fx - i;
            float ty = fy - j;

            float r0 = CatmullRom(At(i - 1, j - 1), At(i, j - 1), At(i + 1, j - 1), At(i + 2, j - 1), tx);
            float r1 = CatmullRom(At(i - 1, j),     At(i, j),     At(i + 1, j),     At(i + 2, j),     tx);
            float r2 = CatmullRom(At(i - 1, j + 1), At(i, j + 1), At(i + 1, j + 1), At(i + 2, j + 1), tx);
            float r3 = CatmullRom(At(i - 1, j + 2), At(i, j + 2), At(i + 1, j + 2), At(i + 2, j + 2), tx);
            return CatmullRom(r0, r1, r2, r3, ty);
        }

        /// <summary>Finite-difference unit surface normal at (eastM, northM).</summary>
        public Vector3 SampleNormal(float eastM, float northM, float eps = 0.5f)
        {
            float hx0 = Sample(eastM - eps, northM);
            float hx1 = Sample(eastM + eps, northM);
            float hz0 = Sample(eastM, northM - eps);
            float hz1 = Sample(eastM, northM + eps);
            return new Vector3(hx0 - hx1, 2f * eps, hz0 - hz1).normalized;
        }
    }
}
