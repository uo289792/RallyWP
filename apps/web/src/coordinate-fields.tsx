import React, { useEffect, useState } from "react";
import { coordinate } from "@rallywp/domain";
export interface CoordinateParts {
  degrees: string;
  minutes: string;
  fraction: string;
  hemisphere: string;
  original?: string;
}
export function splitCoordinate(
  value: string,
  axis: "lat" | "lon",
): CoordinateParts {
  const hemisphere = axis === "lat" ? "N" : "W";
  if (!value) return { degrees: "", minutes: "", fraction: "", hemisphere };
  const ddm = value
    .trim()
    .toUpperCase()
    .match(/^(\d*)[°º]\s*(\d*)[.,](\d*)['′’]?\s*([NSEWO])$/);
  if (ddm)
    return {
      degrees: ddm[1],
      minutes: ddm[2],
      fraction: ddm[3],
      hemisphere: ddm[4] === "O" ? "W" : ddm[4],
    };
  try {
    const decimal = coordinate(value, axis),
      abs = Math.abs(decimal);
    let degrees = Math.floor(abs),
      minutes = Number(((abs - degrees) * 60).toFixed(6));
    if (minutes >= 60) {
      degrees++;
      minutes = 0;
    }
    const [whole, fraction] = minutes.toFixed(6).split(".");
    return {
      degrees: String(degrees),
      minutes: whole.padStart(2, "0"),
      fraction: fraction.replace(/0+$/, "").padEnd(3, "0"),
      hemisphere:
        axis === "lat" ? (decimal < 0 ? "S" : "N") : decimal < 0 ? "W" : "E",
    };
  } catch {
    return {
      degrees: "",
      minutes: "",
      fraction: "",
      hemisphere,
      original: value,
    };
  }
}
export const joinCoordinate = (p: CoordinateParts) =>
  `${p.degrees}°${p.minutes}.${p.fraction}'${p.hemisphere}`;
export function CoordinateFields({
  value,
  axis,
  label,
  onChange,
}: {
  value: string;
  axis: "lat" | "lon";
  label: string;
  onChange: (value: string) => void;
}) {
  const [parts, setParts] = useState(() => splitCoordinate(value, axis));
  useEffect(() => setParts(splitCoordinate(value, axis)), [value, axis]);
  function change(key: keyof CoordinateParts, text: string) {
    if (key !== "hemisphere" && !/^\d*$/.test(text)) return;
    const next = { ...parts, [key]: text, original: undefined };
    setParts(next);
    onChange(joinCoordinate(next));
  }
  const hemispheres =
    axis === "lat"
      ? [
          ["N", "N · Norte"],
          ["S", "S · Sur"],
        ]
      : [
          ["E", "E · Este"],
          ["W", "O · Oeste"],
        ];
  const full =
    parts.original ||
    `${parts.degrees || "—"}° ${parts.minutes || "—"}.${parts.fraction || "—"}′ ${parts.hemisphere === "W" ? "O" : parts.hemisphere}`;
  return (
    <fieldset className="coordinate-fields" aria-label={label}>
      <legend className="sr-only">{label}</legend>
      <div className="coordinate-blocks">
        <label>
          Grados
          <input
            aria-label={`${label}: grados`}
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            placeholder={axis === "lat" ? "30" : "4"}
            value={parts.degrees}
            onChange={(e) => change("degrees", e.target.value)}
          />
        </label>
        <label>
          Minutos
          <input
            aria-label={`${label}: minutos`}
            inputMode="numeric"
            autoComplete="off"
            maxLength={2}
            placeholder="42"
            value={parts.minutes}
            onChange={(e) => change("minutes", e.target.value)}
          />
        </label>
        <label>
          Decimales
          <input
            aria-label={`${label}: decimales`}
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            placeholder="987"
            value={parts.fraction}
            onChange={(e) => change("fraction", e.target.value)}
          />
        </label>
        <label>
          Hemisferio
          <select
            aria-label={`${label}: hemisferio`}
            value={parts.hemisphere}
            onChange={(e) => change("hemisphere", e.target.value)}
          >
            {hemispheres.map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </label>
      </div>
      <output aria-label={`${label} completa`}>{full}</output>
    </fieldset>
  );
}
