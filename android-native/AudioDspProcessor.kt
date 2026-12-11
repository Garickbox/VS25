package ru.vs25.school

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tanh

/**
 * Clean real-time speech conditioning for INT8 Piper VITS audio:
 * 1) Optional cubic pitch shift (paired with Sherpa speed compensation in TtsEngineManager)
 * 2) DC blocker
 * 3) Gentle high-frequency de-hiss filter + soft RMS noise gate during pauses
 * 4) 2-band timbre shaper (warmth vs clarity)
 * 5) PCM-16 conversion with soft limiter
 */
object AudioDspProcessor {
    fun processToPcm16(
        rawSamples: FloatArray,
        sampleRate: Int,
        pitchSemitones: Float,
        timbre: Float,
        deHiss: Boolean
    ): ShortArray {
        if (rawSamples.isEmpty()) return ShortArray(0)

        val clampedPitch = pitchSemitones.coerceIn(-4f, 4f)
        val pitchRatio = 2.0.pow(clampedPitch / 12.0)
        val pitched = if (kotlin.math.abs(clampedPitch) > 0.05f) {
            resampleCubic(rawSamples, pitchRatio)
        } else {
            rawSamples.copyOf()
        }

        // 1. DC removal
        var prevIn = 0f
        var prevOut = 0f
        for (i in pitched.indices) {
            val x = pitched[i]
            val y = x - prevIn + 0.995f * prevOut
            prevIn = x
            prevOut = y
            pitched[i] = y
        }

        // 2. De-Hiss low-pass / high-shelf rolloff to tame INT8 VITS quantization hiss
        if (deHiss) {
            applyBiquadLowPass(pitched, sampleRate, cutoffHz = 5800.0, q = 0.707)
        }

        // 3. Timbre shaping (-5 warm/deep .. +5 crisp/bright)
        val clampedTimbre = timbre.coerceIn(-5f, 5f)
        if (kotlin.math.abs(clampedTimbre) > 0.05f) {
            // Warmth low-shelf at 230 Hz
            applyLowShelf(pitched, sampleRate, freqHz = 230.0, gainDb = (-clampedTimbre * 1.1).toDouble())
            // Presence high-shelf at 2800 Hz
            applyHighShelf(pitched, sampleRate, freqHz = 2800.0, gainDb = (clampedTimbre * 0.95).toDouble())
        }

        // 4. Soft RMS noise gate to silence inter-word hiss floor without chopping soft consonants
        if (deHiss) {
            applySoftNoiseGate(pitched, sampleRate)
        }

        // 5. Soft limiter + PCM16 conversion
        val out = ShortArray(pitched.size)
        for (i in pitched.indices) {
            val limited = tanh((pitched[i] * 1.08).toDouble()).toFloat().coerceIn(-1f, 1f)
            out[i] = (limited * 32767f).toInt().toShort()
        }
        return out
    }

    private fun resampleCubic(input: FloatArray, step: Double): FloatArray {
        if (input.size < 4) return input.copyOf()
        val outLen = max(1, (input.size / step).toInt())
        val out = FloatArray(outLen)
        val lastIdx = input.size - 1
        for (i in 0 until outLen) {
            val pos = i * step
            val idx = pos.toInt()
            val t = (pos - idx).toFloat()
            val y0 = input[(idx - 1).coerceIn(0, lastIdx)]
            val y1 = input[idx.coerceIn(0, lastIdx)]
            val y2 = input[(idx + 1).coerceIn(0, lastIdx)]
            val y3 = input[(idx + 2).coerceIn(0, lastIdx)]

            val c0 = y1
            val c1 = 0.5f * (y2 - y0)
            val c2 = y0 - 2.5f * y1 + 2f * y2 - 0.5f * y3
            val c3 = 0.5f * (y3 - y0) + 1.5f * (y1 - y2)
            out[i] = ((c3 * t + c2) * t + c1) * t + c0
        }
        return out
    }

