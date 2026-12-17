Shader "GullaneLinks/PainterlyFirthSea"
{
    Properties
    {
        _ShallowColor ("Shallow Turquoise", Color) = (0.36, 0.70, 0.67, 1)
        _MidColor ("Mid Firth Teal", Color) = (0.18, 0.44, 0.53, 1)
        _DeepColor ("Deep Forth Slate", Color) = (0.14, 0.28, 0.35, 1)
        _FoamColor ("Foam Color", Color) = (0.96, 0.97, 0.95, 1)
        _HorizonColor ("Horizon Haze", Color) = (0.79, 0.85, 0.90, 1)
        _GlitterIntensity ("Sun Glitter Intensity", Range(0, 3)) = 1.35
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry+10" }

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_fog

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            struct Attributes { float4 positionOS : POSITION; };
            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float  fogFactor  : TEXCOORD1;
            };

            CBUFFER_START(UnityPerMaterial)
                float4 _ShallowColor;
                float4 _MidColor;
                float4 _DeepColor;
                float4 _FoamColor;
                float4 _HorizonColor;
                float  _GlitterIntensity;
            CBUFFER_END

            float wave(float2 p, float t)
            {
                float w1 = sin(p.x * 0.08 + p.y * 0.14 + t * 1.15);
                float w2 = sin(p.x * 0.19 - p.y * 0.11 + t * 1.65) * 0.55;
                float w3 = sin(p.x * 0.37 + p.y * 0.29 - t * 2.10) * 0.25;
                return (w1 + w2 + w3) * 0.35;
            }

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                VertexPositionInputs pos = GetVertexPositionInputs(IN.positionOS.xyz);
                OUT.positionCS = pos.positionCS;
                OUT.positionWS = pos.positionWS;
                OUT.fogFactor = ComputeFogFactor(pos.positionCS.z);
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                float3 wp = IN.positionWS;
                float3 viewDir = normalize((_WorldSpaceCameraPos - wp) + float3(0.0, 1e-5, 0.0));
                Light sun = GetMainLight();
                float3 sunDir = normalize(sun.direction + float3(0.0, 1e-5, 0.0));

                float t = _Time.y;
                float w0 = wave(wp.xz, t);
                float wx = wave(wp.xz + float2(1.4, 0.0), t) - w0;
                float wz = wave(wp.xz + float2(0.0, 1.4), t) - w0;
                float3 n = normalize(float3(-wx * 0.55, 1.0, -wz * 0.55));

                float dist = length(_WorldSpaceCameraPos - wp);
                float depthT = saturate((wp.z + 250.0) / 900.0);
                float3 waterCol = lerp(_ShallowColor.rgb, _MidColor.rgb, saturate(depthT * 1.8));
                waterCol = lerp(waterCol, _DeepColor.rgb, saturate((depthT - 0.35) * 1.5));

                // Smooth Fresnel sky reflection (Metal-safe pow)
                float fresnel = pow(max(1e-4, 1.0 - saturate(dot(n, viewDir))), 4.0);
                waterCol = lerp(waterCol, _HorizonColor.rgb * 1.05, fresnel * 0.55);

                // Painterly sun glitter path across the Firth of Forth
                float3 halfVec = normalize(sunDir + viewDir + float3(0.0, 1e-5, 0.0));
                float ndoth = max(1e-4, saturate(dot(n, halfVec)));
                float spec = pow(ndoth, 90.0) * _GlitterIntensity;
                float broadGlint = pow(ndoth, 18.0) * 0.20 * _GlitterIntensity;
                waterCol += sun.color * (spec + broadGlint);

                // Subtle white-horse / swell crest accents
                float crest = smoothstep(0.42, 0.62, w0) * saturate(1.0 - dist / 1400.0);
                waterCol = lerp(waterCol, _FoamColor.rgb, crest * 0.24);

                // Aerial coastal blend into horizon
                float haze = smoothstep(600.0, 3200.0, dist);
                waterCol = lerp(waterCol, _HorizonColor.rgb, haze * 0.85);
                waterCol = MixFog(waterCol, IN.fogFactor);
                waterCol = clamp(waterCol, 0.0, 1.85);

                return half4(waterCol, 1.0);
            }
            ENDHLSL
        }
    }
}
