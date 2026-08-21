/** Google Sheets only mode: signing disabled for compatibility. */
export function getGoogleSheetsSharedSecret(): string { return '' }
export function signGoogleSheetsPayload(_payload: string, _timestamp: string): string { return '' }
