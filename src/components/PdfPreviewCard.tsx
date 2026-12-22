import React, { useEffect, useRef, useState } from "react";
import { ExternalLink, FileText, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import type { MediaItem } from "../core/mediaTypes";
import { formatFileSize } from "../core/mediaSort";
import { openWithDefaultAppCmd, readBinaryBase64Cmd } from "../core/tauriBridge";

interface PdfPreviewCardProps {
  item: MediaItem;
  onHudMessage?: (msg: string) => void;
}

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNum: number;
  zoom: number;
}

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

async function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]).then(([lib, workerMod]) => {
      lib.GlobalWorkerOptions.workerSrc = workerMod.default;
      return lib;
    });
  }
  return pdfjsPromise;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = React.memo(({ pdfDoc, pageNum, zoom }) => {
  const holderRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(pageNum <= 3);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = holderRef.current;
    if (!el || visible) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: "420px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    void pdfDoc.getPage(pageNum).then((page) => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: zoom * dpr });
      const cssViewport = page.getViewport({ scale: zoom });

      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${Math.floor(cssViewport.width)}px`;
      canvas.style.height = `${Math.floor(cssViewport.height)}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      renderTask = page.render({ canvasContext: ctx, viewport, canvas });
      void renderTask.promise
        .then(() => {
          if (!cancelled) setRendered(true);
        })
        .catch(() => {});
    });

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore
      }
    };
  }, [pdfDoc, pageNum, zoom, visible]);

  return (
    <div ref={holderRef} className="al-pdf-page-wrap">
      <canvas ref={canvasRef} className="al-pdf-canvas" />
      {!rendered && <div className="al-pdf-page-skeleton">第 {pageNum} 页</div>}
      <div className="al-pdf-page-num">{pageNum}</div>
    </div>
  );
});

PdfPageCanvas.displayName = "PdfPageCanvas";

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export const PdfPreviewCard: React.FC<PdfPreviewCardProps> = ({ item, onHudMessage }) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [zoom, setZoom] = useState(1.15);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let activeTask: PDFDocumentLoadingTask | null = null;
    setLoading(true);
    setError(null);
    setPdfDoc(null);
    setNumPages(0);

    Promise.all([loadPdfJs(), readBinaryBase64Cmd(item.path)])
      .then(async ([pdfjsLib, res]) => {
        if (cancelled) return;
        const data = base64ToUint8Array(res.base64);
        const loadingTask = pdfjsLib.getDocument({ data });
        activeTask = loadingTask;
        const doc = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(typeof err === "string" ? err : err?.message ?? "无法解析 PDF 文档");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (activeTask) {
        void activeTask.destroy();
      }
    };
  }, [item.path]);

  const adjustZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.min(2.6, Math.max(0.6, +(prev + delta).toFixed(2)));
      onHudMessage?.(`PDF ${Math.round(next * 100)}%`);
      return next;
    });
  };

  return (
    <div
      className="al-doc-glass-card al-doc-glass-wide"
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => {
        e.stopPropagation();
        if (e.ctrlKey) {
          e.preventDefault();
          adjustZoom(e.deltaY < 0 ? 0.15 : -0.15);
        }
      }}
    >
      <div className="al-doc-header">
        <div className="al-doc-header-left">
          <span className="al-doc-badge al-doc-badge-pdf">
            <FileText size={12} />
            PDF
          </span>
          <span className="al-doc-title" title={item.name}>
            {item.name}
          </span>
          <span className="al-doc-meta">
            {numPages > 0 ? `${numPages} 页 · ` : ""}
            {formatFileSize(item.size)}
          </span>
        </div>
        <div className="al-doc-actions">
          <button
            type="button"
            className="al-doc-btn"
            onClick={() => adjustZoom(-0.15)}
            title="缩小"
          >
            <ZoomOut size={13} />
          </button>
          <span className="al-doc-zoom-label">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="al-doc-btn"
            onClick={() => adjustZoom(0.15)}
            title="放大"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            className="al-doc-btn"
            onClick={() => void openWithDefaultAppCmd(item.path)}
            title="用默认应用打开"
          >
            <ExternalLink size={13} />
            打开
          </button>
        </div>
      </div>

      <div className="al-doc-body al-pdf-scroll">
        {loading && <div className="al-doc-state">正在渲染 PDF 页面...</div>}
        {error && (
          <div className="al-doc-state al-doc-error">
            <div>{error}</div>
            <button
              type="button"
              className="al-doc-btn al-doc-btn-primary"
              style={{ marginTop: 12 }}
              onClick={() => void openWithDefaultAppCmd(item.path)}
            >
              <ExternalLink size={13} />
              用默认应用打开
            </button>
          </div>
        )}
        {!loading &&
          !error &&
          pdfDoc &&
          Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
            <PdfPageCanvas key={pageNum} pdfDoc={pdfDoc} pageNum={pageNum} zoom={zoom} />
          ))}
      </div>
    </div>
  );
};
