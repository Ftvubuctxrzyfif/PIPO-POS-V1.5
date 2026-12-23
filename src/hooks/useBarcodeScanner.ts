import { useEffect, useRef } from 'react';

/**
 * Detects ordinary USB keyboard-wedge barcode scanners.
 * Scanners emit characters very rapidly (< 55ms between keys) ending with Enter.
 * Ignores slow human typing inside inputs so normal forms continue working seamlessly.
 */
export function useBarcodeScanner(onScan: (code: string) => void, enabled = true): void {
  const bufferRef = useRef('');
  const lastTimeRef = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextArea = target?.tagName === 'TEXTAREA';
      if (isTextArea) return;

      const now = Date.now();
      const diff = now - lastTimeRef.current;

      if (e.key === 'Enter') {
        const code = bufferRef.current.trim();
        bufferRef.current = '';
        if (code.length >= 4 && diff < 120) {
          // Only intercept rapid scanner burst
          e.preventDefault();
          onScanRef.current(code);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (diff > 65) {
          bufferRef.current = e.key;
        } else {
          bufferRef.current += e.key;
        }
        lastTimeRef.current = now;
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [enabled]);
}
