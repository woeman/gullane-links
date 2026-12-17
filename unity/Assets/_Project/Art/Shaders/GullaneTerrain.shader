Shader "GullaneLinks/PainterlyLinksTerrain"
{
    Properties
    {
        _Smoothness ("Smoothness", Range(0, 1)) = 0.08
        _CloudSpeed ("Cloud Shadow Speed", Float) = 0.012
        _CloudStrength ("Cloud Shadow Strength", Range(0, 0.5)) = 0.16
        _ShadowTint ("Shadow Cool Tint", Color) = (0.42, 0.48, 0.68, 1)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }
        LOD 200

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile _ _SHADOWS_SOFT
            #pragma multi_compile_fog

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float4 color      : COLOR;
            };

            struct Varyings
            {
                float4 positionHCS : SV_POSITION;
                float3 positionWS  : TEXCOORD0;
                float3 normalWS    : TEXCOORD1;
                float4 color       : COLOR;
                float  fogFactor   : TEXCOORD2;
            };

            CBUFFER_START(UnityPerMaterial)
                float _Smoothness;
                float _CloudSpeed;
                float _CloudStrength;
                float4 _ShadowTint;
            CBUFFER_END

            float hash21(float2 p)
            {
                p = frac(p * float2(123.34, 456.21));
                p += dot(p, p + 45.32);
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

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                VertexPositionInputs pos = GetVertexPositionInputs(IN.positionOS.xyz);
                VertexNormalInputs nrm = GetVertexNormalInputs(IN.normalOS);
                OUT.positionHCS = pos.positionCS;
                OUT.positionWS = pos.positionWS;
                OUT.normalWS = nrm.normalWS;
                OUT.color = IN.color;
                OUT.fogFactor = ComputeFogFactor(pos.positionCS.z);
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                float3 n = normalize(IN.normalWS + float3(0.0, 1e-5, 0.0));
                float3 v = normalize(GetWorldSpaceViewDir(IN.positionWS) + float3(0.0, 1e-5, 0.0));
                float4 shadowCoord = TransformWorldToShadowCoord(IN.positionWS);
                Light mainLight = GetMainLight(shadowCoord);

                // Subtle painterly turf grain & soft macro colour variation (never blocky)
                float dist = length(_WorldSpaceCameraPos - IN.positionWS);
                float grainFade = saturate(1.0 - dist / 95.0);
                float grain = (vnoise(IN.positionWS.xz * 1.45) - 0.5) * 0.075 * grainFade;
                float macro = (vnoise(IN.positionWS.xz * 0.045) - 0.5) * 0.06;

                // Subtle mowing stripe modulation encoded in vertex alpha (green/fairway > 0.5)
                float stripeMask = saturate((IN.color.a - 0.45) * 3.0);
                float stripe = sin((IN.positionWS.x * 0.65 + IN.positionWS.z * 0.76) * 0.65) * 0.032 * stripeMask;

                float3 baseCol = saturate(IN.color.rgb + grain + macro + stripe);

                // Drifting cloud shadows across the Scottish links
                float2 cloudUv = IN.positionWS.xz * 0.0055 + _Time.y * float2(_CloudSpeed, _CloudSpeed * 0.45);
                float cloud = vnoise(cloudUv) * 0.65 + vnoise(cloudUv * 2.1 + 4.3) * 0.35;
                float cloudShade = 1.0 - smoothstep(0.52, 0.80, cloud) * _CloudStrength;

                // Direct sun + cool blue-violet links shadows
                float ndotl = saturate(dot(n, mainLight.direction));
                float atten = mainLight.shadowAttenuation * cloudShade;
                float3 direct = mainLight.color * (ndotl * atten);

                // Trilight ambient with cool shadow tint
                float3 ambient = max(float3(0.0, 0.0, 0.0), SampleSH(n));
                float shadowMix = saturate(1.0 - ndotl * atten);
                ambient = lerp(ambient, ambient * _ShadowTint.rgb * 1.25, shadowMix * 0.45);

                // Soft backlit golden rim on unmown grass & dunes (Metal-safe pow base > 0)
                float fresBase = max(1e-4, 1.0 - saturate(dot(n, v)));
                float rim = pow(fresBase, 3.0) * saturate(dot(v, -mainLight.direction)) * (1.0 - stripeMask);
                float3 rimGlow = mainLight.color * rim * 0.16 * cloudShade;

                // Subtle aerial perspective toward cool coastal horizon
                float aerial = saturate((dist - 120.0) / 900.0) * 0.32;
                float3 col = baseCol * (direct + ambient) + rimGlow;
                col = lerp(col, float3(0.76, 0.84, 0.90), aerial);
                col = MixFog(col, IN.fogFactor);
                col = clamp(col, 0.0, 2.2);

                return half4(col, 1.0);
            }
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On
            ZTest LEqual
            ColorMask 0

            HLSLPROGRAM
            #pragma vertex ShadowVert
            #pragma fragment ShadowFrag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"

            struct Attributes { float4 positionOS : POSITION; float3 normalOS : NORMAL; };
            struct Varyings { float4 positionCS : SV_POSITION; };

            Varyings ShadowVert(Attributes IN)
            {
                Varyings OUT;
                float3 posWS = TransformObjectToWorld(IN.positionOS.xyz);
                float3 nrmWS = TransformObjectToWorldNormal(IN.normalOS);
                OUT.positionCS = TransformWorldToHClip(ApplyShadowBias(posWS, nrmWS, _MainLightPosition.xyz));
                return OUT;
            }
            half4 ShadowFrag(Varyings IN) : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
