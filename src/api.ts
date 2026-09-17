let token =
  location.hash.slice(1) || sessionStorage.getItem("astara-token") || "";
if (token) {
  sessionStorage.setItem("astara-token", token);
  history.replaceState(null, "", location.pathname);
}
export async function api(path: string, body?: unknown, method?: string) {
  const response = await fetch("/api" + path, {
    method: method || (body ? "POST" : "GET"),
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const value = await response.json();
    throw Object.assign(
      new Error(value.error?.message || "요청 실패"),
      value.error,
    );
  }
  return response.headers.get("content-type")?.includes("text/csv")
    ? response.blob()
    : response.json();
}
export function download(name: string, content: string | Blob) {
  const url = URL.createObjectURL(
    typeof content === "string"
      ? new Blob([content], { type: "text/plain;charset=utf-8" })
      : content,
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function fileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(file);
  });
}
