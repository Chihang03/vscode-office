import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { GitHistoryDensity } from '../util/viewDensity';
import { densityForWidth } from '../util/viewDensity';

const FALLBACK_WIDTH = 1200;

function initialWidth(): number {
    return typeof window === 'undefined' ? FALLBACK_WIDTH : window.innerWidth || FALLBACK_WIDTH;
}

/**
 * Track the density of the element behind `ref`. The element is re-observed
 * whenever it changes, because the view swaps its root while loading and when
 * no repository is open.
 */
export function useViewDensity(ref: RefObject<HTMLElement | null>): GitHistoryDensity {
    const [density, setDensity] = useState<GitHistoryDensity>(() => densityForWidth(initialWidth()));
    const observed = useRef<HTMLElement | null>(null);
    const observer = useRef<ResizeObserver | null>(null);

    // No dependency array: the root element may be replaced on any render, and
    // checking whether it is still the observed one is a pointer comparison.
    useEffect(() => {
        const element = ref.current;
        if (element === observed.current) return;

        observer.current?.disconnect();
        observer.current = null;
        observed.current = element;
        if (!element) return;

        const measure = (width: number) => {
            if (width > 0) setDensity(densityForWidth(width));
        };
        measure(element.clientWidth || initialWidth());

        if (typeof ResizeObserver === 'undefined') return;
        const next = new ResizeObserver((entries) => {
            const entry = entries[entries.length - 1];
            measure(entry.contentRect?.width ?? element.clientWidth);
        });
        next.observe(element);
        observer.current = next;
    });

    useEffect(() => () => {
        observer.current?.disconnect();
        observer.current = null;
        observed.current = null;
    }, []);

    return density;
}
