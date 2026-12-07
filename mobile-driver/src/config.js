export const PRODUCTION_API_URL = "https://fleet.yefa-technologie.org/api";
export const DEFAULT_SERVER = { mode: "production", localApiUrl: "" };

export function normalizeLocalApiUrl(value) {
  const address = String(value ?? "").trim();
  const match = /^(?:(https?):\/\/)?(\[[a-f\d:]+\]|[a-z\d](?:[a-z\d.-]*[a-z\d])?)(?::(\d{1,5}))?(?:\/api)?\/?$/i.exec(address);
  if (!match) throw new Error("Saisissez l’adresse du serveur, par exemple http://192.168.1.20:3000.");

  const [, scheme = "http", host, port] = match;
  if (port && (Number(port) < 1 || Number(port) > 65535)) {
    throw new Error("Le port doit être compris entre 1 et 65535.");
  }
  return `${scheme.toLowerCase()}://${host.toLowerCase()}${port ? `:${Number(port)}` : ""}/api`;
}

export function getServerApiUrl(server) {
  return server.mode === "local" ? server.localApiUrl : PRODUCTION_API_URL;
}
