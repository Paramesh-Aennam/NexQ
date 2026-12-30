import { useState } from "react";
import { useTranslation } from "react-i18next";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Download, ExternalLink, QrCode, X } from "lucide-react";

interface QueueQRPosterModalProps {
  queueId: string;
  queueNumber: number;
  serviceType: string;
  businessName: string;
  onClose: () => void;
}

export function buildQueueJoinUrl(queueId: string): string {
  return `${window.location.origin}/?join_queue=${queueId}`;
}

export function QueueQRPosterModal({
  queueId,
  queueNumber,
  serviceType,
  businessName,
  onClose,
}: QueueQRPosterModalProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const joinUrl = buildQueueJoinUrl(queueId);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(joinUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPng = () => {
    const svg = document.getElementById(`nexq-queue-poster-svg-${queueId}`);
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 600;
      canvas.height = 720;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, canvas.width, 110);

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 26px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("NexQ — Scan to Join Queue", 300, 48);

      ctx.fillStyle = "#93c5fd";
      ctx.font = "600 18px Inter, sans-serif";
      ctx.fillText(businessName.slice(0, 42), 300, 84);

      ctx.fillStyle = "#1e293b";
      ctx.font = "bold 22px Inter, sans-serif";
      ctx.fillText(`Queue #${queueNumber} · ${serviceType.slice(0, 34)}`, 300, 158);

      ctx.drawImage(img, 110, 190, 380, 380);

      ctx.fillStyle = "#475569";
      ctx.font = "500 15px Inter, sans-serif";
      ctx.fillText("Scan with any mobile camera or QR scanner app", 300, 620);
      ctx.fillText("Join as Guest, Sign In, or Create Account in seconds", 300, 650);

      const pngUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = `nexq-queue-${queueNumber}-qr.png`;
      link.href = pngUrl;
      link.click();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 460, textAlign: "center" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <span className="badge badge-blue">
            <QrCode size={13} /> {t("qrJoin.posterTitle")}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <h3 style={{ margin: "4px 0" }}>{businessName}</h3>
        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--primary-dark)", marginBottom: 14 }}>
          Queue #{queueNumber} · {serviceType}
        </div>

        <div
          style={{
            display: "inline-block",
            padding: 16,
            background: "#ffffff",
            borderRadius: 14,
            border: "1px solid var(--border)",
            marginBottom: 12,
          }}
        >
          <QRCodeSVG
            id={`nexq-queue-poster-svg-${queueId}`}
            value={joinUrl}
            size={220}
            level="M"
            includeMargin
          />
        </div>

        <div
          className="mono"
          style={{
            fontSize: 11,
            background: "var(--surface-alt)",
            padding: "8px 10px",
            borderRadius: 8,
            border: "1px solid var(--border)",
            overflowWrap: "anywhere",
            marginBottom: 14,
          }}
        >
          {joinUrl}
        </div>

        <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleDownloadPng}>
            <Download size={14} /> {t("qrJoin.downloadPoster")}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleCopy()}>
            <Copy size={14} /> {copied ? t("ticket.copied") : t("qrJoin.copyLink")}
          </button>
          <a
            href={joinUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-secondary btn-sm"
            style={{ textDecoration: "none" }}
          >
            <ExternalLink size={14} /> {t("qrJoin.openLink")}
          </a>
        </div>
      </div>
    </div>
  );
}
