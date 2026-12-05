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

export default function useIntersectionTop() {
  const [top, setTop] = useState(0);
  useEffect(() => {
    const [container, detectors] = initializeDetectors();
    const { scrollHeight, scrollWidth } = document.documentElement;
    // Exclude scrollbar space and sample at one-pixel steps per detector.
    container.style.height = scrollHeight - 20 + "px";
    container.style.width = scrollWidth - 20 + "px";
    const height = Math.ceil(document.documentElement.scrollHeight / DETECTOR_COUNT);
    const threshold = height
      ? Array.from({ length: height + 1 }, (_, i) => i / height)
      : [];

    for (const [index, detector] of detectors.entries()) {
      Object.assign((detector as HTMLElement).style, {
        top: index * height + "px",
        height: height + "px",
      });
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        const top = entry.intersectionRect.top;
        if (
          top - entry.boundingClientRect.top > 1 ||
          entry.target === detectors[0]
        )
          setTop(top);
      },
      { threshold },
    );
    detectors.forEach((detector) => observer.observe(detector));
    return () => observer.disconnect();
  }, []);
  return top;
}
