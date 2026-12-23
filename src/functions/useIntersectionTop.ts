import { useEffect, useState } from "react";

const DETECTOR_COUNT = 10;
const CONTAINER = "zenuml-intersection-detector-container";
const DETECTOR = "zenuml-intersection-detector";
const origin = { position: "absolute", top: "0", left: "0" };

function initializeDetectors() {
  const existing = document.getElementById(CONTAINER);
  const children = Array.from(document.getElementsByClassName(DETECTOR));
  if (existing && children.length === DETECTOR_COUNT)
    return [existing, children] as const;

  const container = document.createElement("div");
  container.id = CONTAINER;
  Object.assign(container.style, origin, {
    opacity: "0",
    pointerEvents: "none",
  });
  const detectors = Array.from({ length: DETECTOR_COUNT }, () => {
    const node = document.createElement("div");
    node.className = DETECTOR;
    Object.assign(node.style, origin, { width: "100%" });
    return node;
  });
  container.append(...detectors);
  document.body.appendChild(container);
  return [container, detectors] as const;
}

/**
 * The top of the part of this document that is on screen, measured from the
 * top of its own frame. In an iframe that is as tall as its content only the
 * outer page scrolls, so scroll events and CSS sticky cannot tell.
 */
export default function useIntersectionTop() {
  const [top, setTop] = useState(0);
  useEffect(() => {
    const [container, detectors] = initializeDetectors();
    // Fixed to the frame, not laid over the document: a fixed box never adds
    // scrollable space, and it stays right when the host resizes the diagram.
    Object.assign(container.style, {
      position: "fixed",
      width: "100%",
      height: "100%",
    });
    const size = 100 / DETECTOR_COUNT;
    for (const [index, detector] of detectors.entries()) {
      Object.assign((detector as HTMLElement).style, {
        top: index * size + "%",
        height: size + "%",
      });
    }

    let observer: IntersectionObserver | undefined;
    const observe = () => {
      observer?.disconnect();
      // Sample at one-pixel steps per detector.
      const steps = Math.max(1, Math.ceil(window.innerHeight / DETECTOR_COUNT));
      const latest = new Map<Element, IntersectionObserverEntry>();
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) latest.set(entry.target, entry);
          // The first detector on screen is the one cut at the visible top.
          const first = detectors.find((d) => latest.get(d)?.isIntersecting);
          // Off screen, the last position stays.
          if (first) setTop(latest.get(first)!.intersectionRect.top);
        },
        { threshold: Array.from({ length: steps + 1 }, (_, i) => i / steps) },
      );
      for (const detector of detectors) observer.observe(detector);
    };
    observe();
    window.addEventListener("resize", observe);
    return () => {
      window.removeEventListener("resize", observe);
      observer?.disconnect();
    };
  }, []);
  return top;
}
