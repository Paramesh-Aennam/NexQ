import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Circle, MapContainer, Marker, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import {
  Clock,
  LocateFixed,
  MapPin,
  Navigation,
  PauseCircle,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Users,
  X,
  Zap,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { useTheme } from "../context/ThemeContext";
import { translateApiError } from "../i18n/errorCodes";
import type {
  BusinessCategory,
  BusinessSummary,
  CrowdPin,
  QRPass,
  SectorInfo,
  TicketInfo,
  UserProfile,
} from "../types";
import {
  Badge,
  BottomSheet,
  Button,
  CrowdPill,
  EmptyState,
  ErrorState,
  VenueCardSkeleton,
} from "./ui";

interface DiscoverMapProps {
  token: string | null;
  user: UserProfile | null;
  onJoinedQueue: (ticket: TicketInfo, qrPass: QRPass) => void;
  onRequireAuth?: () => void;
}

interface GeoCoords {
  lat: number;
  lng: number;
  accuracy?: number;
}

type LocationStatus = "locating" | "gps" | "denied" | "unsupported" | "error" | "demo";

const DEFAULT_CENTER: GeoCoords = { lat: 17.385, lng: 78.4867 };
const RADIUS_PRESETS = [2, 5, 15, 30, 50, 100];

const DEFAULT_TILE_LIGHT =
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const DEFAULT_TILE_DARK =
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

const TILE_URL_LIGHT =
  (import.meta.env.VITE_MAP_TILE_URL_LIGHT as string | undefined)?.trim() || DEFAULT_TILE_LIGHT;
const TILE_URL_DARK =
  (import.meta.env.VITE_MAP_TILE_URL_DARK as string | undefined)?.trim() || DEFAULT_TILE_DARK;
const HAS_CUSTOM_DARK_TILE = Boolean(
  (import.meta.env.VITE_MAP_TILE_URL_DARK as string | undefined)?.trim()
);

const PIN_COLOR: Record<CrowdPin, string> = {
  GREEN: "#16a34a",
  AMBER: "#d97706",
  RED: "#dc2626",
};

const QUICK_CATEGORY_LABELS = [
  { key: "HOSPITAL", fallbackLabel: "Clinics" },
  { key: "BANK", fallbackLabel: "Banks" },
  { key: "SALON", fallbackLabel: "Salons" },
  { key: "RESTAURANT", fallbackLabel: "Restaurants" },
  { key: "RETAIL", fallbackLabel: "Retail" },
  { key: "TECH", fallbackLabel: "Tech Repair" },
];

function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

const PIN_RING_COLOR: Record<CrowdPin, string> = {
  GREEN: "rgba(22, 163, 74, 0.45)",
  AMBER: "rgba(217, 119, 6, 0.48)",
  RED: "rgba(220, 38, 38, 0.48)",
};

function getCategoryPinSvg(category: string): string {
  const c = category.trim().toUpperCase();
  // Crisp 14x14 white SVG glyphs tailored to NexQ business sectors
  if (c === "HOSPITAL" || /CLINIC|MED|PHARM|HEALTH/.test(c)) {
    return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/></svg>`;
  }
  if (c === "BANK" || /FINANC|CREDIT/.test(c)) {
    return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18"/><path d="M3 10h18"/><path d="M5 6l7-3 7 3"/><path d="M5 10v11"/><path d="M10 10v11"/><path d="M14 10v11"/><path d="M19 10v11"/></svg>`;
  }
  if (c === "SALON" || /SPA|BARBER|GROOM/.test(c)) {
    return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="M14.47 14.48 20 20"/><path d="M8.12 8.12 12 12"/></svg>`;
  }
  if (c === "RESTAURANT" || /FOOD|CAFE|DINING|BAKERY/.test(c)) {
    return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`;
  }
  if (c === "RETAIL" || /SHOP|MART|SUPERMARKET|GROCERY/.test(c)) {
    return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`;
  }
  if (c === "TECH" || /REPAIR|IT|ELECTRONIC|COMPUT/.test(c)) {
    return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="5" y="5" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M9 2v3"/><path d="M15 2v3"/><path d="M9 19v3"/><path d="M15 19v3"/><path d="M2 9h3"/><path d="M2 15h3"/><path d="M19 9h3"/><path d="M19 15h3"/></svg>`;
  }
  // Standard Storefront symbol fallback for custom business sectors
  return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/></svg>`;
}

function createCrowdIcon(
  pin: CrowdPin,
  category: string,
  waiting: number,
  options?: { selected?: boolean; paused?: boolean; open?: boolean; zoom?: number }
) {
  const safeWaiting = Number.isFinite(waiting) ? Math.max(0, Math.round(waiting)) : 0;
  const color = PIN_COLOR[pin] ?? PIN_COLOR.AMBER;
  const ring = PIN_RING_COLOR[pin] ?? PIN_RING_COLOR.AMBER;
  const zoom = options?.zoom ?? 13;
  const sizeClass =
    zoom <= 12 ? "venue-pin-compact" : zoom >= 16 ? "venue-pin-detail" : "";
  const classes = [
    "venue-pin-shell",
    sizeClass,
    options?.selected ? "venue-pin-selected" : "",
    options?.paused || options?.open === false ? "venue-pin-muted" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const iconW = zoom <= 12 ? 56 : zoom >= 16 ? 76 : 64;
  const iconH = zoom <= 12 ? 32 : zoom >= 16 ? 44 : 38;
  const anchorX = Math.round(iconW / 2);

  return L.divIcon({
    className: "crowd-pin-marker",
    html: `<div class="${classes}"><div class="venue-pin-pill" style="--pin-accent:${color};--pin-ring:${ring}"><span class="venue-pin-emblem" style="background:${color}">${getCategoryPinSvg(category)}</span><span class="venue-pin-count">${safeWaiting}</span></div><span class="venue-pin-pointer" style="--pin-accent:${color}"></span></div>`,
    iconSize: [iconW, iconH],
    iconAnchor: [anchorX, iconH],
    popupAnchor: [0, -iconH],
  });
}

function createUserLocationIcon() {
  return L.divIcon({
    className: "user-location-marker",
    html: `<div class="user-location-dot"><div class="user-location-pulse"></div></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -12],
  });
}

