Shader "GullaneLinks/PainterlyLinksSky"
{
    Properties
    {
        _ZenithColor ("Zenith Color", Color) = (0.17, 0.40, 0.69, 1)
        _HorizonColor ("Horizon Color", Color) = (0.79, 0.85, 0.90, 1)
        _SunGlowColor ("Sun Horizon Glow", Color) = (0.94, 0.89, 0.80, 1)
        _CloudLit ("Cloud Lit", Color) = (1.0, 0.98, 0.94, 1)
        _CloudShade ("Cloud Shade", Color) = (0.55, 0.59, 0.67, 1)
        _CloudCover ("Cloud Cover", Range(0, 1)) = 0.48
        _CloudSpeed ("Cloud Speed", Float) = 0.008
    }
    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" "RenderPipeline"="UniversalPipeline" }
        Cull Off
        ZWrite Off

        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            struct Attributes { float4 positionOS : POSITION; };
            struct Varyings { float4 positionCS : SV_POSITION; float3 dirWS : TEXCOORD0; };

            CBUFFER_START(UnityPerMaterial)
                float4 _ZenithColor;
                float4 _HorizonColor;
                float4 _SunGlowColor;
                float4 _CloudLit;
                float4 _CloudShade;
                float _CloudCover;
                float _CloudSpeed;
            CBUFFER_END

            float hash21(float2 p)
            {
                p = frac(p * float2(127.1, 311.7));
                p += dot(p, p + 34.5);
                return frac(p.x * p.y);
            }

            float vnoise(float2 p)
            {
                float2 i = floor(p);
                float2 f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                float a = hash21(i);
                float b = hash21(i + float2(1.0, 0.0));
                float c = hash21(i + float2(0.0, 1.0));
                float d = hash21(i + float2(1.0, 1.0));
                return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
            }

            float fbm(float2 p)
            {
                float v = 0.0;
                float a = 0.5;
                for (int k = 0; k < 4; k++)
                {
                    v += a * vnoise(p);
                    p = p * 2.04 + float2(13.1, 7.7);
                    a *= 0.5;
                }
                return v;
            }

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                OUT.positionCS = TransformObjectToHClip(IN.positionOS.xyz);
                OUT.dirWS = IN.positionOS.xyz;
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                float3 d = normalize(IN.dirWS + float3(0.0, 1e-5, 0.0));
                Light sun = GetMainLight();
                float3 sunDir = normalize(sun.direction + float3(0.0, 1e-5, 0.0));
                float up = max(1e-4, saturate(d.y));

                // Per-channel coastal scatter gradient (avoids muddy purple band; Metal-safe pow)
                float3 grad = float3(
                    lerp(_HorizonColor.r, _ZenithColor.r, pow(up, 0.45)),
                    lerp(_HorizonColor.g, _ZenithColor.g, pow(up, 0.58)),
                    lerp(_HorizonColor.b, _ZenithColor.b, pow(up, 0.72))
                );

                // Warm Mie glow around sun & soft solar disc (clamped for painterly bloom)
                float sdot = max(1e-4, saturate(dot(d, sunDir)));
                float mie = pow(sdot, 6.0) * 0.42 + pow(sdot, 38.0) * 0.45;
                grad = lerp(grad, _SunGlowColor.rgb, saturate(mie * (1.0 - up * 0.55)));
                float sunDisc = smoothstep(0.9985, 0.9996, sdot);
                grad += _SunGlowColor.rgb * sunDisc * 1.15;

                // Soft painterly cumulus + cirrus layers above horizon
                if (d.y > 0.015)
                {
                    float2 uv = d.xz / (d.y + 0.24);
                    float2 drift = float2(_Time.y * _CloudSpeed, _Time.y * _CloudSpeed * 0.35);
                    float2 warp = float2(fbm(uv * 0.42 + drift), fbm(uv * 0.42 - drift + 5.2));
                    float n = fbm(uv * 0.62 + warp * 0.48 + drift);
                    float thresh = lerp(0.62, 0.30, _CloudCover);
                    float mask = smoothstep(thresh, thresh + 0.22, n) * smoothstep(0.015, 0.14, d.y);

                    // Self-shadowed sunward rim vs cool blue-grey underside
                    float nSun = fbm((uv + sunDir.xz * 0.14) * 0.62 + warp * 0.48 + drift);
                    float lit = saturate(0.58 + (n - nSun) * 2.6 + pow(sdot, 4.0) * 0.38);
                    float3 cloudCol = lerp(_CloudShade.rgb, _CloudLit.rgb, lit);
                    grad = lerp(grad, cloudCol, mask * 0.90);
                }
                else
                {
                    // Calm coastal mist below horizon
                    grad = lerp(_HorizonColor.rgb * 0.88, float3(0.18, 0.34, 0.44), saturate(-d.y * 4.0));
                }

                grad = clamp(grad, 0.0, 1.85);
                return half4(grad, 1.0);
            }
            ENDHLSL
        }
    }
}
