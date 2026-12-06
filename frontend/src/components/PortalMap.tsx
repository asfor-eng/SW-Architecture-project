import { useEffect, useRef } from "react";
import L from "leaflet";
import { Coordinates, LostFoundReport } from "../api";

interface PortalMapProps {
  reports: LostFoundReport[];
  selected: Coordinates;
  onSelect: (coordinates: Coordinates) => void;
}

export function PortalMap({
  reports,
  selected,
  onSelect
}: PortalMapProps): JSX.Element {
  const elementRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const reportsLayer = useRef<L.LayerGroup | null>(null);
  const selectedMarker = useRef<L.CircleMarker | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!elementRef.current) return;
    const map = L.map(elementRef.current, {
      center: [30.0444, 31.2357],
      zoom: 12,
      scrollWheelZoom: false
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    map.on("click", (event) => {
      onSelectRef.current({
        lat: Number(event.latlng.lat.toFixed(6)),
        lng: Number(event.latlng.lng.toFixed(6))
      });
    });
    mapRef.current = map;
    reportsLayer.current = L.layerGroup().addTo(map);
    return () => {
      map.remove();
      mapRef.current = null;
      reportsLayer.current = null;
      selectedMarker.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = reportsLayer.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();
    for (const report of reports) {
      const marker = L.circleMarker([report.lat, report.lng], {
        radius: 8,
        color: report.kind === "FOUND" ? "#0f766e" : "#c2410c",
        fillColor: report.kind === "FOUND" ? "#2dd4bf" : "#fb923c",
        fillOpacity: 0.9,
        weight: 2
      }).addTo(layer);
      const popup = document.createElement("div");
      popup.textContent = `${report.kind}: ${report.description}`;
      marker.bindPopup(popup);
    }
  }, [reports]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    selectedMarker.current?.remove();
    selectedMarker.current = L.circleMarker([selected.lat, selected.lng], {
      radius: 7,
      color: "#1d4ed8",
      fillColor: "#60a5fa",
      fillOpacity: 0.85,
      weight: 2
    }).addTo(map);
  }, [selected]);

  return (
    <div
      className="portal-map"
      ref={elementRef}
      role="application"
      aria-label="Lost and found map; click to select coordinates"
    />
  );
}
