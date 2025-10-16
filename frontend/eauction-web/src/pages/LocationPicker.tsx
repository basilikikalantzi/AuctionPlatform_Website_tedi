import { useEffect, useMemo, useRef, useState } from "react";
import Map, { Marker, NavigationControl } from "react-map-gl/maplibre";
import type { MapRef } from "react-map-gl/maplibre";
import maplibregl from "maplibre-gl";
import { GeocodingControl } from "@maptiler/geocoding-control/maplibregl";
import "@maptiler/geocoding-control/style.css";

const MAPTILER_KEY: string | undefined = import.meta.env.VITE_MAPTILER_KEY as string | undefined;

/** Fallback OSM raster style if no MapTiler key is present */
const OSM_RASTER_STYLE = {
  version: 8,
  name: "osm-raster",
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [{ id: "osm-tiles", type: "raster", source: "osm", minzoom: 0, maxzoom: 19 }],
} as const;

/** Use MapTiler Streets if key exists; otherwise fall back to OSM raster */
const MAP_STYLE =
  MAPTILER_KEY
    ? `https://api.maptiler.com/maps/streets-v2/style.json?key=${MAPTILER_KEY}`
    : (OSM_RASTER_STYLE as unknown as string);

type Loc = {
  country?: string;
  city?: string;
  address?: string;
  latitude?: number | null;
  longitude?: number | null;
};

/** Round to ~6 decimals (~0.1m precision) for cleaner UI/state */
function round6(v?: number | null) {
  return typeof v === "number" ? Math.round(v * 1e6) / 1e6 : undefined;
}

type ContextItem = {
  id?: string;
  text?: string;
  properties?: { kind?: string };
};

type GeocodeFeature = GeoJSON.Feature & {
  center?: [number, number];
  place_name?: string;
  text?: string;
  context?: ContextItem[];
  properties?: {
    country?: string;
    city?: string;
    locality?: string;
    address?: string;
    kind?: string;
  };
};

// ---- SAFE TYPE GUARDS (no 'any') ----
function isContextItem(x: unknown): x is ContextItem {
  if (!x || typeof x !== "object") return false;
  const o = x as { id?: unknown; text?: unknown; properties?: unknown };
  const hasId = typeof o.id === "string";
  const hasText = typeof o.text === "string";
  const hasKind =
    o.properties != null &&
    typeof o.properties === "object" &&
    typeof (o.properties as { kind?: unknown }).kind === "string";
  return hasId || hasText || hasKind;
}

/** Try to extract admin info (country / city) from a MapTiler feature context */
function pickAdminFromContext(ctx: unknown): { country?: string; city?: string } {
  const out: { country?: string; city?: string } = {};
  if (!Array.isArray(ctx)) return out;

  const items = ctx.filter(isContextItem);

  // Country
  const ctry =
    items.find((i) => i.properties?.kind === "country") ||
    items.find((i) => (i.id ?? "").startsWith("country"));
  if (ctry?.text) out.country = ctry.text;

  // City / locality
  const cityKinds = ["city", "place", "locality", "town", "village", "municipality"];
  const cityItem =
    items.find((i) => cityKinds.includes(i.properties?.kind ?? "")) ||
    items.find((i) => cityKinds.some((k) => (i.id ?? "").startsWith(k)));
  if (cityItem?.text) out.city = cityItem.text;

  return out;
}

type GeocoderPickEvent = { feature?: GeocodeFeature };
type GeocodingControlLike = {
  on?: (name: string, cb: (ev: unknown) => void) => void;
  off?: (name: string, cb: (ev: unknown) => void) => void;
  addEventListener?: (name: string, cb: EventListenerOrEventListenerObject) => void;
  removeEventListener?: (name: string, cb: EventListenerOrEventListenerObject) => void;
};

/** Normalize "pick" event payload differences across versions */
function getPickedFeature(ev: unknown): GeocodeFeature | undefined {
  if (!ev) return undefined;
  const maybeDetail = (ev as { detail?: unknown }).detail;
  if (typeof maybeDetail !== "undefined") {
    const d = maybeDetail as GeocoderPickEvent;
    return d?.feature;
  }
  const maybeFeature = (ev as GeocoderPickEvent).feature;
  return maybeFeature;
}