function MapViewportSync({
  center,
  radiusKm,
  fitNonce,
  focus,
  onZoomChange,
}: {
  center: GeoCoords;
  radiusKm: number;
  fitNonce: number;
  focus: { lat: number; lng: number } | null;
  onZoomChange: (zoom: number) => void;
}) {
  const map = useMap();

  useEffect(() => {
    const syncZoom = () => onZoomChange(map.getZoom());
    syncZoom();
    map.on("zoomend", syncZoom);
    return () => {
      map.off("zoomend", syncZoom);
    };
  }, [map, onZoomChange]);

  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 150);
    return () => window.clearTimeout(timer);
  }, [map]);

  useEffect(() => {
    const isDesktop = window.innerWidth >= 900;
    const bounds = L.latLng(center.lat, center.lng).toBounds(radiusKm * 2000);
    map.fitBounds(bounds, {
      paddingTopLeft: isDesktop ? [412, 84] : [20, 84],
      paddingBottomRight: [24, 32],
      maxZoom: 15,
      animate: true,
    });
  }, [map, center.lat, center.lng, radiusKm, fitNonce]);

  useEffect(() => {
    if (focus) {
      map.panTo([focus.lat, focus.lng], { animate: true, duration: 0.4 });
    }
  }, [map, focus]);

  return null;
}

