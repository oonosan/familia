import { useEffect, useRef, useState } from "react";

// Animaciones de entrada al estilo del sitio de Invérix: los bloques suben
// 16px y aparecen en 0.9s con la curva (0.22, 1, 0.36, 1), y los títulos
// entran palabra por palabra desenfocados. Los tiempos viven en App.css;
// acá solo se decide cuándo arranca cada uno.

// Aparece cuando entra en pantalla (una sola vez). `delay` en segundos.
export function Reveal({ as: Tag = "div", delay = 0, className = "", style, children, ...rest }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    if (!("IntersectionObserver" in window)) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);

  return (
    <Tag
      ref={ref}
      className={`reveal${shown ? " in" : ""}${className ? ` ${className}` : ""}`}
      style={{ ...style, "--d": `${delay}s` }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

// Título serif que entra palabra por palabra.
export function SplitTitle({ as: Tag = "h2", text, className = "", delay = 0 }) {
  const words = text.split(" ");
  return (
    <Tag className={`split-title ${className}`} aria-label={text}>
      {words.map((w, i) => (
        <span key={i} className="word" aria-hidden="true" style={{ "--d": `${delay + i * 0.06}s` }}>
          {w}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </Tag>
  );
}

// Encabezado de cada pestaña: etiqueta mono, título serif y bajada.
export function PageIntro({ eyebrow, title, children }) {
  return (
    <header className="page-intro">
      {eyebrow && (
        <Reveal as="p" className="eyebrow" delay={0}>
          {eyebrow}
        </Reveal>
      )}
      <SplitTitle as="h2" text={title} className="page-title" delay={0.08} />
      {children && (
        <Reveal as="p" className="page-sub" delay={0.35}>
          {children}
        </Reveal>
      )}
    </header>
  );
}
