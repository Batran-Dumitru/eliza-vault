// Last line of defence: anything the vault handed out is masked before it reaches the terminal.
export function makeScrubber() {
  const seen = new Set<string>();
  return {
    remember: (value: unknown) => { if (typeof value === "string" && value.length >= 8) seen.add(value); },
    scrub: (text: string) => [...seen].reduce((t, v) => t.split(v).join("[REDACTED]"), text),
  };
}
