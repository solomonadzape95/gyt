type CornerBoxProps = {
  size?: number;
  className?: string;
};

/** Decorative corner brackets for cards, thumbnails and frames. */
export default function CornerBox({
  size = 10,
  className = "",
}: CornerBoxProps) {
  const corner = "absolute border-current";
  const style = { width: size, height: size };

  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 ${className}`}
    >
      <span
        className={`${corner} left-0 top-0 border-l border-t`}
        style={style}
      />
      <span
        className={`${corner} right-0 top-0 border-r border-t`}
        style={style}
      />
      <span
        className={`${corner} bottom-0 left-0 border-b border-l`}
        style={style}
      />
      <span
        className={`${corner} bottom-0 right-0 border-b border-r`}
        style={style}
      />
    </div>
  );
}
