import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import type { Candle } from '../../../types/stock';
import { anchorFraction, chartGeometry, panRange, visibleRange, zoomAround } from './geometry';
import type { BarRange } from './types';

type CanvasMouseEvent = ReactMouseEvent<HTMLCanvasElement>;

export interface CanvasHandlers {
  onMouseDown: (e: CanvasMouseEvent) => void;
  onMouseMove: (e: CanvasMouseEvent) => void;
  onMouseUp: () => void;
  onClick: (e: CanvasMouseEvent) => void;
  onMouseLeave: () => void;
}

/**
 * Pointer state of the inline and fullscreen canvases: hover (crosshair), the measure tool
 * (two clicks or press-and-drag, Shift as a shortcut), fullscreen wheel zoom / drag pan, Escape,
 * body scroll lock and resize redraws. `resetKey` identifies the series (symbol/type/timeframe).
 */
export function useChartInteraction(candles: Candle[], resetKey: string) {
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [fullHoverIndex, setFullHoverIndex] = useState<number | null>(null);

  // Range measurement
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [measureStartIdx, setMeasureStartIdx] = useState<number | null>(null);
  const [measureEndIdx, setMeasureEndIdx] = useState<number | null>(null);
  /** Pointer pressed in measure mode; becomes a drag once the cursor moves to another bar. */
  const measureDownRef = useRef<{ idx: number; dragged: boolean } | null>(null);
  /** A drag just finished: the click event that follows mouseup must not restart the measurement. */
  const suppressClickRef = useRef(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sizeTick, setSizeTick] = useState(0);

  // Fullscreen zoom & pan
  const [zoomRange, setZoomRange] = useState<BarRange | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [panStartX, setPanStartX] = useState<number | null>(null);
  const [panInitialRange, setPanInitialRange] = useState<BarRange | null>(null);

  const resetMeasurement = useCallback(() => {
    setMeasureStartIdx(null);
    setMeasureEndIdx(null);
    measureDownRef.current = null;
  }, []);

  const exitMeasuring = useCallback(() => {
    resetMeasurement();
    setIsMeasuring(false);
  }, [resetMeasurement]);

  // New symbol/timeframe, or a refresh that changed the bar count: old indices are no longer valid.
  useEffect(() => {
    resetMeasurement();
    setZoomRange(null);
    setIsPanning(false);
    setHoverIndex(null);
    setFullHoverIndex(null);
  }, [resetKey, candles.length, resetMeasurement]);

  // Escape: clear the measurement first, then the zoom, then leave fullscreen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (measureStartIdx !== null || isMeasuring) {
        exitMeasuring();
      } else if (zoomRange !== null) {
        setZoomRange(null);
        setIsPanning(false);
      } else if (isFullScreen) {
        setIsFullScreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullScreen, measureStartIdx, isMeasuring, zoomRange, exitMeasuring]);

  // Fullscreen body scroll lock
  useEffect(() => {
    if (!isFullScreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullScreen]);

  // Fullscreen zoom via mouse wheel - bound to the canvas only, so the rest of the page scrolls normally.
  useEffect(() => {
    if (!isFullScreen) return;
    const canvas = fullCanvasRef.current;
    if (!canvas) return;

    const handleWheelEvent = (e: WheelEvent) => {
      if (e.deltaY === 0) return; // horizontal-only gesture: let it through
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const next = zoomAround(candles.length, zoomRange, anchorFraction(e.clientX - rect.left, rect.width), e.deltaY < 0);
      if (next !== undefined) setZoomRange(next);
    };

    canvas.addEventListener('wheel', handleWheelEvent, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheelEvent);
  }, [isFullScreen, candles, zoomRange]);

  // Global mouse up: release panning / measure drag even when the button is released off-canvas
  useEffect(() => {
    const handleGlobalMouseUp = () => {
      measureDownRef.current = null;
      setIsPanning(false);
      setPanStartX(null);
      setPanInitialRange(null);
    };
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp);
  }, []);

  // Redraw on resize / rotation
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setSizeTick((t) => t + 1));
    if (canvasRef.current) ro.observe(canvasRef.current);
    if (fullCanvasRef.current) ro.observe(fullCanvasRef.current);
    return () => ro.disconnect();
  }, [isFullScreen]);

  /** Bar index under the pointer, via the same geometry used for drawing. */
  const hitTest = (e: CanvasMouseEvent, isFull: boolean) => {
    const canvas = isFull ? fullCanvasRef.current : canvasRef.current;
    if (!canvas || candles.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const { start, end } = visibleRange(candles.length, isFull ? zoomRange : null);
    const geo = chartGeometry(rect.width, start, end);
    return { idx: geo.indexForX(e.clientX - rect.left), slot: geo.slot };
  };

  const handleMouseDown = (e: CanvasMouseEvent, isFull: boolean) => {
    const hit = hitTest(e, isFull);
    if (!hit) return;

    if (isMeasuring || e.shiftKey) {
      if (!isMeasuring) setIsMeasuring(true);
      measureDownRef.current = { idx: hit.idx, dragged: false };
    } else if (isFull && zoomRange !== null) {
      setIsPanning(true);
      setPanStartX(e.clientX);
      setPanInitialRange({ ...zoomRange });
    }
  };

  const handleMouseMove = (e: CanvasMouseEvent, isFull: boolean) => {
    const hit = hitTest(e, isFull);
    if (!hit) return;
    const { idx, slot } = hit;

    if (isFull) setFullHoverIndex(idx);
    else setHoverIndex(idx);

    const down = measureDownRef.current;
    if (down) {
      if (!down.dragged && idx !== down.idx) {
        down.dragged = true;
        setMeasureStartIdx(down.idx);
      }
      if (down.dragged) setMeasureEndIdx(idx);
    } else if (isFull && isPanning && panStartX !== null && panInitialRange !== null) {
      const deltaBars = Math.round((panStartX - e.clientX) / slot);
      if (deltaBars !== 0) setZoomRange(panRange(panInitialRange, deltaBars, candles.length));
    }
  };

  const handleMouseUp = () => {
    if (measureDownRef.current?.dragged) suppressClickRef.current = true;
    measureDownRef.current = null;
    if (isPanning) {
      setIsPanning(false);
      setPanStartX(null);
      setPanInitialRange(null);
    }
  };

  // Two-click measuring: first click sets A (B follows the cursor), second click fixes B,
  // a third click starts over. Drag-to-measure is handled by mousedown/move/up above.
  const handleClick = (e: CanvasMouseEvent, isFull: boolean) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (!isMeasuring && !e.shiftKey) return;

    const hit = hitTest(e, isFull);
    if (!hit) return;

    if (measureStartIdx === null || measureEndIdx !== null) {
      setMeasureStartIdx(hit.idx);
      setMeasureEndIdx(null);
    } else {
      setMeasureEndIdx(hit.idx);
    }
  };

  const handleMouseLeave = (isFull: boolean) => {
    if (isFull) setFullHoverIndex(null);
    else setHoverIndex(null);
    measureDownRef.current = null;
  };

  const handlersFor = (isFull: boolean): CanvasHandlers => ({
    onMouseDown: (e) => handleMouseDown(e, isFull),
    onMouseMove: (e) => handleMouseMove(e, isFull),
    onMouseUp: handleMouseUp,
    onClick: (e) => handleClick(e, isFull),
    onMouseLeave: () => handleMouseLeave(isFull),
  });

  /** Toolbar button: a running measurement is cleared and the mode left; otherwise the mode toggles. */
  const toggleMeasuring = () => {
    if (isMeasuring && measureStartIdx !== null) exitMeasuring();
    else setIsMeasuring(!isMeasuring);
  };

  const closeFullScreen = () => {
    setIsFullScreen(false);
    setZoomRange(null);
    setIsPanning(false);
  };

  const fullCursorClass = isMeasuring
    ? 'cursor-crosshair'
    : isPanning
      ? 'cursor-grabbing'
      : zoomRange !== null
        ? 'cursor-grab'
        : 'cursor-crosshair';

  return {
    canvasRef,
    fullCanvasRef,
    sizeTick,
    isFullScreen,
    openFullScreen: () => setIsFullScreen(true),
    closeFullScreen,
    hoverIndex,
    fullHoverIndex,
    isMeasuring,
    measureStartIdx,
    measureEndIdx,
    toggleMeasuring,
    exitMeasuring,
    resetMeasurement,
    zoomRange,
    resetZoom: () => setZoomRange(null),
    fullCursorClass,
    inlineHandlers: handlersFor(false),
    fullHandlers: handlersFor(true),
  };
}
