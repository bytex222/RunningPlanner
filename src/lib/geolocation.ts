/**
 * Human-readable explanations for geolocation failures, so the user can tell a
 * blocked permission apart from a weak signal or an unsupported browser.
 */

/** Returns a message if geolocation can't work at all here, else null. */
export function geolocationUnavailableReason(): string | null {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "Location only works over a secure (https) connection.";
  }
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return "Location isn't supported by this browser.";
  }
  return null;
}

export function geolocationErrorMessage(err: GeolocationPositionError): string {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return "Location access is blocked. Allow location for this site in your browser (and device) settings, then try again.";
    case err.POSITION_UNAVAILABLE:
      return "Couldn't determine your location. Check that location services are turned on for your device.";
    case err.TIMEOUT:
      return "Timed out waiting for a GPS fix. Try again, ideally with a clear view of the sky.";
    default:
      return "Couldn't get your location.";
  }
}
