"use client";

type ShutterButtonProps = {
  onPress: () => void;
  label: string;
  busy?: boolean;
};

/** Physical shutter: the only circular control in the app. */
export default function ShutterButton({
  onPress,
  label,
  busy = false,
}: ShutterButtonProps) {
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={busy}
      aria-label={label}
      aria-busy={busy}
      data-testid="shutter"
      className="group grid h-14 w-14 place-items-center rounded-full border border-text/70 bg-transparent p-[3px] transition-colors hover:border-text disabled:opacity-40"
    >
      <span className="grid h-full w-full place-items-center rounded-full border border-text/30">
        {busy ? (
          <span className="h-3.5 w-3.5 bg-text" aria-hidden />
        ) : (
          <span
            className="h-8 w-8 rounded-full bg-text/10 transition-colors group-hover:bg-text/20"
            aria-hidden
          />
        )}
      </span>
    </button>
  );
}