export default function LocationPicker({
  value,
  onChange,
}: {
  value?: Loc;
  onChange: (v: Loc) => void;
}) {
  const mapRef = useRef<MapRef>(null);

  // Internal marker coordinate (lng, lat). Initialize from incoming value if present.
  const [coord, setCoord] = useState<[number, number] | null>(() =>
    value?.latitude != null && value?.longitude != null
      ? [value.longitude!, value.latitude!]
      : null
  );

  // Mount the MapTiler Geocoding control (search box) and wire up "pick" events
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !MAPTILER_KEY) return;

    const ctrlRaw = new GeocodingControl({
      apiKey: MAPTILER_KEY,
      marker: false,
      language: "el", // kept as GR for data quality continuity; change only if you intend to alter behavior
    });
    map.addControl(ctrlRaw, "top-left");

    const ctrl = ctrlRaw as unknown as GeocodingControlLike;

    const onPick = (ev: unknown): void => {
      const feature = getPickedFeature(ev);
      if (!feature) return;

      const center = Array.isArray(feature.center)
        ? (feature.center as [number, number])
        : undefined;
      if (!center) return;

      const [lng, lat] = center;
      setCoord([lng, lat]);

      // Prefer admin info from context, fall back to properties, then to previous value
      const admin = pickAdminFromContext(feature.context);
      const country = admin.country ?? value?.country ?? "";
      const city =
        admin.city ??
        feature.properties?.city ??
        feature.properties?.locality ??
        value?.city ??
        "";

      const address =
        feature.place_name ||
        feature.properties?.address ||
        feature.text ||
        value?.address ||
        "";

      // Emit normalized location to parent
      onChange({
        ...value,
        latitude: round6(lat) ?? null,
        longitude: round6(lng) ?? null,
        country,
        city,
        address,
      });
    };

    if (typeof ctrl.on === "function") ctrl.on("pick", onPick);
    else if (typeof ctrl.addEventListener === "function") ctrl.addEventListener("pick", onPick as EventListener);

    return () => {
      try {
        if (typeof ctrl.off === "function") ctrl.off("pick", onPick);
        else if (typeof ctrl.removeEventListener === "function") ctrl.removeEventListener("pick", onPick as EventListener);
        map.removeControl(ctrlRaw);
      } catch (e) {
        console.debug("cleanup geocoding control", e);
      }
    };
  }, [onChange, value]);

  // Map click → set marker + reverse geocode (if key available)
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;

    const onClick = (e: { lngLat: { lng: number; lat: number } }) => {
      const { lng, lat } = e.lngLat;
      setCoord([lng, lat]);

      // Emit just the coordinates first (fast path)
      onChange({
        ...value,
        latitude: round6(lat) ?? null,
        longitude: round6(lng) ?? null,
      });

      // Then attempt reverse geocoding to fill country / city / address
      if (MAPTILER_KEY) {
        const url = `https://api.maptiler.com/geocoding/${lng},${lat}.json?key=${MAPTILER_KEY}&language=el`; // language kept as-is intentionally
        fetch(url)
          .then((r) => r.json())
          .then((json: { features?: GeocodeFeature[] }) => {
            const f = json?.features?.[0];
            if (!f) return;

            const admin = pickAdminFromContext(f.context);
            const country = admin.country ?? value?.country ?? "";
            const city =
              admin.city ??
              f.properties?.city ??
              f.properties?.locality ??
              value?.city ??
              "";
            const address =
              f.place_name ||
              f.properties?.address ||
              f.text ||
              value?.address ||
              "";

            onChange({
              ...value,
              latitude: round6(lat) ?? null,
              longitude: round6(lng) ?? null,
              country,
              city,
              address,
            });
          })
          .catch((err) => console.debug("reverse geocoding failed", err));
      }
    };

    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [onChange, value]);

  // Initial viewport: center on current coord if set, else fallback (Athens-ish)
  const initialView = useMemo(() => {
    if (coord) return { longitude: coord[0], latitude: coord[1], zoom: 12 };
    return { longitude: 23.7275, latitude: 37.9838, zoom: 5 };
  }, [coord]);

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-2">
      {/* TRANSLATED helper text (was Greek) */}
      <div className="text-sm mb-1">
        Click on the map or use the search (top-left).
      </div>

      {/* Map container */}
      <div style={{ height: 280 }} className="rounded-xl overflow-hidden">
        <Map
          ref={mapRef}
          mapLib={maplibregl}
          reuseMaps
          initialViewState={initialView}
          mapStyle={MAP_STYLE}
          attributionControl={{ compact: true }}
        >
          <NavigationControl position="top-right" />
          {coord && <Marker longitude={coord[0]} latitude={coord[1]} />}
        </Map>
      </div>
    </div>
  );
}
