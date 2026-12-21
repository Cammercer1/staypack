/** Provider diagnostics stay in source data and server logs, outside product copy. */
export function isPropertyProviderDiagnostic(message: string) {
  return /\b(?:domain(?:\.com\.au)?|avm|rapidapi|apify|bright\s*data)\b/i.test(message);
}

export function userFacingPropertyMessage(message: string) {
  return isPropertyProviderDiagnostic(message)
    ? "Property lookup is temporarily unavailable. Try again or enter the details manually."
    : message;
}
