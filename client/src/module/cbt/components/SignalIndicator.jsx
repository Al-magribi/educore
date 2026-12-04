import React from "react";
import { Flex, Tooltip, Typography } from "antd";
import { museColors } from "../../../config/theme";
import { NETWORK_LEVELS } from "../networkQuality";

const { Text } = Typography;

const toneColor = (tone) => museColors[tone] || museColors.muted;

// Indikator sinyal 4 batang. quality = kunci NETWORK_LEVELS; null = belum ada data.
const SignalIndicator = ({ quality, rttMs, showLabel = false, size = 16, extra }) => {
  const level = quality ? NETWORK_LEVELS[quality] : null;
  const color = level ? toneColor(level.tone) : museColors.muted;
  const activeBars = level?.bars ?? 0;
  const label = level ? level.label : "Belum ada data sinyal";
  const detail = [
    label,
    Number.isFinite(Number(rttMs)) && quality !== "offline" && rttMs !== null
      ? `${Number(rttMs)} ms`
      : null,
    extra,
  ]
    .filter(Boolean)
    .join(" · ");
  const barWidth = Math.max(3, Math.round(size / 5));

  return (
    <Tooltip title={detail}>
      <Flex
        align="center"
        gap={6}
        role="img"
        aria-label={detail}
        style={{ display: "inline-flex" }}
      >
        <Flex align="flex-end" gap={2} style={{ height: size }}>
          {[1, 2, 3, 4].map((bar) => (
            <span
              key={bar}
              style={{
                display: "block",
                width: barWidth,
                height: Math.round((size * bar) / 4),
                borderRadius: 1,
                background: bar <= activeBars ? color : museColors.border,
              }}
            />
          ))}
        </Flex>
        {showLabel && (
          <Text
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: level?.tone === "warning" ? museColors.text : color,
            }}
          >
            {level ? level.label.replace("Sinyal ", "") : "-"}
            {Number.isFinite(Number(rttMs)) && rttMs !== null && quality !== "offline"
              ? ` · ${Number(rttMs)} ms`
              : ""}
          </Text>
        )}
      </Flex>
    </Tooltip>
  );
};

export default SignalIndicator;
