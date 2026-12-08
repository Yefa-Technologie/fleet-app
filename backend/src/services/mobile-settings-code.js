export const mobileSettingsId = "server-settings";

export function validMobileSettingsCode(value) {
  return typeof value === "string" && value.trim().length >= 8 && Buffer.byteLength(value, "utf8") <= 72;
}