    private fun applySoftNoiseGate(buf: FloatArray, sampleRate: Int) {
        val envAttack = 1f - kotlin.math.exp(-1.0 / (0.008 * sampleRate)).toFloat()
        val envRelease = 1f - kotlin.math.exp(-1.0 / (0.055 * sampleRate)).toFloat()
        val gainSmooth = 1f - kotlin.math.exp(-1.0 / (0.012 * sampleRate)).toFloat()

        var env = 0f
        var gain = 0f
        val threshold = 0.012f
        val floorGain = 0.02f

        for (i in buf.indices) {
            val absX = kotlin.math.abs(buf[i])
            env += if (absX > env) envAttack * (absX - env) else envRelease * (absX - env)

            val targetGain = if (env >= threshold) {
                1f
            } else {
                val ratio = (env / threshold).coerceIn(0f, 1f)
                floorGain + (1f - floorGain) * (ratio * ratio)
            }
            gain += gainSmooth * (targetGain - gain)
            buf[i] *= gain
        }
    }

    private fun applyBiquadLowPass(buf: FloatArray, sampleRate: Int, cutoffHz: Double, q: Double) {
        val w0 = 2.0 * PI * min(cutoffHz, sampleRate * 0.45) / sampleRate
        val cosW0 = cos(w0)
        val alpha = sin(w0) / (2.0 * q)
        val a0 = 1.0 + alpha
        val b0 = ((1.0 - cosW0) / 2.0) / a0
        val b1 = (1.0 - cosW0) / a0
        val b2 = b0
        val a1 = (-2.0 * cosW0) / a0
        val a2 = (1.0 - alpha) / a0
        runBiquad(buf, b0, b1, b2, a1, a2)
    }

    private fun applyLowShelf(buf: FloatArray, sampleRate: Int, freqHz: Double, gainDb: Double) {
        val a = 10.0.pow(gainDb / 40.0)
        val w0 = 2.0 * PI * freqHz / sampleRate
        val cosW0 = cos(w0)
        val sinW0 = sin(w0)
        val alpha = sinW0 / 2.0 * sqrt(2.0)
        val twoSqrtAAlpha = 2.0 * sqrt(a) * alpha

        val a0 = (a + 1.0) + (a - 1.0) * cosW0 + twoSqrtAAlpha
        val b0 = (a * ((a + 1.0) - (a - 1.0) * cosW0 + twoSqrtAAlpha)) / a0
        val b1 = (2.0 * a * ((a - 1.0) - (a + 1.0) * cosW0)) / a0
        val b2 = (a * ((a + 1.0) - (a - 1.0) * cosW0 - twoSqrtAAlpha)) / a0
        val a1 = (-2.0 * ((a - 1.0) + (a + 1.0) * cosW0)) / a0
        val a2 = ((a + 1.0) + (a - 1.0) * cosW0 - twoSqrtAAlpha) / a0
        runBiquad(buf, b0, b1, b2, a1, a2)
    }

    private fun applyHighShelf(buf: FloatArray, sampleRate: Int, freqHz: Double, gainDb: Double) {
        val a = 10.0.pow(gainDb / 40.0)
        val w0 = 2.0 * PI * min(freqHz, sampleRate * 0.42) / sampleRate
        val cosW0 = cos(w0)
        val sinW0 = sin(w0)
        val alpha = sinW0 / 2.0 * sqrt(2.0)
        val twoSqrtAAlpha = 2.0 * sqrt(a) * alpha

        val a0 = (a + 1.0) - (a - 1.0) * cosW0 + twoSqrtAAlpha
        val b0 = (a * ((a + 1.0) + (a - 1.0) * cosW0 + twoSqrtAAlpha)) / a0
        val b1 = (-2.0 * a * ((a - 1.0) + (a + 1.0) * cosW0)) / a0
        val b2 = (a * ((a + 1.0) + (a - 1.0) * cosW0 - twoSqrtAAlpha)) / a0
        val a1 = (2.0 * ((a - 1.0) - (a + 1.0) * cosW0)) / a0
        val a2 = ((a + 1.0) - (a - 1.0) * cosW0 - twoSqrtAAlpha) / a0
        runBiquad(buf, b0, b1, b2, a1, a2)
    }

    private fun runBiquad(buf: FloatArray, b0: Double, b1: Double, b2: Double, a1: Double, a2: Double) {
        var x1 = 0.0
        var x2 = 0.0
        var y1 = 0.0
        var y2 = 0.0
        for (i in buf.indices) {
            val x0 = buf[i].toDouble()
            val y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
            x2 = x1
            x1 = x0
            y2 = y1
            y1 = y0
            buf[i] = y0.toFloat()
        }
    }
}
