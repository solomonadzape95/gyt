import type { ReactNode } from "react";

type PanelProps = {
  title: string;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
};

/** Boxed panel with its title set into the top border. */
export default function Panel({
  title,
  meta,
  children,
  className = "",
  bodyClassName = "",
}: PanelProps) {
  return (
    <section
      className={`relative border border-border bg-canvas ${className}`}
    >
      <h2 className="absolute -top-2 left-2 z-10 bg-canvas px-1 font-mono text-[10px] uppercase tracking-wide text-muted">
        {title}
      </h2>
      {meta && (
        <span className="absolute -top-2 right-2 z-10 bg-canvas px-1 font-mono text-[10px] text-sha">
          {meta}
        </span>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}
