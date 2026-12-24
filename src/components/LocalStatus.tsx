/** What a browser-only page shows while this device's data loads, or when it cannot. */
export function LocalStatus({ failed }: { failed?: string }) {
  if (failed) {
    return (
      <p className="error" role="alert">
        {failed}
      </p>
    );
  }
  return (
    <p className="muted" role="status" style={{ textAlign: "center", padding: "3rem 0" }}>
      Loading…
    </p>
  );
}