export function DiscoverMap({
  token,
  user,
  onJoinedQueue,
}: DiscoverMapProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const navigate = useNavigate();

  const [mapZoom, setMapZoom] = useState(12);
  const [center, setCenter] = useState<GeoCoords>(DEFAULT_CENTER);
  const [userLocation, setUserLocation] = useState<GeoCoords | null>(null);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>(() =>
    typeof navigator !== "undefined" && "geolocation" in navigator ? "locating" : "unsupported"
  );
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [fitNonce, setFitNonce] = useState(0);

  const [radiusKm, setRadiusKm] = useState(15);
  const [debouncedRadiusKm, setDebouncedRadiusKm] = useState(15);
  const [category, setCategory] = useState<BusinessCategory | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sectors, setSectors] = useState<SectorInfo[]>(() => {
    try {
      const cached = sessionStorage.getItem("nexq_cache_sectors");
      return cached ? (JSON.parse(cached) as SectorInfo[]) : [];
    } catch {
      return [];
    }
  });
  const [openOnly, setOpenOnly] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [businesses, setBusinesses] = useState<BusinessSummary[]>(() => {
    try {
      const cached = sessionStorage.getItem("nexq_cache_discover_17.385_78.487_15__0");
      return cached ? (JSON.parse(cached) as BusinessSummary[]) : [];
    } catch {
      return [];
    }
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activePopupId, setActivePopupId] = useState<string | null>(null);
  const [mapFocus, setMapFocus] = useState<{ lat: number; lng: number } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [joiningQueueId, setJoiningQueueId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [alreadyInQueue, setAlreadyInQueue] = useState(false);

  const activePopupIdRef = useRef<string | null>(null);
  const locationModeRef = useRef<"gps" | "demo">("gps");
  const lastCenterRef = useRef<GeoCoords>(DEFAULT_CENTER);
  const lastAccuracyRef = useRef<number>(Infinity);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedRadiusKm(radiusKm), 180);
    return () => window.clearTimeout(timer);
  }, [radiusKm]);

  const applyGpsPosition = useCallback((pos: GeolocationPosition, forceRecenter = false) => {
    const next: GeoCoords = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
    };
    setUserLocation(next);
    setLocationStatus("gps");
    setLocationNote(null);

    if (locationModeRef.current !== "gps" && !forceRecenter) {
      return;
    }

    const movedMeters = haversineMeters(lastCenterRef.current, next);
    const prevAccuracy = lastAccuracyRef.current;
    const accuracyImprovedSignificantly =
      prevAccuracy > 500 && next.accuracy !== undefined && next.accuracy < prevAccuracy * 0.5;

    if (forceRecenter || movedMeters >= 100 || accuracyImprovedSignificantly || prevAccuracy === Infinity) {
      lastCenterRef.current = next;
      lastAccuracyRef.current = next.accuracy ?? 0;
      setCenter(next);
      setFitNonce((n) => n + 1);
    }
  }, []);

  const handleGeolocationError = useCallback(
    (err: GeolocationPositionError) => {
      if (err.code === err.PERMISSION_DENIED) {
        setLocationStatus("denied");
        setLocationNote(t("discover.locationDenied"));
      } else {
        setLocationStatus("error");
        setLocationNote(
          err.code === err.TIMEOUT
            ? "GPS request timed out — showing default Hyderabad area."
            : "Location signal unavailable — showing default Hyderabad area."
        );
      }
    },
    [t]
  );

  const requestCurrentLocation = useCallback(
    (forceFresh = false) => {
      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        setLocationStatus("unsupported");
        setLocationNote(t("discover.locationUnsupported"));
        return;
      }

      locationModeRef.current = "gps";
      setLocationStatus("locating");
      setLocationNote(null);

      navigator.geolocation.getCurrentPosition(
        (pos) => applyGpsPosition(pos, true),
        handleGeolocationError,
        {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: forceFresh ? 0 : 15000,
        }
      );
    },
    [applyGpsPosition, handleGeolocationError, t]
  );

  useEffect(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setLocationStatus("unsupported");
      setLocationNote(t("discover.locationUnsupported"));
      return;
    }

    requestCurrentLocation(false);

    const watchId = navigator.geolocation.watchPosition(
      (pos) => applyGpsPosition(pos, false),
      () => {
        // Keep initial error/fallback state without noisy repeated alerts
      },
      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 10000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUseDemoCenter = () => {
    locationModeRef.current = "demo";
    lastCenterRef.current = DEFAULT_CENTER;
    setCenter(DEFAULT_CENTER);
    setLocationStatus("demo");
    setLocationNote(null);
    setFitNonce((n) => n + 1);
  };

  const loadDiscover = useCallback(async () => {
    const latKey = center.lat.toFixed(3);
    const lngKey = center.lng.toFixed(3);
    const cacheKey = `nexq_cache_discover_${latKey}_${lngKey}_${debouncedRadiusKm}_${category}_${openOnly ? 1 : 0}`;
    let hasCached = false;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as BusinessSummary[];
        setBusinesses(parsed);
        if (parsed.length > 0) {
          setSelectedId((prev) => prev ?? parsed[0].business_id);
        }
        hasCached = true;
      }
    } catch {
      // ignore storage errors
    }
    if (!hasCached) setLoading(true);
    setError(null);
    try {
      const data = await api.discover({
        lat: center.lat,
        lng: center.lng,
        radius_km: debouncedRadiusKm,
        category,
        open_only: openOnly,
      });
      setBusinesses(data.businesses);
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify(data.businesses));
      } catch {
        // ignore quota errors
      }
      if (data.businesses.length > 0) {
        setSelectedId((prev) =>
          prev && data.businesses.some((b) => b.business_id === prev)
            ? prev
            : data.businesses[0].business_id
        );
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      if (!hasCached) {
        setError(
          err instanceof ApiError
            ? err.message
            : "We couldn't reach the discovery service. Check your connection and try again."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [center.lat, center.lng, debouncedRadiusKm, category, openOnly]);

  useEffect(() => {
    void api
      .getSectors()
      .then((res) => {
        setSectors(res.sectors);
        try {
          sessionStorage.setItem("nexq_cache_sectors", JSON.stringify(res.sectors));
        } catch {
          // ignore storage errors
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    void loadDiscover();
  }, [loadDiscover]);

  const orderedChips = useMemo(() => {
    const byCode = new Map(sectors.map((s) => [s.sector_code, s]));
    const pinned: SectorInfo[] = [];
    for (const item of QUICK_CATEGORY_LABELS) {
      const found = byCode.get(item.key);
      if (found) {
        pinned.push({ ...found, display_name: item.fallbackLabel });
        byCode.delete(item.key);
      }
    }
    const rest = Array.from(byCode.values()).filter((s) => s.venue_count > 0 || s.is_custom);
    return [...pinned, ...rest];
  }, [sectors]);

  const filteredBusinesses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return businesses;
    return businesses.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.address.toLowerCase().includes(q) ||
        b.queues.some((qu) => qu.service_type.toLowerCase().includes(q))
    );
  }, [businesses, searchQuery]);

  useEffect(() => {
    if (
      activePopupId &&
      activePopupId !== "__user__" &&
      !filteredBusinesses.some((b) => b.business_id === activePopupId)
    ) {
      activePopupIdRef.current = null;
      setActivePopupId(null);
    }
  }, [activePopupId, filteredBusinesses]);

  const userLocationIcon = useMemo(() => createUserLocationIcon(), []);

  const pinIconsById = useMemo(() => {
    const map = new Map<string, L.DivIcon>();
    for (const b of filteredBusinesses) {
      const allPaused = b.queues.length > 0 && b.queues.every((q) => q.is_gatekeeper_paused);
      map.set(
        b.business_id,
        createCrowdIcon(b.crowd_pin, b.category, b.waiting_count, {
          selected: selectedId === b.business_id,
          paused: allPaused,
          open: b.is_open,
          zoom: mapZoom,
        })
      );
    }
    return map;
  }, [filteredBusinesses, selectedId, mapZoom]);

  const handleQuickJoin = async (biz: BusinessSummary) => {
    const primaryQueue =
      biz.queues.find((q) => !q.is_gatekeeper_paused) ?? biz.queues[0];
    if (!primaryQueue) {
      navigate(`/store/${biz.business_id}`);
      return;
    }
    if (!token || !user) {
      navigate("/login", { state: { from: `/store/${biz.business_id}` } });
      return;
    }
    if (user.role !== "CUSTOMER" && user.role !== "ADMIN" && !user.is_admin) {
      setAlreadyInQueue(false);
      setActionError(
        user.role === "OWNER"
          ? "Owner accounts manage stores rather than joining customer queues. Use a Customer account if you need to join a line."
          : "Staff accounts manage counters rather than joining customer queues. Sign in with a Customer account to join."
      );
      return;
    }
    setJoiningQueueId(primaryQueue.queue_id);
    setActionError(null);
    setAlreadyInQueue(false);
    try {
      const res = await api.joinQueue(token, primaryQueue.queue_id, false);
      onJoinedQueue(res.ticket, res.qr_pass);
    } catch (err) {
      setAlreadyInQueue(err instanceof ApiError && err.code === "ALREADY_IN_QUEUE");
      setActionError(translateApiError(t, err));
    } finally {
      setJoiningQueueId(null);
    }
  };

  const locationSummaryLabel = useMemo(() => {
    if (locationStatus === "locating") return t("discover.locating");
    if (locationStatus === "gps" && userLocation) {
      const acc = userLocation.accuracy ? ` (±${Math.round(userLocation.accuracy)}m)` : "";
      return `${t("discover.liveGps")}${acc}`;
    }
    return t("discover.defaultCenter");
  }, [locationStatus, userLocation, t]);

  const renderVenueList = () => {
    if (loading) {
      return (
        <>
          <VenueCardSkeleton />
          <VenueCardSkeleton />
          <VenueCardSkeleton />
        </>
      );
    }

    if (error) {
      return (
        <ErrorState
          title="Unable to load nearby venues"
          message={error}
          onRetry={() => void loadDiscover()}
        />
      );
    }

    if (filteredBusinesses.length === 0) {
      return (
        <EmptyState
          icon={<MapPin size={26} />}
          title="No venues found nearby"
          description={
            searchQuery
              ? `No stores match "${searchQuery}" within ${radiusKm} km of your selected location.`
              : `No stores are available within ${radiusKm} km of (${center.lat.toFixed(3)}, ${center.lng.toFixed(3)}).`
          }
          action={
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setCategory("");
                  setOpenOnly(false);
                  setRadiusKm((r) => Math.max(r, 50));
                }}
              >
                Reset Filters &amp; Expand to 50 km
              </Button>
              {locationStatus === "gps" && (
                <Button variant="primary" size="sm" onClick={handleUseDemoCenter}>
                  <Navigation size={14} /> {t("discover.resetToDemoCity")}
                </Button>
              )}
            </div>
          }
        />
      );
    }

    return filteredBusinesses.map((b) => {
      const primaryQueue = b.queues[0];
      const allPaused = b.queues.length > 0 && b.queues.every((q) => q.is_gatekeeper_paused);
      const isColdStart =
        primaryQueue?.prediction_source === "cold_start_heuristic" ||
        primaryQueue?.ml_mode === "COLD_START";
      const isSelected = selectedId === b.business_id;

      return (
        <article
          key={b.business_id}
          className={`venue-item ${isSelected ? "selected" : ""}`}
          onClick={() => {
            setSelectedId(b.business_id);
            setMapFocus({ lat: b.lat, lng: b.lng });
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.25 }}>{b.name}</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
                {b.category} · {b.distance_km} km · ★ {b.reputation_score.toFixed(1)}
              </div>
            </div>
            <CrowdPill pin={b.crowd_pin} compact />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 700 }}>
              <Clock size={14} color="var(--primary)" /> ~{b.est_wait_mins} min
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--text-muted)" }}>
              <Users size={14} /> {b.waiting_count} {t("discover.waiting")}
            </span>
            {isColdStart ? (
              <Badge variant="amber">Estimated (new venue)</Badge>
            ) : (
              primaryQueue && (
                <Badge variant="blue">
                  <Sparkles size={11} /> ML Live
                </Badge>
              )
            )}
            {allPaused && (
              <Badge variant="red">
                <PauseCircle size={11} /> Paused
              </Badge>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Button
              variant="primary"
              size="sm"
              disabled={allPaused || !primaryQueue || joiningQueueId === primaryQueue?.queue_id}
              onClick={(e) => {
                e.stopPropagation();
                void handleQuickJoin(b);
              }}
            >
              <Zap size={14} />
              {joiningQueueId === primaryQueue?.queue_id ? "Joining…" : "Join Queue"}
            </Button>
            <Link
              to={`/store/${b.business_id}`}
              onClick={(e) => e.stopPropagation()}
              style={{ display: "flex" }}
            >
              <Button variant="secondary" size="sm" fullWidth>
                <Store size={14} /> View Store
              </Button>
            </Link>
          </div>
        </article>
      );
    });
  };

  return (
    <div className="discover-viewport">
      {/* Full-viewport Leaflet Map */}
      <div
        className={`discover-map-canvas ${theme === "dark" && !HAS_CUSTOM_DARK_TILE ? "map-dark-filter" : ""}`}
      >
        <MapContainer
          center={[center.lat, center.lng]}
          zoom={12}
          minZoom={3}
          maxZoom={19}
          scrollWheelZoom
          zoomControl={false}
        >
          <TileLayer
            key={theme}
            attribution={TILE_ATTRIBUTION}
            url={theme === "dark" ? TILE_URL_DARK : TILE_URL_LIGHT}
            maxNativeZoom={19}
            maxZoom={19}
            detectRetina
          />
          <MapViewportSync
            center={center}
            radiusKm={radiusKm}
            fitNonce={fitNonce}
            focus={mapFocus}
            onZoomChange={setMapZoom}
          />

          {/* Search radius circle dynamically centered on current active location */}
          <Circle
            center={[center.lat, center.lng]}
            radius={radiusKm * 1000}
            pathOptions={{ color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.07, weight: 2 }}
          />

          {/* GPS accuracy ring + live pulsing blue user location marker */}
          {userLocation && (
            <>
              {userLocation.accuracy && userLocation.accuracy <= 2500 && (
                <Circle
                  center={[userLocation.lat, userLocation.lng]}
                  radius={userLocation.accuracy}
                  pathOptions={{
                    color: "#0ea5e9",
                    fillColor: "#38bdf8",
                    fillOpacity: 0.14,
                    weight: 1,
                    dashArray: "4 4",
                  }}
                />
              )}
              <Marker
                position={[userLocation.lat, userLocation.lng]}
                icon={userLocationIcon}
                zIndexOffset={900}
                eventHandlers={{
                  popupopen: () => {
                    activePopupIdRef.current = "__user__";
                    setActivePopupId("__user__");
                  },
                  popupclose: () => {
                    setActivePopupId((prev) => {
                      const next = prev === "__user__" ? null : prev;
                      activePopupIdRef.current = next;
                      return next;
                    });
                  },
                }}
              >
                <Popup>
                  <div className="venue-popup-card" style={{ minWidth: 165 }}>
                    <strong className="venue-popup-title">Your Current Location</strong>
                    <div className="mono venue-popup-meta" style={{ fontSize: 11, marginTop: 3 }}>
                      {userLocation.lat.toFixed(5)}, {userLocation.lng.toFixed(5)}
                    </div>
                    {userLocation.accuracy && (
                      <div className="venue-popup-accent" style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>
                        Accuracy: ±{Math.round(userLocation.accuracy)} m
                      </div>
                    )}
                  </div>
                </Popup>
              </Marker>
            </>
          )}

          {filteredBusinesses.map((b) => {
            const primaryQueue = b.queues[0];
            const totalActiveCounters = b.queues.reduce((sum, q) => sum + q.active_counters, 0);
            const allPaused = b.queues.length > 0 && b.queues.every((q) => q.is_gatekeeper_paused);
            const isSelected = selectedId === b.business_id;
            const pinIcon = pinIconsById.get(b.business_id);

            return (
              <Marker
                key={b.business_id}
                position={[b.lat, b.lng]}
                zIndexOffset={isSelected ? 700 : 0}
                riseOnHover
                riseOffset={600}
                icon={pinIcon}
                eventHandlers={{
                  mouseover: (e) => {
                    if (activePopupIdRef.current !== null) {
                      e.target.closeTooltip();
                    }
                  },
                  tooltipopen: (e) => {
                    if (activePopupIdRef.current !== null) {
                      e.target.closeTooltip();
                    }
                  },
                  click: (e) => {
                    e.target.closeTooltip();
                    activePopupIdRef.current = b.business_id;
                    setActivePopupId(b.business_id);
                    setSelectedId(b.business_id);
                    setSheetExpanded(true);
                  },
                  popupopen: (e) => {
                    e.target.closeTooltip();
                    activePopupIdRef.current = b.business_id;
                    setActivePopupId(b.business_id);
                  },
                  popupclose: () => {
                    setActivePopupId((prev) => {
                      const next = prev === b.business_id ? null : prev;
                      activePopupIdRef.current = next;
                      return next;
                    });
                  },
                }}
              >
                {activePopupId === null && (
                  <Tooltip
                    direction="top"
                    offset={[0, mapZoom <= 12 ? -32 : mapZoom >= 16 ? -44 : -38]}
                    opacity={1}
                    className="venue-hover-tooltip"
                  >
                    <div className="venue-hover-card">
                      <div className="venue-hover-head">
                        <span className="venue-hover-title">{b.name}</span>
                        <span
                          className="venue-hover-pin-tag"
                          style={{ background: PIN_COLOR[b.crowd_pin] }}
                        >
                          {b.crowd_pin}
                        </span>
                      </div>
                      <div className="venue-hover-meta">
                        <span>{b.category}</span>
                        <span>· {b.distance_km} km</span>
                        <span>· ★ {b.reputation_score.toFixed(1)} ({b.total_ratings})</span>
                        <span>· {b.is_open ? "Open" : "Closed"}</span>
                      </div>
                      {primaryQueue && (
                        <div className="venue-hover-service">
                          {primaryQueue.service_type}
                          {b.queues.length > 1 ? ` (+${b.queues.length - 1} more)` : ""}
                        </div>
                      )}
                      <div className="venue-hover-stats">
                        <span><strong>{b.waiting_count}</strong> waiting</span>
                        <span>· <strong>~{b.est_wait_mins} min</strong></span>
                        <span>· {totalActiveCounters} counters</span>
                        {allPaused && <span className="venue-hover-paused">Paused</span>}
                      </div>
                      <div className="venue-hover-address">
                        {b.address} · {b.operating_hours}
                      </div>
                      <div className="venue-hover-hint">Click pin for quick join &amp; details</div>
                    </div>
                  </Tooltip>
                )}
                <Popup>
                  <div className="venue-popup-card">
                    <div className="venue-popup-head">
                      <span className="venue-popup-title">{b.name}</span>
                      <span
                        className="venue-hover-pin-tag"
                        style={{ background: PIN_COLOR[b.crowd_pin] }}
                      >
                        {b.crowd_pin}
                      </span>
                    </div>
                    <div className="venue-popup-meta">
                      {b.category} · {b.distance_km} km · ★ {b.reputation_score.toFixed(1)}
                    </div>
                    <div className="venue-popup-stats">
                      <span>
                        <strong>{b.waiting_count}</strong> {t("discover.waiting")} ·{" "}
                        <strong>~{b.est_wait_mins} min</strong>
                      </span>
                      {allPaused && <span className="venue-hover-paused">Paused</span>}
                    </div>
                    <div className="venue-popup-actions">
                      <button
                        type="button"
                        className="ui-btn ui-btn-primary ui-btn-sm"
                        style={{ flex: 1, minHeight: 34, fontSize: 12 }}
                        disabled={allPaused || !primaryQueue || joiningQueueId === primaryQueue?.queue_id}
                        onClick={() => void handleQuickJoin(b)}
                      >
                        {joiningQueueId === primaryQueue?.queue_id ? "Joining…" : "Join"}
                      </button>
                      <Link
                        to={`/store/${b.business_id}`}
                        className="ui-btn ui-btn-secondary ui-btn-sm"
                        style={{ flex: 1, minHeight: 34, fontSize: 12 }}
                      >
                        Details
                      </Link>
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
      </div>

      {/* Floating Search Bar + Locate Me + Category Filter Chips */}
      <div className="discover-floating-top">
        <div className="discover-search-row">
          <div className="discover-search-box">
            <Search size={18} color="var(--text-muted)" />
            <input
              type="search"
              placeholder="Search clinics, banks, salons, services…"
              aria-label="Search nearby venues"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="icon-btn"
                style={{ minWidth: 34, minHeight: 34, border: "none", background: "transparent" }}
                aria-label="Clear search"
                onClick={() => setSearchQuery("")}
              >
                <X size={16} />
              </button>
            )}
          </div>
          <Button
            variant={locationStatus === "gps" ? "primary" : "secondary"}
            style={{
              minHeight: 48,
              boxShadow: "var(--shadow-md)",
              background: locationStatus === "gps" ? undefined : "var(--surface-glass)",
            }}
            title={t("discover.useMyLocation")}
            aria-label={t("discover.useMyLocation")}
            onClick={() => requestCurrentLocation(true)}
          >
            <LocateFixed size={18} />
          </Button>
          <Button
            variant={showFilters ? "primary" : "secondary"}
            style={{
              minHeight: 48,
              boxShadow: "var(--shadow-md)",
              background: showFilters ? undefined : "var(--surface-glass)",
            }}
            aria-label="Toggle map filters"
            onClick={() => setShowFilters((p) => !p)}
          >
            <SlidersHorizontal size={18} />
          </Button>
        </div>

        {showFilters && (
          <div className="discover-filter-popover">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>
                {t("discover.radius")}: <span className="mono">{radiusKm} km</span>
              </span>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{locationSummaryLabel}</span>
            </div>

            <input
              type="range"
              className="radius-slider"
              aria-label="Search radius in kilometers"
              min={1}
              max={100}
              step={1}
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
            />

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {RADIUS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`filter-chip ${radiusKm === preset ? "active" : ""}`}
                  style={{ minHeight: 32, padding: "0 10px", fontSize: 12 }}
                  onClick={() => setRadiusKm(preset)}
                >
                  {preset} km
                </button>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={openOnly}
                  onChange={(e) => setOpenOnly(e.target.checked)}
                  style={{ width: 18, height: 18 }}
                />
                {t("discover.openOnly")}
              </label>

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <Button variant="secondary" size="sm" onClick={() => requestCurrentLocation(true)}>
                  <LocateFixed size={13} /> {t("discover.useMyLocation")}
                </Button>
                <Button variant="secondary" size="sm" onClick={handleUseDemoCenter}>
                  <Navigation size={13} /> {t("discover.resetToDemoCity")}
                </Button>
              </div>
            </div>

            {locationNote && (
              <div style={{ fontSize: 12, color: "var(--amber)", fontWeight: 600 }}>
                {locationNote}
              </div>
            )}
          </div>
        )}

        <div className="discover-chips-scroll" role="group" aria-label="Category filters">
          <button
            type="button"
            className={`filter-chip ${category === "" ? "active" : ""}`}
            onClick={() => setCategory("")}
          >
            All ({businesses.length})
          </button>
          {orderedChips.map((s) => (
            <button
              key={s.sector_code}
              type="button"
              className={`filter-chip ${category === s.sector_code ? "active" : ""}`}
              onClick={() => setCategory(category === s.sector_code ? "" : s.sector_code)}
            >
              {s.display_name}
            </button>
          ))}
        </div>

        {actionError && (
          <div style={{ pointerEvents: "auto", maxWidth: 520, display: "grid", gap: 8 }}>
            <ErrorState
              title="Queue join"
              message={actionError}
              onRetry={() => {
                setActionError(null);
                setAlreadyInQueue(false);
              }}
            />
            {alreadyInQueue && (
              <Link to="/ticket/active">
                <Button variant="primary" size="sm">
                  View My Active Ticket
                </Button>
              </Link>
            )}
          </div>
        )}
      </div>

      {/* Desktop Left Side Panel */}
      <aside className="discover-side-panel" aria-label="Nearby venues list">
        <div className="discover-panel-header">
          <div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>
              {loading ? "Finding venues…" : `${filteredBusinesses.length} Nearby Venues`}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Within {radiusKm} km · {locationSummaryLabel}
              {openOnly ? " · Open now" : ""}
            </div>
          </div>
          <Badge variant={locationStatus === "gps" ? "green" : "neutral"}>
            {locationStatus === "gps" ? (
              <>
                <LocateFixed size={12} /> GPS
              </>
            ) : (
              <>
                <Star size={12} fill="#f59e0b" color="#f59e0b" /> Live
              </>
            )}
          </Badge>
        </div>
        <div className="discover-panel-list">{renderVenueList()}</div>
      </aside>

      {/* Desktop Floating Crowd Legend */}
      <div className="crowd-legend-pill">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span className="crowd-dot crowd-dot-green" /> Low (≤5, &lt;15m)
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span className="crowd-dot crowd-dot-amber" /> Moderate (6–15)
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span className="crowd-dot crowd-dot-red" /> Busy (&gt;15 / &gt;35m)
        </span>
      </div>

      {/* Mobile Collapsible Bottom Sheet */}
      <BottomSheet
        expanded={sheetExpanded}
        onToggle={() => setSheetExpanded((p) => !p)}
        summary={
          loading
            ? "Finding nearby venues…"
            : `${filteredBusinesses.length} nearby · ${radiusKm} km · ${locationSummaryLabel}`
        }
      >
        {renderVenueList()}
      </BottomSheet>
    </div>
  );
}
